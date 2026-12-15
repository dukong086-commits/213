/* 오늘 탭의 날씨·운세를 실시간으로 채우고, 폰 알림을 켜는 파일.
   페이지(index.html)와 서비스 워커(sw.js)가 같이 써요.
   - 날씨: Open-Meteo (무료, 키 필요 없음)
   - 운세: Gemini가 그날 순위에 맞춰 써 줌
   - 알림: Web Push (GitHub Actions가 정해진 시간에 보냄) */
(function (g) {
'use strict';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const BASE = 'data/users/local';
const DEFAULT_PLACE = { lat: 37.4837, lon: 127.0324, name: '서울 서초구' };
const SIGN_NAMES = ['양자리', '황소자리', '쌍둥이자리', '게자리', '사자자리', '처녀자리', '천칭자리', '전갈자리', '사수자리', '염소자리', '물병자리', '물고기자리'];

/* ---------- 시간 ---------- */
function stamp(d = new Date()) {
  const p = n => String(Math.abs(n)).padStart(2, '0'), o = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` + `${o >= 0 ? '+' : '-'}${p(Math.trunc(o / 60))}:${p(o % 60)}`;
}
const today = () => stamp().slice(0, 10);

/* ---------- Gemini (서비스 워커에서도 쓰는 작은 버전) ---------- */
async function gem(cfg, prompt, { json = false, tier = 'default', ms = 45000 } = {}) {
  const keys = [cfg && cfg.freeKey, cfg && cfg.paidKey].filter(Boolean);
  if (!keys.length) throw new Error('no_key');
  const m = (cfg.models || {});
  const model = m[tier] || m.default || 'gemini-flash-latest';
  const body = { contents: [{ role: 'user', parts: [{ text: String(prompt) }] }], generationConfig: json ? { responseMimeType: 'application/json' } : {} };
  let last;
  for (const key of keys) {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), ms);
    let r;
    try {
      r = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: ac.signal,
      });
    } finally { clearTimeout(tm); }
    if (r.ok) {
      const j = await r.json();
      const text = (j?.candidates?.[0]?.content?.parts || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
      if (!text) throw new Error('empty');
      if (!json) return text;
      try { return JSON.parse(text); } catch { const mm = text.match(/\{[\s\S]*\}/); if (mm) return JSON.parse(mm[0]); throw new Error('bad_json'); }
    }
    last = new Error('HTTP ' + r.status);
    if (![429, 400, 401, 403].includes(r.status)) break; // 한도·키 문제일 때만 다음 키로
  }
  throw last;
}

/* ---------- 날씨 ---------- */
const WMO = { 0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림', 45: '안개', 48: '안개', 51: '이슬비', 53: '이슬비', 55: '이슬비', 56: '어는 이슬비', 57: '어는 이슬비', 61: '비', 63: '비', 65: '강한 비', 66: '어는 비', 67: '어는 비', 71: '눈', 73: '눈', 75: '많은 눈', 77: '싸락눈', 80: '소나기', 81: '소나기', 82: '강한 소나기', 85: '눈 소나기', 86: '눈 소나기', 95: '뇌우', 96: '뇌우·우박', 99: '뇌우·우박' };
async function fetchWeather(place) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
    '&current=temperature_2m,relative_humidity_2m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2';
  const r = await fetch(u);
  if (!r.ok) throw new Error('weather HTTP ' + r.status);
  const j = await r.json(), c = j.current || {}, d = j.daily || {};
  const R = v => v == null ? null : Math.round(v);
  const at = stamp();
  return {
    desc: WMO[c.weather_code] || '', temp: R(c.temperature_2m), hum: R(c.relative_humidity_2m),
    hi: R(d.temperature_2m_max?.[0]), lo: R(d.temperature_2m_min?.[0]), pop: R(d.precipitation_probability_max?.[0]),
    tomorrow: { desc: WMO[d.weather_code?.[1]] || '', hi: R(d.temperature_2m_max?.[1]), lo: R(d.temperature_2m_min?.[1]), pop: R(d.precipitation_probability_max?.[1]) },
    src: `Open-Meteo · ${at.slice(11, 16)} 기준`, live: true, fetchedAt: Date.now(),
  };
}
async function placeName(lat, lon) {
  try {
    const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=ko`);
    const j = await r.json();
    const parts = [j.city || j.principalSubdivision, j.locality].filter(Boolean);
    return [...new Set(parts)].join(' ') || '내 위치';
  } catch { return '내 위치'; }
}

