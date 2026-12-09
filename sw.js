/* _blob/<id> 주소로 요청한 사진·글꼴을 IndexedDB에서 꺼내 보여 줘요. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

function getBlob(id) {
  return new Promise((res, rej) => {
    const r = indexedDB.open('bbo', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('blobs'); };
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const q = r.result.transaction('blobs').objectStore('blobs').get(id);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    };
  });
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  const i = url.pathname.indexOf('/_blob/');
  if (i < 0) return;
  const id = decodeURIComponent(url.pathname.slice(i + 7));
  e.respondWith(getBlob(id).then(
    b => b ? new Response(b, { headers: { 'content-type': b.type || 'application/octet-stream', 'cache-control': 'no-store' } }) : new Response('', { status: 404 }),
    () => new Response('', { status: 500 })
  ));
});
