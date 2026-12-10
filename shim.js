/* claude.ai 밖에서 돌아가게 해 주는 연결 파일.
   - 저장: 이 브라우저의 IndexedDB (무료, 기기마다 따로)
   - 답장: Google Gemini API (무료 키 먼저, 한도 넘으면 유료 키)
   - 사진: IndexedDB + sw.js 가 _blob/<id> 주소로 보여 줌
   - 음성: 브라우저 음성 인식(Web Speech API) */
(() => {
'use strict';
const DB_NAME = 'bbo', DOCS = 'docs', BLOBS = 'blobs', KV = 'kv';
const GEM_KEY = 'bbo.gemini';
const API = 'https://generativelanguage.googleapis.com/v1beta';

/* ---------- IndexedDB ---------- */
let idbP = null;
function idb() {
  if (!idbP) idbP = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 2);
    r.onupgradeneeded = () => { for (const n of [DOCS, BLOBS, KV]) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); idbP = null; }; res(d); };
    r.onerror = () => rej(r.error);
  });
  return idbP;
}
async function tx(store, mode, fn) {
  const d = await idb();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let out; const r = fn(s); if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
async function allEntries(store) {
  const d = await idb();
  return new Promise((res, rej) => {
    const out = []; const r = d.transaction(store).objectStore(store).openCursor();
    r.onsuccess = () => { const c = r.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); };
    r.onerror = () => rej(r.error);
  });
}

/* ---------- Firestore 비슷한 문서 저장소 ---------- */
const docs = new Map();           // path -> data
const listeners = new Set();      // {match(path), fire()}
let loaded = null;
const load = () => loaded || (loaded = allEntries(DOCS).then(es => es.forEach(([k, v]) => docs.set(k, v))));
const clone = v => v === undefined ? v : structuredClone(v);
const META = { fromCache: false, hasPendingWrites: false };
const docSnap = (path) => {
  const id = path.split('/').pop(), has = docs.has(path), v = docs.get(path);
  return { id, exists: has, data: () => has ? clone(v) : undefined, metadata: META, ref: docRef(path) };
};
function notify(path) { for (const l of [...listeners]) if (l.match(path)) l.fire(); }
async function writeDoc(path, data) {
  await load();
  if (data === undefined) { docs.delete(path); await tx(DOCS, 'readwrite', s => s.delete(path)); }
  else { const v = clone(data); docs.set(path, v); await tx(DOCS, 'readwrite', s => s.put(v, path)); }
  notify(path);
}
function listen(match, fire, err) {
  const l = { match, fire: () => Promise.resolve().then(fire).catch(e => err && err(e)) };
  listeners.add(l); load().then(l.fire, e => err && err(e));
  return () => listeners.delete(l);
}
function docRef(path) {
  return {
    id: path.split('/').pop(), path,
    get: async () => { await load(); return docSnap(path); },
    set: (data) => writeDoc(path, data),
    delete: () => writeDoc(path, undefined),
    collection: (name) => colRef(path + '/' + name),
    onSnapshot: (cb, err) => listen(p => p === path, () => cb(docSnap(path)), err),
  };
}
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const OPS = { '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '==': (a, b) => a === b, '!=': (a, b) => a !== b };
function colRef(path, q = { where: [], order: [], limit: 0 }) {
  const prefix = path + '/';
  const inCol = p => p.startsWith(prefix) && !p.slice(prefix.length).includes('/');
  const run = () => {
    let ids = [...docs.keys()].filter(inCol).map(p => p.slice(prefix.length));
    ids = ids.filter(id => q.where.every(([f, op, v]) => { const d = docs.get(prefix + id); return d && OPS[op](d[f], v); }));
    if (q.order.length) ids.sort((x, y) => { for (const [f, dir] of q.order) { const c = cmp(docs.get(prefix + x)?.[f], docs.get(prefix + y)?.[f]); if (c) return dir === 'desc' ? -c : c; } return 0; });
    else ids.sort(cmp);
    if (q.limit) ids = ids.slice(0, q.limit);
    const list = ids.map(id => docSnap(prefix + id));
    return { docs: list, size: list.length, empty: !list.length, metadata: META, forEach: f => list.forEach(f) };
  };
  return {
    id: path.split('/').pop(), path,
    doc: (id) => docRef(prefix + id),
    where: (f, op, v) => colRef(path, { ...q, where: [...q.where, [f, op, v]] }),
    orderBy: (f, dir = 'asc') => colRef(path, { ...q, order: [...q.order, [f, dir]] }),
    limit: (n) => colRef(path, { ...q, limit: n }),
    get: async () => { await load(); return run(); },
    onSnapshot: (cb, err) => listen(inCol, () => cb(run()), err),
  };
}
const db = { doc: docRef, collection: colRef };

/* ---------- 사진·글꼴 파일 ---------- */
const urls = new Map();
const assets = {
  async upload(blob) {
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    await tx(BLOBS, 'readwrite', s => s.put(blob, id));
    return { id };
  },
  async delete(id) { await tx(BLOBS, 'readwrite', s => s.delete(id)); const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } },
};

