// Christmas music for every page: three public-domain carols played one after another by Web Audio (no sound files).
// Browsers do not let a page play sound by itself, so it starts on the person's first tap or key, and the round
// button turns it off or on. The choice is remembered on that device and shared by all pages of the site.
// While it plays, the button shows dancing bars and a small label says which carol is on.
const pref = (v) => { try { if (v === undefined) return localStorage.getItem('santa.music'); localStorage.setItem('santa.music', v); } catch { return null; } };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------ the carols: [note, beats]; '-' is a rest */
const SONGS = [
  {
    name: 'Jingle Bells', beat: 0.3, bar: 4, pickup: 0,
    notes: [
      ['E5',1],['E5',1],['E5',2],['E5',1],['E5',1],['E5',2],['E5',1],['G5',1],['C5',1.5],['D5',.5],['E5',4],
      ['F5',1],['F5',1],['F5',1.5],['F5',.5],['F5',1],['E5',1],['E5',1],['E5',.5],['E5',.5],['E5',1],['D5',1],['D5',1],['E5',1],['D5',2],['G5',2],
      ['E5',1],['E5',1],['E5',2],['E5',1],['E5',1],['E5',2],['E5',1],['G5',1],['C5',1.5],['D5',.5],['E5',4],
      ['F5',1],['F5',1],['F5',1.5],['F5',.5],['F5',1],['E5',1],['E5',1],['E5',.5],['E5',.5],['G5',1],['G5',1],['F5',1],['D5',1],['C5',4]
    ],
    bass: ['C3','G3','C3','G3','F3','C3','G3','G3','C3','G3','C3','G3','F3','C3','G3','C3']
  },
  {
    name: 'We Wish You a Merry Christmas', beat: 0.32, bar: 3, pickup: 1,
    notes: [
      ['D5',1],
      ['G5',1],['G5',.5],['A5',.5],['G5',.5],['F#5',.5],['E5',1],['E5',1],['E5',1],
      ['A5',1],['A5',.5],['B5',.5],['A5',.5],['G5',.5],['F#5',1],['D5',1],['D5',1],
      ['B5',1],['B5',.5],['C6',.5],['B5',.5],['A5',.5],['G5',1],['E5',1],['D5',.5],['D5',.5],
      ['E5',1],['A5',1],['F#5',1],['G5',3]
    ],
    bass: ['G3','C3','D3','B2','E3','C3','D3','G3']
  },
  {
    name: 'Deck the Halls', beat: 0.27, bar: 4, pickup: 0,
    notes: [
      ['G5',1.5],['F5',.5],['E5',1],['D5',1],['C5',1],['D5',1],['E5',1],['C5',1],
      ['D5',.5],['E5',.5],['F5',.5],['D5',.5],['E5',1.5],['D5',.5],['C5',1],['B4',1],['C5',2],
      ['G5',1.5],['F5',.5],['E5',1],['D5',1],['C5',1],['D5',1],['E5',1],['C5',1],
      ['D5',.5],['E5',.5],['F5',.5],['D5',.5],['E5',1.5],['D5',.5],['C5',1],['B4',1],['C5',2]
    ],
    bass: ['C3','C3','G3','C3','C3','C3','G3','C3']
  }
];
const FREQ = (n) => {
  const m = n.match(/([A-G])(#?)(\d)/);
  const s = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] ? 1 : 0);
  return 440 * Math.pow(2, (s + (m[3] - 4) * 12) / 12);
};

const NOTE_ON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
const NOTE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/><path d="M2 2l20 20"/></svg>';
const BARS = '<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';

function music() {
  let ac = null, master = null, on = false, timer = null, labelTimer = null, startAt = 0, song = 0;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'xmas-music';
  const label = document.createElement('div');
  label.className = 'xmas-now';
  label.setAttribute('role', 'status');
  const paint = () => {
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Turn the music off' : 'Play Christmas music');
    btn.title = on ? 'Music off' : 'Music on';
    btn.innerHTML = on ? (reduced ? NOTE_ON : BARS) : NOTE_OFF;
  };
  const showName = (name, at) => {
    // show the carol's name when it actually starts playing
    clearTimeout(labelTimer);
    labelTimer = setTimeout(() => {
      if (!on) return;
      label.textContent = '♪ ' + name;
      label.classList.add('show');
      labelTimer = setTimeout(() => label.classList.remove('show'), 4000);
    }, Math.max(0, (at - ac.currentTime) * 1000));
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
  function schedule(s, t0) {
    let t = t0;
    for (const [n, b] of s.notes) {
      if (n !== '-') {
        const f = FREQ(n);
        bell(t, f, Math.max(0.35, b * s.beat * 1.6), 0.16, 'triangle');
        bell(t, f * 2, 0.25, 0.035, 'sine'); // a little sparkle on top
      }
      t += b * s.beat;
    }
    // soft bass, one note per bar, after any pick-up beat
    let tb = t0 + s.pickup * s.beat;
    for (const n of s.bass) { bell(tb, FREQ(n), s.beat * (s.bar - 0.4), 0.07, 'sine'); tb += s.beat * s.bar; }
    return t;
  }
  function loop() {
    if (!on) return;
    const s = SONGS[song];
    showName(s.name, startAt);
    const end = schedule(s, startAt);
    song = (song + 1) % SONGS.length;
    startAt = end + 1.6; // a short pause between carols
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
    clearTimeout(timer); clearTimeout(labelTimer); label.classList.remove('show');
    if (ac && master) { master.gain.setValueAtTime(master.gain.value, ac.currentTime); master.gain.linearRampToValueAtTime(0, ac.currentTime + 0.25); setTimeout(() => { if (!on) ac.suspend(); }, 300); master = null; }
  }
  btn.addEventListener('click', (e) => { e.stopPropagation(); if (on) { stop(); pref('off'); } else { pref('on'); play(); } });
  paint();
  document.body.appendChild(label);
  document.body.appendChild(btn);
  // first tap or key anywhere starts the music, unless the person turned it off before
  const first = (e) => { removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); if (e.target.closest && e.target.closest('.xmas-music')) return; if (pref() !== 'off') play(); };
  addEventListener('pointerdown', first, true);
  addEventListener('keydown', first, true);
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else if (on) ac.resume(); });
}

music();
