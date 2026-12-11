/* 아이팟 플레이리스트: 주고받은 노래를 커버플로우로 넘겨 보고 30초 미리듣기 */
(function () {
  function nmGa(x){x=String(x||'');var c=x.charCodeAt(x.length-1);return (c>=0xAC00&&c<=0xD7A3&&(c-0xAC00)%28)?x+'이가':x+'가'}
  var css = `
#podOv{position:fixed;inset:0;z-index:9000;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(0,0,0,.45);font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif!important;letter-spacing:-.2px}
#podOv *{font-family:inherit!important;box-sizing:border-box}
#podOv.on{display:flex}
.ipod{width:100%;max-width:380px;max-height:calc(100% - env(safe-area-inset-top) - env(safe-area-inset-bottom));display:flex;flex-direction:column;border:1px solid #c9c9c9;border-radius:5px;overflow:hidden;background:#fff;color:#222;box-shadow:0 10px 30px -12px rgba(0,0,0,.5);-webkit-user-select:none;user-select:none}
.ipSb{flex:none;display:flex;align-items:center;gap:10px;height:28px;padding:0 6px 0 10px;font-size:11px;font-weight:700;background:linear-gradient(180deg,#fdfdfd,#dcdcdc);border-bottom:1px solid #a9a9a9}
.ipPl{width:12px;font-size:9px;color:#444}
.ipTt{flex:1;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ipBat{position:relative;width:20px;height:9px;padding:1px;border:1px solid #444;border-radius:1px}
.ipBat::after{content:"";position:absolute;right:-3px;top:2px;width:2px;height:3px;background:#444}
.ipBat i{display:block;width:72%;height:100%;background:#444}
.ipX{width:22px;height:22px;font-size:15px;line-height:1;color:#777;border:0;background:none}
.ipCf{flex:none;position:relative;height:196px;overflow:hidden;perspective:600px;background:linear-gradient(180deg,#242424,#000 70%);touch-action:pan-y}
.ipCv{position:absolute;left:50%;top:20px;width:110px;height:110px;margin-left:-55px;background:#3a3a3a;transition:transform .5s cubic-bezier(.2,.8,.2,1),filter .5s,opacity .3s;filter:brightness(.55);-webkit-box-reflect:below 1px linear-gradient(transparent 58%,rgba(255,255,255,.25))}
.ipCv.on{filter:none}
.ipCv img,.ipTh img{display:block;width:100%;height:100%;object-fit:cover}
.ipCv.noimg::before,.ipTh.noimg::before{content:"♪";display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:26px;color:#888}
.ipTh.noimg::before{font-size:12px;background:#eee}
.ipCap{position:absolute;left:0;right:0;bottom:8px;z-index:60;text-align:center;color:#eee;pointer-events:none}
.ipCap b{display:block;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 20px}
.ipCap small{font-size:10px;color:#999}
.ipCt{flex:none;display:flex;align-items:center;gap:4px;padding:7px 10px;border-top:1px solid #a9a9a9;border-bottom:1px solid #ddd;background:linear-gradient(180deg,#fdfdfd,#f1f1f1)}
.ipB{flex:none;display:flex;align-items:center;justify-content:center;width:22px;height:18px;color:#555;border:1px solid #d3d3d3;border-radius:2px;background:#fff;font-size:8px;padding:0}
.ipB.pl{width:26px}
.ipBar{flex:1;height:2px;margin:0 6px;background:#d9d9d9;border-radius:99px;position:relative}
.ipBar i{position:absolute;left:0;top:0;bottom:0;width:0;background:#222;border-radius:99px}
.ipTm{flex:none;width:30px;text-align:right;font-size:9.5px;color:#888;font-variant-numeric:tabular-nums}
.ipSp{flex:none;display:none;height:80px;background:#121212;border-bottom:1px solid #ddd}
.ipSp.on{display:block}
.ipSp iframe{display:block;width:100%;height:80px;border:0}
.ipLs{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch}
.ipRow{display:flex;align-items:center;gap:9px;padding:6px 10px;border-bottom:1px solid #ececec;color:#222;cursor:pointer}
.ipN{width:16px;flex:none;text-align:right;font-size:10px;color:#aaa}
.ipTh{width:32px;height:32px;flex:none;overflow:hidden;border:1px solid #ddd;background:#f2f2f2}
.ipT{flex:1;min-width:0}
.ipT b{display:block;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ipT small{display:block;font-size:10px;color:#999;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ipGo{flex:none;font-size:10px;color:#999;padding:4px 2px;text-decoration:none}
.ipRow.on{background:linear-gradient(180deg,#6e6e6e,#2a2a2a);border-color:#2a2a2a;color:#fff}
.ipRow.on .ipN,.ipRow.on small,.ipRow.on .ipGo{color:#ddd}
.ipEm{padding:30px 16px;text-align:center;font-size:11px;color:#999;line-height:1.7}
.ipFt{flex:none;display:flex;justify-content:space-between;padding:6px 10px;font-size:10px;color:#888;background:#f5f5f5;border-top:1px solid #e2e2e2}
.podc{display:flex!important;align-items:center;gap:10px;width:100%;text-align:left;color:inherit}
.podi{position:relative;flex:none;width:34px;height:44px;border:1px solid #bbb;border-radius:4px;background:linear-gradient(180deg,#fdfdfd,#e4e4e4)}
.podi::before{content:"";position:absolute;left:4px;right:4px;top:4px;height:15px;border:1px solid #999;background:#fff}
.podi i{position:absolute;left:50%;bottom:4px;width:16px;height:16px;margin-left:-8px;border:1px solid #aaa;border-radius:50%;background:#fff}
.podi i::after{content:"";position:absolute;left:50%;top:50%;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;border:1px solid #bbb;border-radius:50%}
.podt{flex:1;min-width:0}
.podt b{display:block;font-size:12px}
.podt small{font-size:10.5px;color:var(--sub)}
.poda{color:var(--sub);font-size:16px}
@media (prefers-color-scheme:dark){.ipod{filter:invert(1) hue-rotate(180deg)}.ipod img,.ipod .ipCf,.ipod .ipSp{filter:invert(1) hue-rotate(180deg)}.ipod .ipCf img{filter:none}}`;
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var ov = document.createElement('div'); ov.id = 'podOv';
  ov.innerHTML = '<div class="ipod"><div class="ipSb"><span class="ipPl">■</span><span class="ipTt">playlist</span><span class="ipBat"><i></i></span><button class="ipX" aria-label="닫기">×</button></div>'
    + '<div class="ipCf"><div class="ipCap"><b></b><small></small></div></div>'
    + '<div class="ipCt"><button class="ipB pv" aria-label="이전 곡">◀◀</button><button class="ipB pl" aria-label="재생">▶</button><button class="ipB nx" aria-label="다음 곡">▶▶</button><span class="ipBar"><i></i></span><span class="ipTm">0:30</span></div>'
    + '<div class="ipSp"><div class="ipSpIn"></div></div><div class="ipLs"></div><div class="ipFt"><span class="ipCnt">0 songs</span><span class="ipMode">spotify · 미리듣기</span></div></div>';
  document.body.appendChild(ov);
  function q(s) { return ov.querySelector(s); }
  var cf = q('.ipCf'), ls = q('.ipLs'), capB = q('.ipCap b'), capS = q('.ipCap small');
  var songs = [], cvs = [], rows = [], cur = 0, audio = new Audio(), playingI = -1, busy = false;
  audio.preload = 'none';

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cover(src, cls) {
    var w = document.createElement('span'); w.className = cls;
    setImg(w, src); return w;
  }
  function setImg(w, src) {
    var old = w.querySelector('img'); if (old) old.remove();
    if (!src) { w.classList.add('noimg'); return; }
    w.classList.remove('noimg');
    var im = document.createElement('img'); im.src = src; im.alt = '';
    im.onerror = function () { im.remove(); w.classList.add('noimg'); };
    w.appendChild(im);
  }
  function link(s) { return s.url || ('https://open.spotify.com/search/' + encodeURIComponent((s.artist + ' ' + s.title).trim())); }
  function sub(s) {
    var n = (window.__bboNames && window.__bboNames()) || { ai: '오빠', me: '나' };
    var d = /(\d{4})-(\d{2})-(\d{2})/.exec(s.date || '');
    return (s.artist ? s.artist + ' · ' : '') + nmGa(s.from === 'ai' ? n.ai : n.me) + ' 보냄' + (d ? ' · ' + (+d[2]) + '/' + (+d[3]) : '');
  }

  function setI(i) {
    if (!songs.length) return;
    cur = Math.max(0, Math.min(songs.length - 1, i));
    var w = cf.clientWidth, sz = 110, gap1 = Math.max(sz * .62, w * .17), gapN = sz * .3;
    cvs.forEach(function (el, k) {
      var o = k - cur, a = Math.abs(o);
      var x = o === 0 ? 0 : (o > 0 ? 1 : -1) * (gap1 + (a - 1) * gapN);
      el.style.transform = 'translateX(' + x + 'px) translateZ(' + (o === 0 ? 60 : 0) + 'px) rotateY(' + (o === 0 ? 0 : (o > 0 ? -58 : 58)) + 'deg)';
      el.style.zIndex = 50 - a; el.classList.toggle('on', o === 0); el.style.opacity = a > 4 ? 0 : 1;
      el.style.visibility = a > 5 ? 'hidden' : 'visible';
    });
    rows.forEach(function (r, k) { r.classList.toggle('on', k === cur); });
    capB.textContent = songs[cur].title; capS.textContent = songs[cur].artist || '';
    if (rows[cur]) { var r = rows[cur], L = ls; if (r.offsetTop < L.scrollTop || r.offsetTop + r.offsetHeight > L.scrollTop + L.clientHeight) L.scrollTop = r.offsetTop - L.clientHeight / 2 + r.offsetHeight / 2; }
    fillCover(cur);
  }
  /* 커버가 없는 곡은 애플뮤직에서 찾아 채워요 */
  var filling = {};
  function fillCover(i) {
    [i, i + 1, i - 1, i + 2].forEach(function (k) {
      var s = songs[k]; if (!s || s.pv !== undefined || filling[k] || !window.bboMusic || !bboMusic.previewFind) return;
      filling[k] = 1;
      bboMusic.previewFind(s.artist, s.title).then(function (v) {
        s.pv = (v && v.preview) || '';
        if (!v || !v.cover || s.cover) return; s.cover = v.cover; setImg(cvs[k], v.cover); setImg(rows[k].querySelector('.ipTh'), v.cover);
      }).catch(function () {}).then(function () { filling[k] = 0; });
    });
  }

  function fmt(t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
  function paint() {
    var on = spI >= 0 ? !spSt.paused : (!audio.paused && playingI >= 0);
    q('.ipPl').textContent = on ? '▶' : '■';
    q('.ipB.pl').textContent = on ? '❚❚' : '▶';
  }
  /* 아이폰은 '누른 그 순간'에 play()를 불러야 소리를 허락해요.
     그래서 누르자마자 무음을 한 번 틀어 두고, 주소를 찾은 뒤 같은 플레이어로 바꿔 틀어요 */
  var SILENT = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
  function start(src, i) {
    audio.src = src; playingI = i;
    var p = audio.play();
    if (p && p.catch) p.catch(function (e) {
      q('.ipTm').textContent = '0:30';
      if (e && e.name === 'NotAllowedError') toast('▶를 한 번 더 눌러 주세요');
      else toast('재생이 안 됐어요. ↗를 눌러 들어 보세요');
      paint();
    });
  }
  function play(i) {
    if (busy) return; var s = songs[i]; if (!s) return;
    setI(i);
    if (spId(s)) { spPlay(i); paint(); return; }
    spStop(); spBox.classList.remove('on');
    if (s.pv) { start(s.pv, i); paint(); return; }
    if (s.pv === '') { q('.ipTm').textContent = '없음'; toast('이 곡은 미리듣기가 없어요. ↗를 눌러 들어 보세요'); return; }
    busy = true; q('.ipTm').textContent = '…';
    playingI = -1; try { audio.src = SILENT; var u = audio.play(); if (u && u.catch) u.catch(function () {}); } catch (e) {}
    var find = window.bboMusic && bboMusic.previewFind ? bboMusic.previewFind(s.artist, s.title) : Promise.resolve(null);
    find.then(function (v) {
      s.pv = (v && v.preview) || '';
      if (!s.pv) { audio.pause(); q('.ipTm').textContent = '없음'; toast('이 곡은 미리듣기가 없어요. ↗를 눌러 들어 보세요'); return; }
      if (!s.cover && v.cover) { s.cover = v.cover; setImg(cvs[i], v.cover); setImg(rows[i].querySelector('.ipTh'), v.cover); }
      if (cur === i) start(s.pv, i);
    }, function () { q('.ipTm').textContent = '0:30'; toast('미리듣기를 못 찾았어요. 잠깐 뒤에 다시 눌러 봐요'); })
      .then(function () { busy = false; paint(); });
  }
  /* ---------- 스포티파이: 링크로 받은 곡은 스포티파이 플레이어로 바로 틀어요 ---------- */
  function spId(s) { var m = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?track\/([A-Za-z0-9]{10,})/.exec(s.url || ''); return m ? m[1] : ''; }
  var spBox = q('.ipSp'), spCtl = null, spWait = [], spLoading = false, spSt = { paused: true, pos: 0, dur: 0 }, spI = -1, spEnded = false, spMode = '';
  function spReady(cb) {
    if (spCtl) return cb(spCtl);
    spWait.push(cb); if (spLoading) return; spLoading = true;
    var fail = setTimeout(spPlain, 6000);
    window.onSpotifyIframeApiReady = function (API) {
      var uri = 'spotify:track:' + spId(songs[spI] || songs[cur] || {});
      if (spMode === 'plain') return;
      API.createController(q('.ipSpIn'), { uri: uri, width: '100%', height: 80, theme: 'dark' }, function (c) {
        clearTimeout(fail); if (spMode === 'plain') return; spMode = 'api'; spCtl = c;
        c.addListener('playback_update', function (e) {
          var d = e.data || {}; spSt = { paused: !!d.isPaused, pos: d.position || 0, dur: d.duration || 0 };
          if (spI >= 0 && spSt.dur) {
            q('.ipBar i').style.width = Math.min(100, spSt.pos / spSt.dur * 100) + '%';
            q('.ipTm').textContent = '-' + fmt((spSt.dur - spSt.pos) / 1000);
            if (!spSt.paused && spSt.pos > 0) spEnded = false;
            if (!spEnded && spSt.paused && spSt.pos >= spSt.dur - 600 && spSt.pos > 0) { spEnded = true; if (spI + 1 < songs.length) play(spI + 1); }
          }
          paint();
        });
        var w = spWait; spWait = []; w.forEach(function (f) { f(c); });
      });
    };
    var sc = document.createElement('script'); sc.src = 'https://open.spotify.com/embed/iframe-api/v1'; sc.async = true;
    sc.onerror = spPlain; document.head.appendChild(sc);
  }
  // 플레이어 API가 안 불러와지면 그냥 스포티파이 창만 띄워요 (그 안의 ▶로 재생)
  function spPlain() {
    if (spCtl) return; spMode = 'plain'; spWait = [];
    var id = spId(songs[spI] || songs[cur] || {}); if (!id) return;
    q('.ipSpIn').innerHTML = '<iframe allow="autoplay; encrypted-media; clipboard-write" src="https://open.spotify.com/embed/track/' + id + '?theme=0"></iframe>';
  }
  function spPlay(i) {
    var s = songs[i]; spI = i; spEnded = false; playingI = -1;
    try { audio.pause(); } catch (e) {}
    spBox.classList.add('on'); q('.ipTm').textContent = '…';
    if (spMode === 'plain') { spPlain(); q('.ipTm').textContent = ''; return; }
    spReady(function (c) { c.loadUri('spotify:track:' + spId(s)); setTimeout(function () { try { c.play(); } catch (e) {} }, 300); });
  }
  function spStop() { spI = -1; if (spCtl) try { spCtl.pause(); } catch (e) {} }

  function toast(t) { var el = document.getElementById('toast'); if (el && el.classList) { el.textContent = t; el.classList.add('on'); setTimeout(function () { el.classList.remove('on'); }, 2500); } }
  function toggle() { if (spI === cur && spCtl) { spCtl.togglePlay(); return; } if (spI === cur && !spCtl) return; if (playingI === cur && !audio.paused) { audio.pause(); paint(); } else if (playingI === cur && audio.src && audio.src.indexOf('data:') !== 0 && audio.paused) { audio.play().then(paint, paint); } else play(cur); }
  audio.addEventListener('timeupdate', function () { if (audio.src.indexOf('data:') === 0) return; var d = audio.duration || 30; q('.ipBar i').style.width = (audio.currentTime / d * 100) + '%'; q('.ipTm').textContent = '-' + fmt(d - audio.currentTime); });
  audio.addEventListener('ended', function () { if (playingI < 0 || audio.src.indexOf('data:') === 0) return; q('.ipBar i').style.width = '0'; if (playingI + 1 < songs.length) play(playingI + 1); else { playingI = -1; paint(); } });
  audio.addEventListener('pause', paint); audio.addEventListener('play', paint);

  q('.ipB.pl').onclick = toggle;
  q('.ipB.pv').onclick = function () { if (audio.currentTime > 3 && playingI === cur) { audio.currentTime = 0; return; } var on = !audio.paused || (spI >= 0 && !spSt.paused); setI(cur - 1); if (on) play(cur); };
  q('.ipB.nx').onclick = function () { var on = !audio.paused || (spI >= 0 && !spSt.paused); setI(cur + 1); if (on) play(cur); };
  function close() { ov.classList.remove('on'); audio.pause(); spStop(); }
  q('.ipX').onclick = close;
  ov.addEventListener('click', function (e) { if (e.target === ov) close(); });

  var sx = null, moved = false;
  cf.addEventListener('pointerdown', function (e) { sx = e.clientX; moved = false; });
  cf.addEventListener('pointermove', function (e) { if (sx === null) return; var dx = e.clientX - sx; if (Math.abs(dx) > 36) { setI(cur + (dx < 0 ? 1 : -1)); sx = e.clientX; moved = true; } });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { cf.addEventListener(t, function () { sx = null; }); });

  async function open() {
    ov.classList.add('on');
    ls.innerHTML = '<p class="ipEm">노래 모으는 중…</p>';
    [].forEach.call(cf.querySelectorAll('.ipCv'), function (x) { x.remove(); });
    capB.textContent = ''; capS.textContent = '';
    songs = window.__bboSongs ? await window.__bboSongs() : [];
    cvs = []; rows = []; filling = {}; ls.innerHTML = '';
    q('.ipCnt').textContent = songs.length + ' songs';
    if (!songs.length) { ls.innerHTML = '<p class="ipEm">아직 주고받은 노래가 없어요.<br>채팅에서 노래 링크를 보내거나<br>오빠한테 노래 추천해 달라고 해 봐요 ♪</p>'; return; }
    songs.forEach(function (s, i) {
      var cv = cover(s.cover, 'ipCv');
      cv.addEventListener('click', function () { if (moved) return; if (i === cur) toggle(); else setI(i); });
      cf.appendChild(cv); cvs.push(cv);
      var r = document.createElement('div'); r.className = 'ipRow';
      r.innerHTML = '<span class="ipN">' + (i + 1) + '</span>';
      r.appendChild(cover(s.cover, 'ipTh'));
      r.insertAdjacentHTML('beforeend', '<span class="ipT"><b>' + esc(s.title) + '</b><small>' + esc(sub(s)) + '</small></span><a class="ipGo" target="_blank" rel="noopener" href="' + esc(link(s)) + '">↗</a>');
      r.addEventListener('click', function (e) { if (e.target.closest('.ipGo')) return; if (i === cur) toggle(); else play(i); });
      ls.appendChild(r); rows.push(r);
    });
    cur = 0; requestAnimationFrame(function () { setI(0); });
    paint();
  }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#podOpen')) open(); });
  window.bboIpod = { open: open };
})();
