/* bbo 서비스 워커
   - _blob/<id> 주소로 요청한 사진·글꼴을 IndexedDB에서 꺼내 보여 줌
   - 앱 파일을 저장해 두어 인터넷이 약해도 열리게 함
   - 폰 알림(Web Push)이 오면 캐릭터 메시지를 만들어 대화에 넣고 알림으로 보여 줌 */
importScripts('today.js?v=13');  // 고치면 숫자를 올려서 새 파일을 받게 함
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
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data && e.data.text() }; }
  e.waitUntil((async () => {
    const T = self.bboToday;
    let msg = null;
    try {
      if (data.kind === 'morning') await T.refreshDaily(store, kv).catch(() => {});
      msg = await T.sunMessage(store, kv, { morning: data.kind === 'morning', night: data.kind === 'night' });
      if (msg) await tellPages();
    } catch (er) { /* 키가 없거나 Gemini가 안 되면 기본 문구로 */ }
    const cfg = (await store.get('data/users/local/config').catch(() => null)) || {};
    const title = (msg && msg.title) || data.title || cfg.ai_name || 'bbo';
    // 카톡처럼 말풍선 하나에 알림 하나씩, 조금씩 간격을 두고 보냄
    const lines = String((msg && msg.body) || data.body || '메시지가 왔어요 ♡').split('\n').map(x => x.trim()).filter(Boolean);
    const t0 = Date.now();
    for (let i = 0; i < lines.length; i++) {
      if (i) await new Promise(r => setTimeout(r, 1500));
      await self.registration.showNotification(title, {
        body: lines[i], icon: 'icon-192-v2.png', badge: 'icon-192-v2.png', tag: 'bbo-' + t0 + '-' + i,
        timestamp: Date.now(), data: { url: './?from=push' },
      });
    }
  })());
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
