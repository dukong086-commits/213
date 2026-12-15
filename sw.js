/* bbo 서비스 워커
   - _blob/<id> 주소로 요청한 사진·글꼴을 IndexedDB에서 꺼내 보여 줌
   - 앱 파일을 저장해 두어 인터넷이 약해도 열리게 함
   - 폰 알림(Web Push)이 오면 캐릭터 메시지를 만들어 대화에 넣고 알림으로 보여 줌 */
importScripts('today.js?v=14');  // 고치면 숫자를 올려서 새 파일을 받게 함
const SHELL = 'bbo-shell-v3';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('bbo-shell-') && k !== SHELL) await caches.delete(k);
  await self.clients.claim();
})()));

/* ---------- IndexedDB ---------- */
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('bbo', 2);
    r.onupgradeneeded = () => { for (const n of ['docs', 'blobs', 'kv']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
    r.onerror = () => rej(r.error);
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => d.close(); res(d); };
  });
}
async function op(store, mode, fn) {
  const d = await openDB();
  try {
    return await new Promise((res, rej) => {
      const t = d.transaction(store, mode), q = fn(t.objectStore(store));
      let out; if (q) q.onsuccess = () => { out = q.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  } finally { d.close(); }
}
const store = {
  get: p => op('docs', 'readonly', s => s.get(p)),
  set: (p, v) => op('docs', 'readwrite', s => s.put(v, p)),
  keys: async prefix => ((await op('docs', 'readonly', s => s.getAllKeys())) || []).filter(k => String(k).startsWith(prefix)),
};
const kv = { get: k => op('kv', 'readonly', s => s.get(k)), set: (k, v) => op('kv', 'readwrite', s => s.put(v, k)) };

/* ---------- 요청 처리 ---------- */
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return;
  const i = url.pathname.indexOf('/_blob/');
  if (i >= 0) {
    const id = decodeURIComponent(url.pathname.slice(i + 7));
    e.respondWith(op('blobs', 'readonly', s => s.get(id)).then(
      b => b ? new Response(b, { headers: { 'content-type': b.type || 'application/octet-stream', 'cache-control': 'no-store' } }) : new Response('', { status: 404 }),
      () => new Response('', { status: 500 })
    ));
    return;
  }
  // 앱 파일: 인터넷 먼저, 안 되면 저장해 둔 것
  e.respondWith((async () => {
    try {
      // 항상 새 버전인지 확인. 아이폰은 페이지 이동 요청에 옵션을 붙이면 오류가 나서 주소로 새로 만듦
      let req;
      try { req = e.request.mode === 'navigate' ? new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : new Request(e.request, { cache: 'no-cache' }); }
      catch { req = e.request; }
      const r = await fetch(req);
      if (r.ok) { const c = await caches.open(SHELL); c.put(e.request, r.clone()); }
      return r;
    } catch (er) {
      const hit = await caches.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw er;
    }
  })());
});

/* ---------- 폰 알림 ---------- */
async function tellPages() {
  for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ type: 'bbo-docs' });
}
/* 폰 알림
   아이폰은 알림이 오면 앱을 아주 잠깐만 깨워 줘요. 그 안에 알림을 못 띄우면 그냥 꺼 버려요.
   그래서 오빠가 보낼 말을 '미리' 써 두고(sunQ), 알림이 오면 그 말을 바로 띄우고 채팅에도 남겨요.
   미리 써 둔 게 없을 때만 그 자리에서 쓰고(최대 7초), 다 쓰고 나면 다음 번 말을 또 미리 써 둬요. */
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    const T = self.bboToday;
    const t0 = Date.now();
    const kind = ['morning', 'night'].includes(data.kind) ? data.kind : 'sun';
    // 알림이 실제로 왔는지, 어디까지 됐는지 기록 (설정 > 폰 알림에서 보여 줘요)
    const log = st => kv.set('pushLog', { at: new Date(t0).toISOString(), kind, st, ms: Date.now() - t0 }).catch(() => {});
    log('받음');
    const cfg = (await store.get('data/users/local/config').catch(() => null)) || {};
    const name = cfg.ai_name || 'bbo';
    const show = (title, lines) => Promise.all(lines.map((ln, i) => self.registration.showNotification(title, {
      body: ln, icon: 'icon-192-v2.png', badge: 'icon-192-v2.png', tag: 'bbo-' + t0 + '-' + i,
      timestamp: Date.now() + i, data: { url: './?from=push' },
    })));
    const fallback = data.body || '메시지가 왔어요 ♡';

    // 1) 미리 써 둔 말이 있으면 바로
    const q = (await kv.get('sunQ').catch(() => null)) || {};
    const it = (q[kind] && q[kind].lines && q[kind].lines.length) ? q[kind] : q.sun; // 아침·밤용이 없으면 그냥 연락용으로
    const usedKind = it === q[kind] ? kind : 'sun';
    if (it && it.lines && it.lines.length) {
      await show(name, it.lines);
      delete q[usedKind]; await kv.set('sunQ', q).catch(() => {});
      await T.saveSun(store, it.lines).catch(() => {});
      tellPages().catch(() => {});
      await log('미리 써 둔 말로 알림 띄움');
      await T.prefillSun(store, kv).catch(() => {});
      return;
    }

    // 2) 없으면 그 자리에서 (최대 7초)
    let err = '';
    const job = (async () => {
      if (kind === 'morning') await Promise.race([T.refreshDaily(store, kv).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
      const m = await T.sunMessage(store, kv, { morning: kind === 'morning', night: kind === 'night', quick: true });
      tellPages().catch(() => {});
      return m;
    })().catch(er => { err = String(er && er.message || er); return null; });
    const msg = await Promise.race([job, new Promise(r => setTimeout(() => r('late'), 7000))]);
    if (msg && msg !== 'late') { await show(msg.title || name, msg.lines); await log('그 자리에서 써서 알림 띄움'); }
    else if (msg === null) { await show(name, [fallback]); await log('답장 실패 → 기본 알림 (' + err + ')'); }
    else {
      await show(name, [fallback]);
      await log('늦어서 기본 알림 먼저 띄움');
      const m2 = await job;
      if (m2 && m2.lines) { await show(m2.title || name, m2.lines); await log('기본 알림 → 답장으로 바꿈'); }
      else await log('답장 실패 → 기본 알림 (' + err + ')');
    }
    await T.prefillSun(store, kv).catch(() => {});
  })());
});
/* 앱이 열려 있을 때 알림용 말을 미리 써 두라는 부탁 */
self.addEventListener('message', e => {
  if (e.data && e.data.type === 'bbo-prefill') e.waitUntil(self.bboToday.prefillSun(store, kv).catch(() => {}));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    for (const n of await self.registration.getNotifications()) n.close(); // 하나 누르면 나머지 줄도 같이 정리
    const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      if (c.url.startsWith(self.registration.scope) && 'focus' in c) { c.postMessage({ type: 'bbo-docs' }); return c.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