/* ---------- 운세 ---------- */
// 날짜마다 12별자리 순위를 정해 두고(모두에게 같은 순위), 글은 Gemini가 그 순위에 맞춰 씀
function ranksFor(date) {
  let h = 2166136261; for (const ch of 'bbo' + date) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const a = SIGN_NAMES.slice();
  for (let i = a.length - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; const j = h % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return Object.fromEntries(a.map((s, i) => [s, i + 1]));
}
async function makeFortune(gcfg, sign, date) {
  const rank = ranksFor(date)[sign] || 6;
  const r = await gem(gcfg,
    `${date} ${sign}의 오늘 운세를 한국어로 써 줘. 오늘 ${sign}은(는) 12별자리 중 ${rank}위야. 순위에 어울리는 분위기로.\n` +
    `JSON으로만 답해: {"text":"운세 두 문장, 80자 안팎, 다정한 존댓말","luckyType":"럭키 컬러, 럭키 아이템, 럭키 푸드 중 하나","lucky":"그 럭키 하나(짧게)"}`,
    { json: true, tier: 'quick' });
  return { sign, rank, text: String(r.text || '').trim(), lucky: String(r.lucky || '').trim(), luckyType: String(r.luckyType || '럭키 아이템').trim(), oha: false, src: 'Gemini 오늘의 운세', date };
}

/* 오늘 daily 문서 새로 채우기. store = {get(path), set(path, data)}, kv = {get, set} */
async function refreshDaily(store, kv, { force = false } = {}) {
  const t = today(), path = 'daily/' + t;
  const cur = (await store.get(path)) || {};
  const place = (await kv.get('place')) || DEFAULT_PLACE;
  const cfg = (await store.get(BASE + '/config')) || {};
  const sign = SIGN_NAMES.includes(cfg.my_sign) ? cfg.my_sign : '게자리';
  const next = { ...cur, date: t };
  let changed = false;
  const w = cur.weather;
  if (force || !w || !w.live || !w.fetchedAt || Date.now() - w.fetchedAt > 45 * 60e3 || cur.place !== place.name) {
    try { next.weather = await fetchWeather(place); next.place = place.name; changed = true; } catch (e) { console.warn('날씨', e); }
  }
  if (!cur.fortune || cur.fortune.sign !== sign || cur.fortune.date !== t) {
    const gcfg = await kv.get('gemini');
    if (gcfg && (gcfg.freeKey || gcfg.paidKey)) {
      try { next.fortune = await makeFortune(gcfg, sign, t); changed = true; } catch (e) { console.warn('운세', e); }
    }
  }
  if (changed) { next.at = stamp(); await store.set(path, next); }
  return next;
}

/* ---------- 알림 메시지 (서비스 워커에서 씀) ---------- */
const wLine = w => `${w.desc || ''} ${w.temp ?? ''}° (최저 ${w.lo ?? '?'}° / 최고 ${w.hi ?? '?'}°${w.pop != null ? ', 비 올 확률 ' + w.pop + '%' : ''})`;
async function sunMessage(store, kv, { morning = false, night = false, quick = false, later = false } = {}) {
  const gcfg = await kv.get('gemini');
  const c = (await store.get(BASE + '/config')) || {};
  if (!gcfg || !(gcfg.freeKey || gcfg.paidKey)) throw new Error('Gemini 키가 없음');
  if (!c.ai_name) throw new Error('캐릭터 설정이 없음');
  const ai = c.ai_name, user = c.user_name || '나';
  const nm = s => String(s || '').split('{ai}').join(ai).split('{user}').join(user);
  const mem = (await store.get(BASE + '/memory')) || {};
  const pr = c.prompt || {};
  const parts = [nm('아래 설정의 캐릭터 {ai}이(가) 되어 {user}에게 보낼 글만 써. 설명·머리말·따옴표 없이 본문만.')];
  for (const [k, title] of [['character', '캐릭터'], ['user', '{user}에 대해'], ['examples', '말투 예시'], ['rules', '절대 규칙']]) if (pr[k]) parts.push('# ' + nm(title) + '\n' + nm(pr[k]));
  parts.push(nm('# 형식 규칙\n- 지금은 {ai}이(가) {user}와(과) 휴대폰 메신저로 대화하는 상황이야.\n- 행동 묘사(*…*, (웃음) 같은 괄호)는 쓰지 말고, 실제로 보낼 말만 써.\n- [대화] 안의 [시각] 표시는 참고용이야. 답에는 시각을 붙이지 마.'));
  // 최근 대화
  const dayKeys = (await store.keys(BASE + '/chat/days/')).sort().slice(-2);
  let msgs = [];
  for (const k of dayKeys) msgs = msgs.concat(((await store.get(k)) || {}).msgs || []);
  msgs = msgs.filter(m => m && m.at).slice(-20);
  const last = msgs[msgs.length - 1];
  const gapH = last ? (Date.now() - Date.parse(last.at)) / 3600e3 : 24;
  const hist = msgs.map(m => `[${m.at.slice(5, 16).replace('T', ' ')}] ${m.from === 'ai' ? ai : user}: ${m.text || '(사진)'}`).join('\n');
  const now = stamp();
  let ctx = '';
  if (morning && !later) {
    const D = (await store.get('daily/' + now.slice(0, 10))) || {};
    if (D.weather) ctx += `# 오늘 ${D.place || ''} 날씨\n${wLine(D.weather)}\n\n`;
    if (D.fortune) ctx += `# ${user}의 오늘 별자리 운세 (${D.fortune.sign})\n${D.fortune.rank}위 — ${D.fortune.text}\n\n`;
  }
  const prompt = parts.join('\n\n') + '\n\n' +
    (later
      ? nm('이 메시지는 미리 써 두었다가 나중에 {ai}이(가) 먼저 연락할 때 보내질 거야. 언제 보내질지 모르니 정확한 시각·요일·날씨는 말하지 말고, 최근 대화를 자연스럽게 이어 가거나 {user}의 안부를 챙기는 말로 써.\n')
      : nm(`지금은 ${now.slice(0, 10)} ${now.slice(11, 16)}. 마지막으로 대화한 뒤 ${gapH >= 24 ? Math.round(gapH / 24) + '일' : Math.max(1, Math.round(gapH)) + '시간'}쯤 지났어.\n`)) +
    nm(morning ? '아침이야. {ai}이(가) 먼저 {user}에게 아침 인사를 보내. 오늘 날씨나 운세를 자연스럽게 챙겨 줘도 좋아.\n\n' : night ? '새벽이야. {ai}이(가) {user}에게 잘 자라는 다정한 메시지를 보내. 아직 안 자고 있으면 얼른 자라고 챙겨 주고, 오늘 하루 있었던 일에 자연스럽게 이어지게.\n\n' : '{ai}이(가) 먼저 {user}에게 메신저를 보내. 지금 시간대와 마지막 대화 흐름에 자연스럽게 이어지게.\n\n') +
    ctx + `# 기억\n${mem.summary || '(아직 없음)'}\n\n# 최근 대화\n${hist || '(없음)'}\n\n` +
    `# 쓰는 법\n${nm(pr.chat || '짧은 말풍선 1~3개. 메신저처럼 자연스럽게.')}\n- 말풍선마다 줄을 바꿔. 메시지 본문만, 최대 3줄.`;
  // 폰 알림은 빨리 써야 해서(아이폰이 오래 안 기다려 줌) '빠름' 모델로
  const text = await gem(gcfg, prompt, quick ? { tier: 'quick', ms: 25000 } : { tier: (c.tier && c.tier.chat) || 'default' });
  const lines = text.replace(/\*[^*\n]+\*/g, '').split('\n')
    .map(l => l.trim().replace(/^\[[0-9: \-]+\]\s*/, '').replace(new RegExp('^' + ai.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[:：]\\s*'), '').replace(/^["“”]+|["“”]+$/g, '').trim())
    .filter(l => l && !/^\([^()]*\)$/.test(l)).slice(0, 3);
  if (!lines.length) throw new Error('빈 답장');
  if (later) return { title: ai, lines };
  return saveSun(store, lines);
}
/* 알림으로 보낸 말을 채팅에도 남기기 */
async function saveSun(store, lines) {
  const c = (await store.get(BASE + '/config')) || {};
  const ai = c.ai_name || 'bbo';
  const now = stamp();
  const out = lines.map(b => ({ id: 'a' + Date.now().toString(16) + Math.random().toString(16).slice(2, 6), from: 'ai', text: b, at: now, sun: true }));
  const dk = BASE + '/chat/days/' + now.slice(0, 10);
  const day = (await store.get(dk)) || { date: now.slice(0, 10), msgs: [] };
  day.msgs = (day.msgs || []).concat(out);
  await store.set(dk, day);
  const st = (await store.get(BASE + '/state')) || {};
  await store.set(BASE + '/state', { ...st, lastSun: now });
  return { title: ai, body: lines.join('\n'), lines, photo: c.ai_photo || '' };
}

/* 알림용 말을 미리 써 두기
   알림이 오면 기다릴 필요 없이 바로 띄우려고, 다음 알림에 보낼 말을 미리 써 둬요.
   API를 아끼려고 '필요할 때만' 써요:
   - 아직 안 써 둔 것, 또는 그 뒤로 대화가 더 이어진 것(대화가 2분 넘게 멈췄을 때만)
   - 아침 인사는 새벽~아침에만, 잘 자 인사는 밤~새벽에만 준비 */
function kstHour() { return (new Date().getUTCHours() + 9) % 24; }
async function lastMsg(store) {
  const ks = (await store.keys(BASE + '/chat/days/')).sort();
  for (let i = ks.length - 1; i >= 0; i--) {
    const ms = (((await store.get(ks[i])) || {}).msgs || []).filter(m => m && m.at);
    if (ms.length) return ms[ms.length - 1];
  }
  return null;
}
let prefilling = null;
function prefillSun(store, kv) {
  if (prefilling) return prefilling;
  prefilling = (async () => {
    const q = (await kv.get('sunQ')) || {};
    const last = await lastMsg(store);
    const lastId = last ? last.id : '';
    // 지금 채팅 중이면(마지막 말이 2분 안) 나중에
    const chatting = last && !last.sun && Date.now() - Date.parse(last.at) < 2 * 60e3;
    const h = kstHour();
    if (chatting) return 0;
    const kinds = ['sun'];
    if (h < 10) kinds.push('morning');
    if (h >= 21 || h < 5) kinds.push('night');
    let made = 0;
    for (const k of kinds) {
      const it = q[k];
      const fresh = it && it.lines && it.lines.length && Date.now() - (it.made || 0) < 12 * 3600e3;
      if (fresh && it.lastId === lastId) continue; // 그 뒤로 대화가 그대로면 다시 안 써요
      try {
        const m = await sunMessage(store, kv, { morning: k === 'morning', night: k === 'night', later: true });
        q[k] = { lines: m.lines, made: Date.now(), lastId }; made++;
        await kv.set('sunQ', q); await kv.set('sunQErr', '');
      } catch (e) { await kv.set('sunQErr', String(e && e.message || e)); break; }
    }
    return made;
  })().finally(() => { prefilling = null; });
  return prefilling;
}

g.bboToday = { stamp, today, gem, fetchWeather, placeName, refreshDaily, sunMessage, saveSun, prefillSun, DEFAULT_PLACE, ranksFor };

/* =================== 여기부터 페이지에서만 =================== */
if (typeof document === 'undefined') return;

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

function pageStore() {
  const B = window.__bbo;
  return {
    get: async p => (await B.db.doc(p).get()).data(),
    set: (p, v) => B.db.doc(p).set(v),
  };
}
const pageKV = () => ({ get: k => window.__bbo.kvGet(k), set: (k, v) => window.__bbo.kvSet(k, v) });

let busy = false;
async function refresh(force) {
  if (busy || !window.__bbo) return; busy = true;
  try { await refreshDaily(pageStore(), pageKV(), { force }); } catch (e) { console.warn(e); } finally { busy = false; }
}

/* 위치 정하기 */
async function setLocation() {
  if (!navigator.geolocation) return alert('이 브라우저는 위치를 못 알려 줘요');
  navigator.geolocation.getCurrentPosition(async pos => {
    const lat = +pos.coords.latitude.toFixed(4), lon = +pos.coords.longitude.toFixed(4);
    const name = await placeName(lat, lon);
    await window.__bbo.kvSet('place', { lat, lon, name });
    await refresh(true);
    alert(`날씨 위치를 '${name}'(으)로 바꿨어요`);
  }, e => alert('위치를 못 가져왔어요: ' + e.message), { enableHighAccuracy: false, timeout: 15000 });
}

/* ---------- 폰 알림 켜기 ---------- */
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/* 알림 담당(서비스 워커)이 멈춰 있으면 다시 등록하고 켜질 때까지 기다림 */
async function activeReg() {
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg || !reg.active) {
    reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const w = reg.installing || reg.waiting;
    if (w && !reg.active) await new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('알림 담당이 아직 준비가 안 됐어요. 앱을 닫았다 다시 열고 눌러 주세요.')), 15000);
      w.addEventListener('statechange', () => { if (w.state === 'activated') { clearTimeout(t); res(); } else if (w.state === 'redundant') { clearTimeout(t); rej(new Error('알림 담당을 켜지 못했어요. 앱을 닫았다 다시 열어 주세요.')); } });
    });
  }
  return reg;
}
async function vapidKeys() {
  let v = await window.__bbo.kvGet('vapid');
  if (v && v.publicKey && v.privateKey) return v;
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const pub = await crypto.subtle.exportKey('raw', k.publicKey);
  const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
  v = { publicKey: b64u(pub), privateKey: jwk.d };
  await window.__bbo.kvSet('vapid', v);
  return v;
}
async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return alert(isIOS && !standalone()
      ? '지금은 Safari 창으로 열려 있어서 알림을 켤 수 없어요.\n\n홈 화면 아이콘으로 열었는데도 이 창이 뜨면(위에 주소창이 보이면), 아이콘을 길게 눌러 삭제한 뒤 Safari 공유 → 홈 화면에 추가에서 「웹 앱으로 열기」를 켜고 다시 추가해 주세요.'
      : isIOS ? '아이폰을 iOS 16.4 이상으로 업데이트해야 알림을 받을 수 있어요. (설정 → 일반 → 소프트웨어 업데이트)'
      : '이 브라우저는 알림을 지원하지 않아요');
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return alert('알림이 꺼져 있어요. 폰 설정에서 이 앱의 알림을 허용해 주세요.');
  const reg = await activeReg();
  const v = await vapidKeys();
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const cur = sub.options && sub.options.applicationServerKey && b64u(sub.options.applicationServerKey);
    if (cur && cur !== v.publicKey) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(v.publicKey) });
  const conf = JSON.stringify({ subscription: sub.toJSON(), vapid: v });
  showPushConfig(conf);
}
function showPushConfig(conf) {
  let o = document.getElementById('pushOv');
  if (!o) {
    o = document.createElement('div'); o.id = 'pushOv';
    o.innerHTML = `<div class="box"><h2>폰 알림 연결</h2>
<p>아래 글을 복사해서 GitHub 저장소에 한 번만 넣어 주세요. 그러면 하루 여덟 번(새벽 2시 잘 자 인사, 아침 8시 아침 인사, 낮·저녁·밤에 틈틈이) 캐릭터가 먼저 메시지를 보내 줘요.</p>
<ol><li>GitHub 저장소 213 → <b>Settings</b> → <b>Secrets and variables</b> → <b>Actions</b></li>
<li><b>New repository secret</b> → 이름: <code>PUSH_CONFIG</code></li>
<li>내용에 아래 글을 그대로 붙여넣고 저장</li>
<li><b>Actions</b> 탭 → <b>bbo 알림</b> → <b>Run workflow</b>로 바로 시험</li></ol>
<p style="color:#c33">이 글은 비밀번호처럼 다뤄 주세요. 다른 사람에게 보여 주지 마세요.</p>
<textarea readonly rows="5"></textarea>
<div class="row"><button data-a="test">이 기기에서 시험 알림</button><button class="pri" data-a="copy">복사</button></div>
<div class="row"><button data-a="close">닫기</button></div><div class="msg"></div><p class="plog" style="margin-top:10px;font-size:12px;opacity:.7"></p></div>`;
    const st = document.createElement('style');
    st.textContent = `#pushOv{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;font:14px/1.5 Pretendard,-apple-system,sans-serif}
#pushOv .box{background:light-dark(#fff,#24262a);color:light-dark(#191919,#ececec);border-radius:16px;max-width:440px;width:100%;max-height:90vh;overflow:auto;padding:20px}
#pushOv h2{margin:0 0 6px;font-size:18px}#pushOv p,#pushOv ol{margin:0 0 10px;font-size:13px}#pushOv ol{padding-left:18px}
#pushOv textarea{width:100%;box-sizing:border-box;font:12px/1.4 ui-monospace,monospace;padding:8px;border-radius:10px;border:1px solid light-dark(#ddd,#3a3d42);background:light-dark(#fafafa,#1b1c1f);color:inherit}
#pushOv .row{display:flex;gap:8px;margin-top:10px}#pushOv button{flex:1;padding:11px;border-radius:10px;border:0;font:inherit;font-weight:600;cursor:pointer;background:light-dark(#eee,#3a3d42);color:inherit}
#pushOv button.pri{background:#fee500;color:#191919}#pushOv .msg{min-height:1.4em;margin-top:8px;font-size:13px}`;
    document.head.appendChild(st); document.body.appendChild(o);
    o.addEventListener('click', async e => {
      const a = e.target.closest('button')?.dataset.a; const msg = o.querySelector('.msg');
      if (a === 'close' || e.target === o) o.style.display = 'none';
      if (a === 'copy') { const ta = o.querySelector('textarea'); ta.select(); try { await navigator.clipboard.writeText(ta.value); msg.textContent = '복사했어요'; } catch { document.execCommand('copy'); msg.textContent = '복사했어요'; } }
      if (a === 'test') { const reg = await activeReg(); await reg.showNotification('bbo', { body: '알림이 잘 와요 ♡', icon: 'icon-192-v2.png', badge: 'icon-192-v2.png' }); msg.textContent = '알림을 보냈어요. 안 보이면 폰의 알림 설정을 확인해 주세요.'; }
    });
  }
  o.querySelector('textarea').value = conf;
  // 마지막으로 폰에 알림이 도착한 기록
  (async () => {
    const L = await window.__bbo.kvGet('pushLog').catch(() => null);
    const el = o.querySelector('.plog'); if (!el) return;
    if (!L) { el.textContent = '마지막 알림 기록: 아직 정해진 시간 알림이 이 폰에 도착한 적이 없어요.'; return; }
    const d = new Date(L.at);
    el.textContent = `마지막 알림 기록: ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} 도착 · ${L.st}${L.ms ? ` (${(L.ms / 1000).toFixed(1)}초)` : ''}`;
    const Q = (await window.__bbo.kvGet('sunQ').catch(() => null)) || {};
    const n = ['sun', 'morning', 'night'].filter(k => Q[k] && Q[k].lines && Q[k].lines.length).length;
    const er = await window.__bbo.kvGet('sunQErr').catch(() => null);
    el.textContent += ` · 미리 써 둔 말 ${n}개${er ? ' (못 쓴 이유: ' + er + ')' : ''}`;
  })();
  o.querySelector('.msg').textContent = '';
  o.style.display = 'flex';
}

