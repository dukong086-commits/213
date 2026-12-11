/* 누를 때 클릭 소리 + 물결 (티스토리 스킨과 같은 느낌). 설정 → 앱 디자인에서 끄고 켜요. */
(function () {
  var CLICK = 'https://sikmulwon.naru.pub/music/click.mp3';
  var reduceMo = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function opt(k) { try { return localStorage.getItem(k) !== '0'; } catch (e) { return true; } }
  var layer = document.createElement('div'); layer.id = 'tapFx';
  (document.body || document.documentElement).appendChild(layer);

  var actx = null, buf = null, loading = false;
  function ctx() {
    if (actx) return actx;
    try {
      /* 다른 음악을 멈추지 않고, 무음 모드면 소리 안 나게 */
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';
      actx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { actx = null; }
    return actx;
  }
  function load() {
    if (loading || !ctx()) return; loading = true;
    fetch(CLICK).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .then(function (ab) { return new Promise(function (ok, no) { actx.decodeAudioData(ab, ok, no); }); })
      .then(function (b) { buf = b; }).catch(function () { buf = synth(); });
  }
  /* 파일을 못 받으면 짧은 '딸깍' 소리를 직접 만들어요 */
  function synth() {
    var sr = actx.sampleRate, n = Math.floor(sr * 0.03), b = actx.createBuffer(1, n, sr), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) { var t = i / sr; d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 320) * 0.6 + Math.sin(2 * Math.PI * 2200 * t) * Math.exp(-t * 500) * 0.4; }
    return b;
  }
  function play() {
    if (!ctx()) return; load();
    if (actx.state === 'suspended') actx.resume();
    if (!buf) return;
    var s = actx.createBufferSource(), g = actx.createGain();
    g.gain.value = 0.5; s.buffer = buf; s.connect(g); g.connect(actx.destination); s.start(0);
  }
  function ripple(x, y) {
    [0, 1].forEach(function (k) {
      var r = document.createElement('i');
      r.className = 'tapR' + (k ? ' t2' : '');
      r.style.left = x + 'px'; r.style.top = y + 'px';
      layer.appendChild(r);
      setTimeout(function () { r.remove(); }, 1000);
    });
  }
  document.addEventListener('pointerdown', function (e) {
    if (e.button && e.button !== 0) return;
    if (opt('bbo.tapSound')) play();
    if (!reduceMo && opt('bbo.tapFx')) ripple(e.clientX, e.clientY);
  }, true);

  /* 설정 버튼 */
  function mark() {
    [].forEach.call(document.querySelectorAll('[data-tapopt]'), function (b) {
      var on = opt(b.dataset.tapopt);
      b.classList.toggle('pri', on);
      b.textContent = (b.dataset.tapopt === 'bbo.tapSound' ? '클릭 소리 ' : '물결 ') + (on ? '켜짐' : '꺼짐');
    });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-tapopt]'); if (!b) return;
    try { localStorage.setItem(b.dataset.tapopt, opt(b.dataset.tapopt) ? '0' : '1'); } catch (er) {}
    mark();
  });
  new MutationObserver(function () { if (document.querySelector('[data-tapopt]:not([data-tm])')) { [].forEach.call(document.querySelectorAll('[data-tapopt]'), function (b) { b.dataset.tm = 1; }); mark(); } })
    .observe(document.documentElement, { childList: true, subtree: true });
})();
