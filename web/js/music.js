// Christmas music for every page: a soft Jingle Bells tune (public domain) played by Web Audio, no sound file.
// Browsers do not let a page play sound by itself, so it starts on the person's first tap or key, and the round
// button turns it off or on. The choice is remembered on that device and shared by all pages of the site.
const pref = (v) => { try { if (v === undefined) return localStorage.getItem('santa.music'); localStorage.setItem('santa.music', v); } catch { return null; } };

/* ------------------------------------------------------------ music (Jingle Bells, public domain, played by Web Audio) */
// [note, beats]; '-' is a rest
const TUNE = [
  ['E5',1],['E5',1],['E5',2],['E5',1],['E5',1],['E5',2],['E5',1],['G5',1],['C5',1.5],['D5',.5],['E5',4],
  ['F5',1],['F5',1],['F5',1.5],['F5',.5],['F5',1],['E5',1],['E5',1],['E5',.5],['E5',.5],['E5',1],['D5',1],['D5',1],['E5',1],['D5',2],['G5',2],
  ['E5',1],['E5',1],['E5',2],['E5',1],['E5',1],['E5',2],['E5',1],['G5',1],['C5',1.5],['D5',.5],['E5',4],
  ['F5',1],['F5',1],['F5',1.5],['F5',.5],['F5',1],['E5',1],['E5',1],['E5',.5],['E5',.5],['G5',1],['G5',1],['F5',1],['D5',1],['C5',4],['-',4]
];
const BASS = ['C3', 'G3', 'C3', 'G3', 'F3', 'C3', 'G3', 'G3', 'C3', 'G3', 'C3', 'G3', 'F3', 'C3', 'G3', 'C3', 'C3'];
const FREQ = (n) => { const m = n.match(/([A-G])(\d)/); const s = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]]; return 440 * Math.pow(2, (s + (m[2] - 4) * 12) / 12); };

function music() {
  let ac = null, master = null, on = false, timer = null, startAt = 0;
  const BEAT = 0.3;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'xmas-music';
  const paint = () => {
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Turn the music off' : 'Play Christmas music');
    btn.title = on ? 'Music off' : 'Music on';
    btn.innerHTML = on
      ? '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>'
      : '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path d="M2 2l20 20"/></svg>';
  };
  function bell(t, f, dur, vol, type) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function schedule(t0) {
    let t = t0;
    for (const [n, b] of TUNE) {
      if (n !== '-') {
        const f = FREQ(n);
        bell(t, f, Math.max(0.35, b * BEAT * 1.6), 0.16, 'triangle');
        bell(t, f * 2, 0.25, 0.035, 'sine'); // a little sparkle on top
      }
      t += b * BEAT;
    }
    // soft bass, one note per bar of four beats
    let tb = t0;
    for (const n of BASS) { bell(tb, FREQ(n), BEAT * 3.6, 0.07, 'sine'); tb += BEAT * 4; }
    return t;
  }
  function loop() {
    if (!on) return;
    const end = schedule(startAt);
    startAt = end + BEAT * 2;
    timer = setTimeout(loop, Math.max(200, (startAt - ac.currentTime - 1) * 1000));
  }
  function play() {
    if (on) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (!master) { master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination); }
      ac.resume();
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.setValueAtTime(0.55, ac.currentTime);
    } catch { return; }
    on = true; paint();
    startAt = ac.currentTime + 0.1;
    loop();
  }
  function stop() {
    on = false; paint();
    clearTimeout(timer);
    if (ac && master) { master.gain.setValueAtTime(master.gain.value, ac.currentTime); master.gain.linearRampToValueAtTime(0, ac.currentTime + 0.25); setTimeout(() => { if (!on) ac.suspend(); }, 300); master = null; }
  }
  btn.addEventListener('click', (e) => { e.stopPropagation(); if (on) { stop(); pref('off'); } else { pref('on'); play(); } });
  paint();
  document.body.appendChild(btn);
  // first tap or key anywhere starts the music, unless the person turned it off before
  const first = (e) => { removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); if (e.target.closest && e.target.closest('.xmas-music')) return; if (pref() !== 'off') play(); };
  addEventListener('pointerdown', first, true);
  addEventListener('keydown', first, true);
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else if (on) ac.resume(); });
}

music();