document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button'); if (!b) return;
  if (b.id === 'bPush') enablePush().catch(er => alert('알림을 켜지 못했어요: ' + er.message));
  if (b.id === 'bLoc') setLocation();
  if (b.id === 'bWx') refresh(true);
});

/* 앱이 열려 있을 때: 처음, 다시 볼 때, 30분마다 */
/* 알림용 말을 미리 써 두라고 알림 담당(서비스 워커)에게 부탁 */
async function prefill() {
  try { const reg = await navigator.serviceWorker.ready; (navigator.serviceWorker.controller || reg.active)?.postMessage({ type: 'bbo-prefill' }); } catch (e) {}
}
function start() { if (!window.__bbo) return setTimeout(start, 500); setTimeout(() => refresh(false), 1500); setTimeout(prefill, 6000); }
start();
// 앱을 닫거나 다른 앱으로 갈 때 바로, 그리고 앱을 보고 있는 동안 3분마다 (대화가 멈췄을 때만 실제로 써요)
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(false); setTimeout(prefill, 4000); } else prefill(); });
setInterval(() => { if (!document.hidden) prefill(); }, 3 * 60e3);
setInterval(() => { if (!document.hidden) refresh(false); }, 30 * 60e3);
// 알림을 눌러 열었으면 주소의 ?from=push 를 지움
if (location.search.includes('from=push')) history.replaceState(null, '', location.pathname);
})(self);
