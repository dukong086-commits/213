/* 노래 링크 읽기 + 앨범 커버
   - 링크를 보내면 제목·가수·커버를 알아서 찾아 줌 (키 필요 없음)
     스포티파이: Spotify oEmbed / 유튜브·유튜브 뮤직: noembed / 애플뮤직: iTunes 조회
   - 커버는 iTunes 검색으로 찾고, 한 번 찾은 건 이 기기에 기억해 둠
   - 못 읽는 링크(멜론, 짧은 링크 등)는 예전처럼 제목을 물어봄 */
(function () {
'use strict';
const COVER_KEY = 'bbo.songs3';  // 검색어 -> {cover, url, at}

function jsonp(url, ms = 7000) {
  return new Promise((res, rej) => {
    const cb = '__bboj' + Math.random().toString(36).slice(2);
    const s = document.createElement('script');
    const done = () => { clearTimeout(t); delete window[cb]; s.remove(); };
    const t = setTimeout(() => { done(); rej(new Error('timeout')); }, ms);
    window[cb] = d => { done(); res(d); };
    s.onerror = () => { done(); rej(new Error('load')); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
    document.head.appendChild(s);
  });
}
async function getJSON(url, ms = 7000) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const big = u => u ? String(u).replace(/\/\d+x\d+(bb)?\.(jpg|png|webp)$/i, '/300x300bb.$2') : '';

/* 유튜브 제목 정리: "가수 - 제목 (Official MV)" → {artist, title} */
function cleanYT(title, author) {
  let t = String(title || '')
    .replace(/[\[【(（][^\]】)）]*(official|mv|m\/v|music video|lyric|가사|audio|visualizer|performance|live|special|teaser|eng|sub)[^\]】)）]*[\]】)）]/gi, '')
    .replace(/\b(official\s*(music\s*)?video|official\s*audio|m\/?v)\b/gi, '')
    .replace(/\s{2,}/g, ' ').trim();
  let artist = String(author || '').replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').replace(/\s*(official|공식)\s*(channel)?$/i, '').trim();
  t = t.replace(/\s*\b(official|공식)\s*$/i, '').trim();
  const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  const q = t.match(/^(.+?)\s*['‘"“](.+?)['’"”]\s*$/);   // 가수 '제목' 모양
  if (m) { artist = m[1].trim(); t = m[2].trim(); }
  else if (q) { artist = q[1].trim(); t = q[2].trim(); }
  t = t.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
  return { title: t, artist };
}

/* iTunes 검색으로 곡 찾기 (커버·가수 보충) */
async function itunesFind(artist, title) {
  const term = [artist, title].filter(Boolean).join(' ').trim();
  if (!term) return null;
  const u = 'https://itunes.apple.com/search?entity=song&limit=1&country=kr&term=' + encodeURIComponent(term);
  // 1) 일반 요청 → 2) 안 되면 JSONP 방식 → 3) 그래도 안 되면 Deezer에서 커버만
  let j = null;
  try { j = await getJSON(u); } catch (e) { MLOG('itunes fetch', e.message); }
  if (!j) { try { j = await jsonp(u); } catch (e) { MLOG('itunes jsonp', e.message); } }
  const r = j && j.results && j.results[0];
  if (r) return { title: r.trackName, artist: r.artistName, cover: big(r.artworkUrl100), url: r.trackViewUrl || '' };
  try {
    const d = await jsonp('https://api.deezer.com/search?output=jsonp&limit=1&q=' + encodeURIComponent(term));
    const x = d && d.data && d.data[0];
    if (x) {
      // Deezer 곡 링크로 song.link에 물어서 애플뮤직 곡 주소를 받아 옴
      let url = '';
      if (x.link) {
        try {
          const L = await getJSON('https://api.song.link/v1-alpha.1/links?userCountry=KR&url=' + encodeURIComponent(x.link), 9000);
          url = (L && L.linksByPlatform && L.linksByPlatform.appleMusic && L.linksByPlatform.appleMusic.url) || '';
        } catch (e) { MLOG('songlink', e.message); }
      }
      return { title: x.title, artist: x.artist && x.artist.name, cover: (x.album && (x.album.cover_medium || x.album.cover)) || '', url };
    }
  } catch (e) { MLOG('deezer', e.message); }
  return null;
}
/* 문제 찾기용 기록: 설정 없이도 콘솔과 window.__bboMusicLog 에 남김 */
function MLOG(...a) { (window.__bboMusicLog = window.__bboMusicLog || []).push(a.join(' ')); console.warn('[music]', ...a); }

/* 링크 → {title, artist, cover} 또는 null */
async function lookup(url) {
  let u; try { u = new URL(url); } catch { return null; }
  const host = u.host.replace(/^www\./, '');
  try {
    if (host === 'open.spotify.com') {
      const j = await getJSON('https://open.spotify.com/oembed?url=' + encodeURIComponent(url));
      const out = { title: j.title || '', artist: '', cover: j.thumbnail_url || '' };
      if (out.title) { const it = await itunesFind('', out.title).catch(() => null); if (it && it.title && it.title.toLowerCase() === out.title.toLowerCase()) out.artist = it.artist; }
      return out.title ? out : null;
    }
    if (/(^|\.)youtube\.com$/.test(host) || host === 'youtu.be') {
      const j = await getJSON('https://noembed.com/embed?url=' + encodeURIComponent(url));
      if (!j || j.error || !j.title) return null;
      const g = cleanYT(j.title, j.author_name);
      const it = await itunesFind(g.artist, g.title).catch(() => null);
      return { title: g.title, artist: g.artist || (it && it.artist) || '', cover: (it && it.cover) || j.thumbnail_url || '' };
    }
    if (host === 'music.apple.com') {
      const seg = u.pathname.split('/').filter(Boolean);
      const id = u.searchParams.get('i') || [...seg].reverse().find(s => /^\d+$/.test(s)) || (seg[seg.length - 1] || '').replace(/^.*?(\d+)$/, '$1');
      if (!/^\d+$/.test(id)) return null;
      const country = /^[a-z]{2}$/.test(seg[0]) ? seg[0] : 'kr';
      const j = await jsonp(`https://itunes.apple.com/lookup?id=${id}&country=${country}`);
      const r = j && j.results && j.results[0];
      if (!r) return null;
      return { title: r.trackName || r.collectionName || '', artist: r.artistName || '', cover: big(r.artworkUrl100) };
    }
  } catch (e) { console.warn('노래 링크', e); }
  return null;
}

/* ---------- 커버 그림 채우기 ---------- */
function coverCache() { try { return JSON.parse(localStorage.getItem(COVER_KEY)) || {}; } catch { return {}; } }
function saveCover(k, v) { const c = coverCache(); c[k] = v; const ks = Object.keys(c); if (ks.length > 400) delete c[ks[0]]; try { localStorage.setItem(COVER_KEY, JSON.stringify(c)); } catch {} }
const pending = new Map();
function coverFor(q) {
  const c = coverCache();
  // 애플뮤직 링크를 아직 못 찾은 노래는 6시간 뒤에 다시 찾아봄
  if (q in c && (c[q].url || Date.now() - (c[q].at || 0) < 6 * 3600e3)) return Promise.resolve(c[q]);
  if (!pending.has(q)) pending.set(q, itunesFind('', q).then(r => { const v = { cover: (r && r.cover) || '', url: (r && r.url) || '', at: Date.now() }; if (v.cover || v.url) saveCover(q, v); return v; }, () => ({})).finally(() => setTimeout(() => pending.delete(q), 1000)));
  return pending.get(q);
}
function paintCover(el, src) {
  if (!src || el.querySelector('img')) return;
  const im = new Image(); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.src = src;
  im.onload = () => { el.textContent = ''; el.appendChild(im); el.classList.add('has-img'); };
}
function fill(root) {
  for (const el of (root.querySelectorAll ? root.querySelectorAll('.mu-art[data-cq], .mu-art[data-cover]') : [])) {
    if (el.dataset.done) continue; el.dataset.done = '1';
    if (el.dataset.cover) { paintCover(el, el.dataset.cover); continue; }
    coverFor(el.dataset.cq).then(v => {
      v = v || {};
      paintCover(el, v.cover);
      // 오빠가 추천한 노래: 애플뮤직 곡 링크로 바꾸고, 대화에도 저장해 둠
      if (v.url) {
        const l = el.parentNode && el.parentNode.querySelector('.mu-l');
        if (l) { l.textContent = ''; const a = document.createElement('a'); a.href = v.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Apple Music에서 듣기'; l.appendChild(a); }
        if (el.dataset.mid && window.__bboSongFound) window.__bboSongFound(el.dataset.mid, v);
      }
    });
  }
}
new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) fill(n.matches && n.matches('.mu-art') ? n.parentNode : n); })
  .observe(document.documentElement, { childList: true, subtree: true });
const st = document.createElement('style');
st.textContent = '.mu-art.has-img{background:none!important;overflow:hidden}.mu-art img{width:100%;height:100%;object-fit:cover;border-radius:8px;display:block}';
document.head.appendChild(st);

window.bboMusic = { lookup, itunesFind, cleanYT };
})();