/* ---------- Gemini ---------- */
function gemCfg() { try { return JSON.parse(localStorage.getItem(GEM_KEY)) || {}; } catch { return {}; } }
function saveGemCfg(c) { localStorage.setItem(GEM_KEY, JSON.stringify(c)); kvSet('gemini', c); }
/* 알림(서비스 워커)도 Gemini를 쓸 수 있게 키 설정을 IndexedDB에도 둠. 백업 파일에는 안 들어가요. */
const kvSet = (k, v) => tx(KV, 'readwrite', s => s.put(v, k)).catch(() => {});
const kvGet = k => tx(KV, 'readonly', s => s.get(k)).catch(() => undefined);
kvSet('gemini', gemCfg());
const err = (code, message) => Object.assign(new Error(message || code), { code });
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

async function callGemini(key, model, body) {
  for (let attempt = 0; ; attempt++) {
    let r;
    try {
      r = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
      });
    } catch (e) { if (attempt < 1) continue; throw err('network', '인터넷 연결을 확인해 주세요'); }
    if (r.ok) return r.json();
    const j = await r.json().catch(() => ({}));
    const msg = j?.error?.message || ('HTTP ' + r.status);
    if (r.status === 429) throw err('rate_limited', msg);
    if ((r.status >= 500) && attempt < 1) { await new Promise(s => setTimeout(s, 1200)); continue; }
    if (r.status === 400 && /api key/i.test(msg)) throw err('not_granted', msg);
    if (r.status === 401 || r.status === 403) throw err('not_granted', msg);
    if (r.status === 404) throw err('bad_model', msg);
    throw err('failed', msg);
  }
}
async function generate(prompt, opt = {}, json = false) {
  const c = gemCfg();
  const keys = [c.freeKey, c.paidKey].filter(Boolean);
  if (!keys.length) { openGem(); throw err('not_granted', 'Gemini API 키가 없어요'); }
  const tier = opt.modelTier || 'default';
  const model = (c.models || {})[tier] || (c.models || {}).default || 'gemini-flash-latest';
  const parts = [{ text: String(prompt) }];
  for (const im of opt.images || []) parts.push({ inline_data: { mime_type: im.type || 'image/jpeg', data: await b64(im) } });
  const body = { contents: [{ role: 'user', parts }], generationConfig: json ? { responseMimeType: 'application/json' } : {} };
  let lastErr;
  for (const key of keys) {
    try {
      const j = await callGemini(key, model, body);
      if (j?.promptFeedback?.blockReason) throw err('refused');
      const cand = j?.candidates?.[0];
      if (!cand || cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') throw err('refused');
      const text = (cand.content?.parts || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
      return text;
    } catch (e) {
      lastErr = e;
      if (e.code !== 'rate_limited' && e.code !== 'not_granted') throw e; // 다음 키로 넘어가는 건 한도·키 문제일 때만
    }
  }
  throw lastErr;
}
function parseJSON(t) {
  try { return JSON.parse(t); } catch {}
  const m = String(t).match(/```(?:json)?\s*([\s\S]*?)```/) || String(t).match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (m) try { return JSON.parse(m[1]); } catch {}
  throw err('failed', '답장을 읽지 못했어요');
}
const sample = async (prompt, opt) => ({ text: await generate(prompt, opt, false) });
sample.json = async (prompt, opt) => parseJSON(await generate(prompt, opt, true));
sample.limits = async () => ({ images: true });

/* 모델 목록에서 기본값 고르기 */
async function listModels(key) {
  const r = await fetch(`${API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw err(r.status === 429 ? 'rate_limited' : 'not_granted', j?.error?.message || 'HTTP ' + r.status);
  return (j.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => m.name.replace(/^models\//, ''))
    .filter(n => /gemini/i.test(n) && !/(image|tts|audio|live|embed|vision|robotics|computer|native)/i.test(n));
}
function ver(n) { const m = n.match(/(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; }
function pick(names, want, avoid) {
  const c = names.filter(n => want.test(n) && !(avoid && avoid.test(n)));
  c.sort((a, b) => ver(b) - ver(a) || (/preview|exp/.test(a) - /preview|exp/.test(b)) || a.length - b.length);
  return c[0];
}
function defaultsFrom(names) {
  const lite = pick(names, /flash-lite/) || pick(names, /flash/);
  const flash = pick(names, /flash/, /lite/) || lite;
  return { quick: lite || flash, default: flash || lite, complex: flash || lite };
}

/* ---------- 받아쓰기 ---------- */
function makeDictation() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  let rec = null, on = false;
  const h = { partial: [], final: [], state: [] };
  const emit = (k, v) => h[k].forEach(f => { try { f(v); } catch {} });
  return {
    active: () => on,
    onPartial: f => h.partial.push(f), onFinal: f => h.final.push(f), onState: f => h.state.push(f),
    start: ({ language } = {}) => new Promise((res, rej) => {
      rec = new SR(); rec.lang = language === 'ko' ? 'ko-KR' : (language || 'ko-KR');
      rec.continuous = true; rec.interimResults = true;
      rec.onstart = () => { on = true; emit('state', { state: 'listening' }); res(); };
      rec.onresult = e => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) emit('final', { text: r[0].transcript }); else interim += r[0].transcript;
        }
        emit('partial', { text: interim });
      };
      rec.onerror = e => { const code = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'not_granted' : e.error === 'aborted' ? 'stopped' : e.error; if (!on) rej(err(code)); };
      rec.onend = () => { on = false; emit('state', { state: 'idle' }); };
      try { rec.start(); } catch (e) { rej(err('failed', e.message)); }
    }),
    stop: async () => { if (rec) rec.stop(); },
  };
}

/* ---------- 파일 저장 ---------- */
const downloads = {
  async save({ filename, data }) {
    const u = URL.createObjectURL(data), a = document.createElement('a');
    a.href = u; a.download = filename || 'download'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 30000);
  },
};

/* ---------- 백업 ---------- */
async function exportAll() {
  await load();
  const blobs = {};
  for (const [id, b] of await allEntries(BLOBS)) blobs[id] = { type: b.type, data: await b64(b) };
  const out = { app: 'bbo', v: 1, at: new Date().toISOString(), docs: Object.fromEntries(docs), blobs };
  const name = 'bbo-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  await downloads.save({ filename: name, data: new Blob([JSON.stringify(out)], { type: 'application/json' }) });
}
async function importAll(file) {
  const j = JSON.parse(await file.text());
  if (!j || !j.docs) throw err('failed', '백업 파일이 아니에요');
  // claude.ai 시절 주소(/_blob/…)와 다른 사용자 경로를 이 앱 형식으로 바꿈
  const fix = v => typeof v === 'string' ? v.replace(/^\/_blob\//, '_blob/') : Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)])) : v;
  await tx(DOCS, 'readwrite', s => s.clear());
  docs.clear();
  for (const [p0, v] of Object.entries(j.docs)) {
    const p = p0.replace(/^data\/users\/[^/]+\//, 'data/users/local/');
    const val = fix(v); docs.set(p, val); await tx(DOCS, 'readwrite', s => s.put(val, p));
  }
  for (const [id, b] of Object.entries(j.blobs || {})) {
    const bin = Uint8Array.from(atob(b.data), c => c.charCodeAt(0));
    await tx(BLOBS, 'readwrite', s => s.put(new Blob([bin], { type: b.type }), id));
  }
  location.reload();
}

/* ---------- Gemini 설정 창 ---------- */
const css = `
#gemOv{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:none;align-items:center;justify-content:center;padding:16px;font:15px/1.5 Pretendard,-apple-system,sans-serif}
#gemOv.on{display:flex}
#gemOv .box{background:light-dark(#fff,#24262a);color:light-dark(#191919,#ececec);border-radius:16px;max-width:420px;width:100%;max-height:85dvh;overflow:auto;-webkit-overflow-scrolling:touch;padding:20px}
#gemOv h2{margin:0 0 6px;font-size:18px}
#gemOv p{margin:0 0 12px;color:light-dark(#666,#9aa);font-size:13px}
#gemOv label{display:block;margin:10px 0 4px;font-size:13px;font-weight:600}
#gemOv input,#gemOv select{width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:1px solid light-dark(#ddd,#3a3d42);background:light-dark(#fafafa,#1b1c1f);color:inherit;font:inherit}
#gemOv .row{display:flex;gap:8px;margin-top:16px}
#gemOv button{flex:1;padding:11px;border-radius:10px;border:0;font:inherit;font-weight:600;cursor:pointer;background:light-dark(#eee,#3a3d42);color:inherit}
#gemOv button.pri{background:#fee500;color:#191919}
#gemOv .msg{min-height:1.4em;margin-top:10px;font-size:14px;font-weight:600;color:#ff5c84}
#gemOv button:disabled{opacity:.6}
#gemOv a{color:#3b82f6}`;
function el(h) { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; }
let ov;
function openGem() {
  if (!ov) {
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
    ov = el(`<div id="gemOv"><div class="box">
      <h2>Gemini 연결</h2>
      <p>답장은 Google Gemini가 써요. 키는 <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a>에서 만들 수 있어요. 키는 이 브라우저에만 저장되고 GitHub에는 올라가지 않아요.</p>
      <label>무료 키 (먼저 써요)</label><input id="gemFree" type="password" autocomplete="off" placeholder="결제를 연결하지 않은 프로젝트의 키">
      <label>유료 키 (무료 한도를 넘으면 써요)</label><input id="gemPaid" type="password" autocomplete="off" placeholder="결제를 연결한 프로젝트의 키 (없으면 비워 두기)">
      <div class="row"><button id="gemLoad">모델 불러오기</button></div>
      <label>빠름 (전화·짧은 일)</label><select id="gemQ"></select>
      <label>보통 (메시지)</label><select id="gemD"></select>
      <label>깊게 (편지)</label><select id="gemC"></select>
      <div class="msg" id="gemMsg"></div>
      <div class="row"><button id="gemX">닫기</button><button class="pri" id="gemSave">저장</button></div>
    </div></div>`);
    document.body.appendChild(ov);
    const $ = s => ov.querySelector(s), msg = t => { $('#gemMsg').textContent = t; };
    const fill = (names, cur) => {
      const opts = [...new Set([...(names || []), ...Object.values(cur || {}).filter(Boolean)])];
      [['#gemQ', 'quick'], ['#gemD', 'default'], ['#gemC', 'complex']].forEach(([s, k]) => {
        $(s).innerHTML = opts.map(n => `<option value="${n}">${n}</option>`).join('') || '<option value="">(키를 넣고 모델 불러오기)</option>';
        if (cur?.[k]) $(s).value = cur[k];
      });
    };
    ov._fill = fill;
    const loadModels = async (key, quiet) => {
      const names = await listModels(key);
      const c = gemCfg();
      const cur = { quick: $('#gemQ').value, default: $('#gemD').value, complex: $('#gemC').value };
      const keep = Object.values(cur).some(v => v && names.includes(v)) ? cur : (c.models && Object.values(c.models).some(v => v && names.includes(v)) ? c.models : defaultsFrom(names));
      fill(names, keep);
      if (!quiet) msg(`모델 ${names.length}개를 찾았어요`);
      return names;
    };
    $('#gemLoad').onclick = async () => {
      const key = $('#gemFree').value.trim() || $('#gemPaid').value.trim();
      if (!key) { msg('키를 먼저 넣어 주세요'); return; }
      msg('불러오는 중…');
      try { await loadModels(key); }
      catch (e) { msg('키를 확인해 주세요: ' + e.message); }
    };
    /* 키를 붙여넣으면 모델을 알아서 불러와요 */
    let tKey;
    ['#gemFree', '#gemPaid'].forEach(s => $(s).addEventListener('input', () => {
      clearTimeout(tKey);
      tKey = setTimeout(() => { const k = $('#gemFree').value.trim() || $('#gemPaid').value.trim(); if (k.length > 20) loadModels(k).catch(() => {}); }, 500);
    }));
    $('#gemX').onclick = () => ov.classList.remove('on');
    const saveBtn = $('#gemSave');
    saveBtn.onclick = async () => {
      if (saveBtn.disabled) return;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const say = t => { msg(t); $('#gemMsg').scrollIntoView({ block: 'nearest' }); };
      const freeKey = $('#gemFree').value.trim().replace(/\s+/g, ''), paidKey = $('#gemPaid').value.trim().replace(/\s+/g, '');
      if (!freeKey && !paidKey) { say('키를 하나 이상 넣어 주세요'); alert('키를 하나 이상 넣어 주세요'); return; }
      const key = freeKey || paidKey;
      saveBtn.disabled = true; saveBtn.textContent = '확인 중…';
      try {
        let names = null;
        try { names = await loadModels(key, true); }
        catch (e) {
          say('연결하지 못했어요: ' + e.message);
          if (!confirm('키를 확인하지 못했어요.\n' + e.message + '\n\n그래도 이 키를 저장할까요?')) return;
        }
        let models = { quick: $('#gemQ').value, default: $('#gemD').value, complex: $('#gemC').value };
        if (!models.default) models = { quick: 'gemini-flash-lite-latest', default: 'gemini-flash-latest', complex: 'gemini-flash-latest' };
        const c = { freeKey, paidKey, models };
        if (names) {
          say('확인하는 중…');
          const test = callGemini(key, models.quick || models.default, { contents: [{ role: 'user', parts: [{ text: '안녕이라고만 답해' }] }] });
          const to = new Promise((_, rej) => setTimeout(() => rej(err('network', '응답이 너무 늦어요')), 25000));
          try { await Promise.race([test, to]); }
          catch (e) {
            if (e.code !== 'rate_limited' && !confirm('시험 답장이 실패했어요.\n' + e.message + '\n\n그래도 저장할까요?')) { say('연결하지 못했어요: ' + e.message); return; }
          }
        }
        saveGemCfg(c); say('저장했어요 ♡'); setTimeout(() => ov.classList.remove('on'), 600);
      } finally { saveBtn.disabled = false; saveBtn.textContent = '저장'; }
    };
  }
  const c = gemCfg();
  ov.querySelector('#gemFree').value = c.freeKey || '';
  ov.querySelector('#gemPaid').value = c.paidKey || '';
  ov._fill([], c.models);
  ov.querySelector('#gemMsg').textContent = '';
  ov.classList.add('on');
  const key = c.freeKey || c.paidKey;
  if (key) listModels(key).then(n => ov._fill(n, c.models)).catch(() => {});
}

/* 설정 화면의 버튼들 */
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button'); if (!b) return;
  if (b.id === 'bGem') openGem();
  if (b.id === 'bExport') exportAll().catch(er => alert('백업하지 못했어요: ' + er.message));
  if (b.id === 'bImport') {
    const f = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/json,.json' });
    f.onchange = () => f.files[0] && confirm('지금 이 브라우저의 대화·설정을 백업 파일 내용으로 바꿀까요?') && importAll(f.files[0]).catch(er => alert('불러오지 못했어요: ' + er.message));
    f.click();
  }
});

/* ---------- 서비스 워커 (사진 주소) ---------- */
async function ensureSW() {
  if (!('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      if (!sessionStorage.getItem('bbo.swreload')) { sessionStorage.setItem('bbo.swreload', '1'); location.reload(); return new Promise(() => {}); }
      return false;
    }
    sessionStorage.removeItem('bbo.swreload');
    return true;
  } catch { return false; }
}
const swReady = ensureSW();

/* 서비스 워커를 못 쓰는 곳(파일로 열기 등)에서는 미리 만든 blob 주소로 보여 줌 */
window.__blobURL = id => urls.get(id) || '_blob/' + encodeURIComponent(id);

/* 알림이 대화를 써 넣으면 다시 읽기 */
async function reloadDocs() {
  if (!loaded) return;
  const es = await allEntries(DOCS), seen = new Set();
  for (const [k, v] of es) { seen.add(k); if (JSON.stringify(docs.get(k)) !== JSON.stringify(v)) { docs.set(k, v); notify(k); } }
  for (const k of [...docs.keys()]) if (!seen.has(k)) { docs.delete(k); notify(k); }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'bbo-docs') reloadDocs(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) reloadDocs(); });

/* ---------- window.claude 흉내 ---------- */
const dictation = makeDictation();
const services = {
  db, sample, assets, downloads,
  user: { id: async () => 'local' },
  dictation,
};
window.claude = {
  use: async (name) => {
    if (name === 'db' || name === 'assets') {
      await load();
      if (!(await swReady)) for (const [id, b] of await allEntries(BLOBS)) if (!urls.has(id)) urls.set(id, URL.createObjectURL(b));
    }
    const s = services[name];
    if (!s) throw err('unavailable', name + ' 기능은 이 사이트에서 쓸 수 없어요');
    return s;
  },
};
window.addEventListener('load', () => { if (!gemCfg().freeKey && !gemCfg().paidKey) setTimeout(openGem, 600); });
window.__bbo = { db, generate, parseJSON, kvGet, kvSet, swReady };
window.__gem = { open: openGem, hasKey: () => { const c = gemCfg(); return !!(c.freeKey || c.paidKey); } };
})();
