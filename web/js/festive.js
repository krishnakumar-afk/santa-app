// Christmas touches for every page: heavy falling snow and ice, Santa's sleigh flying across, Christmas trees, glowing lights,
// balloons, firecrackers with sound and music (music.js).
// Everything is drawn in code (no image or sound files). Nothing here can block a click: the layers ignore the pointer.
// Browsers do not let a page play sound by itself, so the music starts on the person's first tap or key, and the
// round button turns it off or on (the choice is remembered on that device).

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PAGE = location.pathname.startsWith('/hr') ? 'hr' : /^\/s(\/|\.html)/.test(location.pathname) ? 'emp' : 'home';

/* ------------------------------------------------------------ snow and ice */
function snow() {
  const cv = document.createElement('canvas');
  cv.className = 'xmas-snow';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const cx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const flakes = [];
  // heavy snow: more flakes on bigger screens, far fewer for people who asked for less motion
  const N = reduced ? 40 : Math.round(Math.min(260, Math.max(120, innerWidth * innerHeight / 5500)));
  const make = (top) => ({
    x: Math.random() * W, y: top ? -10 - Math.random() * H * 0.3 : Math.random() * H,
    r: 1.3 + Math.random() * 3.6, s: 0.55 + Math.random() * 1.6, w: Math.random() * Math.PI * 2,
    ice: Math.random() < 0.3, rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.02
  });
  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  size();
  addEventListener('resize', size);
  for (let i = 0; i < N; i++) flakes.push(make(false));

  function crystal(f) {
    // a small six-armed ice crystal
    cx.save();
    cx.translate(f.x, f.y); cx.rotate(f.rot);
    cx.strokeStyle = 'rgba(120,180,225,.85)'; cx.lineWidth = 1.1; cx.lineCap = 'round';
    const L = f.r * 2.2;
    for (let k = 0; k < 6; k++) {
      cx.rotate(Math.PI / 3);
      cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(0, L);
      cx.moveTo(0, L * 0.55); cx.lineTo(L * 0.28, L * 0.8);
      cx.moveTo(0, L * 0.55); cx.lineTo(-L * 0.28, L * 0.8);
      cx.stroke();
    }
    cx.restore();
  }
  function flake(f) {
    cx.beginPath();
    cx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    cx.fillStyle = 'rgba(255,255,255,.95)'; cx.fill();
    cx.strokeStyle = 'rgba(140,190,228,.6)'; cx.lineWidth = 0.8; cx.stroke();
  }
  let last = performance.now();
  function tick(now) {
    const dt = Math.min(3, (now - last) / 16.7); last = now;
    cx.clearRect(0, 0, W, H);
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.w += 0.012 * dt;
      f.y += f.s * dt * (reduced ? 0.4 : 1);
      f.x += Math.sin(f.w) * 0.35 * dt;
      f.rot += f.vr * dt;
      if (f.y > H + 12 || f.x < -20 || f.x > W + 20) flakes[i] = make(true);
      f.ice ? crystal(f) : flake(f);
    }
    if (!document.hidden) requestAnimationFrame(tick); else setTimeout(() => requestAnimationFrame(tick), 500);
  }
  requestAnimationFrame(tick);
}

/* ------------------------------------------------------------ Santa's sleigh */
const DEER = (x) => `<g transform="translate(${x} 0)">
  <path d="M8 34c6-6 22-7 30-3l6-6 4 2-4 8c2 4 1 8-2 10l2 13h-4l-2-11-12 1-4 10h-4l2-11c-6-1-11-6-12-13z" fill="#8a5a36"/>
  <path d="M44 25l3-9 3 1-1 4 4-5 2 2-5 6z" fill="#6b4226"/>
  <circle cx="47.5" cy="29" r="1.2" fill="#1d2731"/>
  <path d="M9 42l-5 2" stroke="#8a5a36" stroke-width="3" stroke-linecap="round"/>
</g>`;
const SLEIGH = `<svg viewBox="0 0 330 80" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M60 46C110 44 150 46 190 52" stroke="#c9a227" stroke-width="1.5" fill="none" stroke-dasharray="3 3"/>
  ${DEER(0)}${DEER(62)}
  <circle cx="111" cy="29" r="3" fill="#e2384f"/>
  <g transform="translate(180 0)">
    <path d="M14 24h88c4 0 6 3 5 7l-6 24c-1 4-4 6-8 6H22c-5 0-8-3-9-7z" fill="#d23a5a"/>
    <path d="M14 24h88v6H14z" fill="#f4b740"/>
    <path d="M4 68c8 6 92 6 116-2 4-1 6-5 3-8" stroke="#b7791f" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M30 61l-2 7M90 61l2 7" stroke="#b7791f" stroke-width="3"/>
    <rect x="66" y="6" width="22" height="20" rx="2" fill="#1f7a4d"/><path d="M77 6v20M66 15h22" stroke="#f4b740" stroke-width="3"/>
    <rect x="86" y="12" width="14" height="14" rx="2" fill="#3b82c4"/><path d="M93 12v14" stroke="#fff" stroke-width="2"/>
    <path d="M34 22c0-12 8-18 18-18s16 7 16 18z" fill="#d23a5a"/>
    <circle cx="50" cy="12" r="7" fill="#f6d2b8"/>
    <path d="M42 13c1 9 15 9 16 0-3 3-13 3-16 0z" fill="#fff"/>
    <path d="M42 8c2-9 14-10 18-2l6-4 3 3c-3 2-6 4-9 4z" fill="#d23a5a"/>
    <circle cx="70" cy="4" r="3" fill="#fff"/>
    <path d="M42 8h17" stroke="#fff" stroke-width="3" stroke-linecap="round"/>
    <circle cx="53" cy="11" r="1" fill="#1d2731"/>
    <path d="M30 18c-4-4-6-8-4-12" stroke="#d23a5a" stroke-width="4" stroke-linecap="round" fill="none"/>
    <circle cx="26" cy="5" r="3" fill="#f6d2b8"/>
  </g>
</svg>`;
const GIFT_COLORS = [['#d23a5a', '#f4b740'], ['#1f7a4d', '#f4b740'], ['#3b82c4', '#fff'], ['#7c3aed', '#f4b740'], ['#f4b740', '#d23a5a']];
function gift(x, y) {
  const [box, ribbon] = GIFT_COLORS[Math.floor(Math.random() * GIFT_COLORS.length)];
  const g = document.createElement('div');
  g.className = 'xmas-gift';
  g.setAttribute('aria-hidden', 'true');
  const size = 16 + Math.round(Math.random() * 10);
  g.style.cssText = `left:${Math.round(x)}px;top:${Math.round(y)}px;width:${size}px;--fall:${Math.round(innerHeight - y + 40)}px;--spin:${Math.round((Math.random() - 0.5) * 540)}deg;--drift:${Math.round((Math.random() - 0.5) * 80)}px;animation-duration:${(2.6 + Math.random() * 1.6).toFixed(2)}s`;
  g.innerHTML = `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="9" width="20" height="13" rx="2" fill="${box}"/><rect x="1" y="6" width="22" height="5" rx="1.5" fill="${box}"/><path d="M12 6v16M1 8.5h22" stroke="${ribbon}" stroke-width="2.6"/><path d="M12 6c-2-4-7-4-6-1 1 2 4 1 6 1zm0 0c2-4 7-4 6-1-1 2-4 1-6 1z" fill="${ribbon}"/></svg>`;
  g.addEventListener('animationend', () => g.remove());
  document.body.appendChild(g);
}
function sleigh() {
  if (reduced) return; // no flying for people who asked for less motion
  const fleet = [];
  for (let i = 0; i < 3; i++) {
    const el = document.createElement('div');
    el.className = 'xmas-sleigh';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = SLEIGH;
    el.addEventListener('animationend', () => { el.classList.remove('go', 'rev'); el.busy = false; });
    document.body.appendChild(el);
    fleet.push(el);
  }
  const fly = () => {
    const el = fleet.find(f => !f.busy);
    if (!el || document.hidden) return;
    el.busy = true;
    const phone = innerWidth < 600, w = Math.round((phone ? 110 : 150) + Math.random() * (phone ? 50 : 90));
    const y = Math.round(40 + Math.random() * Math.max(60, innerHeight * 0.4));
    const secs = (phone ? 7 : 9) + Math.random() * 5;
    el.style.cssText = `--y:${y}px;width:${w}px;animation-duration:${secs.toFixed(1)}s`;
    el.classList.toggle('rev', Math.random() < 0.45);
    void el.offsetWidth;
    el.classList.add('go');
    // Santa drops presents along the way
    const drops = setInterval(() => {
      if (!el.busy) return clearInterval(drops);
      const r = el.getBoundingClientRect();
      if (r.right < 0 || r.left > innerWidth) return;
      const santaX = el.classList.contains('rev') ? r.left + r.width * 0.28 : r.right - r.width * 0.28;
      if (Math.random() < 0.75) gift(santaX, r.top + r.height * 0.55);
    }, 650 + Math.random() * 400);
  };
  setTimeout(fly, 1200);
  setTimeout(fly, 4500);
  setInterval(fly, 6500);
}

/* ------------------------------------------------------------ Christmas trees */
const TREE = `<svg viewBox="0 0 120 160" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect x="52" y="128" width="16" height="22" rx="2" fill="#7a4a2a"/>
  <path d="M60 14 20 70h18L12 104h22L4 136h112L86 104h22L82 70h18z" fill="#1f7a4d"/>
  <path d="M60 14 40 42h40z M60 14 20 70h18l22-28z" fill="#2a9461" opacity=".55"/>
  <path d="M30 66c18 8 42 8 60-4M22 100c26 10 54 10 78-6M14 132c32 10 64 10 92-6" stroke="#f4b740" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  <g class="lt">
    <circle cx="44" cy="60" r="3.6" fill="#d23a5a"/><circle cx="74" cy="58" r="3.6" fill="#3b82c4"/>
    <circle cx="34" cy="94" r="3.8" fill="#f4b740"/><circle cx="62" cy="98" r="3.8" fill="#d23a5a"/><circle cx="88" cy="90" r="3.8" fill="#fff"/>
    <circle cx="24" cy="126" r="4" fill="#3b82c4"/><circle cx="52" cy="132" r="4" fill="#f4b740"/><circle cx="80" cy="130" r="4" fill="#d23a5a"/><circle cx="100" cy="122" r="4" fill="#fff"/>
  </g>
  <path d="M60 2l3.5 7.5 8 .9-6 5.4 1.7 8-7.2-4.2-7.2 4.2 1.7-8-6-5.4 8-.9z" fill="#f4b740" class="star"/>
  <rect x="28" y="140" width="18" height="14" rx="2" fill="#d23a5a"/><path d="M37 140v14M28 147h18" stroke="#f4b740" stroke-width="2.5"/>
  <rect x="74" y="142" width="16" height="12" rx="2" fill="#3b82c4"/><path d="M82 142v12" stroke="#fff" stroke-width="2.5"/>
</svg>`;
const SNOWMAN = `<svg viewBox="0 0 90 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <ellipse cx="45" cy="114" rx="40" ry="6" fill="#fff" opacity=".9"/>
  <circle cx="45" cy="88" r="27" fill="#fff" stroke="#cfe3f3" stroke-width="2"/>
  <circle cx="45" cy="48" r="19" fill="#fff" stroke="#cfe3f3" stroke-width="2"/>
  <circle cx="45" cy="80" r="2.4" fill="#1d2731"/><circle cx="45" cy="92" r="2.4" fill="#1d2731"/><circle cx="45" cy="104" r="2.4" fill="#1d2731"/>
  <circle cx="39" cy="44" r="2" fill="#1d2731"/><circle cx="51" cy="44" r="2" fill="#1d2731"/>
  <path d="M45 49l12 3-12 2z" fill="#f08a24"/>
  <path d="M38 55c4 3 10 3 14 0" stroke="#1d2731" stroke-width="1.6" fill="none" stroke-linecap="round"/>
  <path d="M26 64c8 5 30 5 38 0v7c-8 4-30 4-38 0z" fill="#d23a5a"/><path d="M58 66l4 18h-7l-2-16z" fill="#d23a5a"/>
  <path d="M28 30h34v4H28z" fill="#1d2731"/><rect x="33" y="10" width="24" height="21" rx="2" fill="#1d2731"/><rect x="33" y="24" width="24" height="4" fill="#d23a5a"/>
  <path d="M20 80 4 66M70 80l16-14" stroke="#7a4a2a" stroke-width="3" stroke-linecap="round"/>
</svg>`;

/** Where the trees go, for this page and screen width: [side, distance from that side, width, distance from the bottom]. */
/** A row of trees from `from` to `to` px off one side, sizes taken in turn, each tree overlapping the last a little. */
function row(side, from, to, sizes, bottom = 0) {
  const out = [];
  for (let x = from, i = 0; ; i++) {
    const w = sizes[i % sizes.length];
    if (x + w > to) break;
    out.push([side, x, w, bottom]);
    x += Math.round(w * 0.72);
  }
  return out;
}
/** Where the trees go, for this page and screen width: [side, distance from that side, width, distance from the bottom]. */
function treeSpots(W) {
  if (PAGE === 'home') {
    // a forest along the bottom on both sides, leaving the middle for the snowman
    const mid = W / 2 - (W >= 700 ? 60 : 34);
    return W >= 700
      ? [...row('l', 6, mid, [140, 84, 112, 64, 124, 76]), ...row('r', 66, mid, [140, 84, 112, 64, 124, 76])]
      : [...row('l', 4, mid, [70, 46, 58]), ...row('r', 62, mid, [70, 46, 58])];
  }
  if (PAGE === 'emp') {
    if (W < 520) return [['l', 4, 52, 58], ['l', 44, 36, 58], ['l', 72, 44, 58]]; // above the tabs, clear of the music button
    const gutter = (W - 480) / 2;
    if (gutter < 90) return gutter >= 34 ? [['l', 4, gutter - 8, 0], ['r', 4, gutter - 8, 0]] : [['l', 4, 52, 58], ['l', 44, 36, 58], ['l', 72, 44, 58]];
    const base = Math.min(150, Math.round(gutter * 0.6)), sizes = [Math.round(base * 0.62), Math.round(base * 0.85), base];
    return [...row('l', 6, gutter - 10, sizes), ...row('r', 6, gutter - 10, sizes)];
  }
  // HR dashboard: in the side menu's empty space on a computer; beside the music button on a phone
  if (W > 860) {
    const out = [['r', 70, 96, 0], ['r', 150, 64, 0], ['r', 196, 80, 0]];
    const me = document.querySelector('.shell .side .me'), items = document.querySelectorAll('.shell .side .nv');
    if (me && items.length) {
      const top = items[items.length - 1].getBoundingClientRect().bottom + 12, bottomEdge = me.getBoundingClientRect().top - 14;
      const room = bottomEdge - top, big = Math.min(92, Math.floor(room * 0.75)); // a tree is 4/3 as tall as it is wide
      if (big >= 44) {
        const lift = Math.max(0, Math.round(innerHeight - bottomEdge));
        out.push(...row('l', 10, 214, [big, Math.round(big * 0.7), Math.round(big * 0.55)], lift));
      }
    }
    return out;
  }
  if (W > 700) return [['r', 70, 90, 0], ['r', 150, 60, 0], ['r', 196, 74, 0]];
  return [['r', 64, 52, 64], ['r', 106, 38, 64], ['r', 134, 46, 64]];
}
function trees() {
  let shown = '';
  const draw = () => {
    const spots = treeSpots(innerWidth), key = JSON.stringify(spots);
    if (key === shown) return;
    shown = key;
    document.querySelectorAll('.xmas-tree,.xmas-snowman').forEach(el => el.remove());
    spots.forEach(([side, off, w, bottom], i) => {
      const el = document.createElement('div');
      el.className = 'xmas-tree';
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = `${side === 'l' ? 'left' : 'right'}:${Math.round(off)}px;width:${Math.round(w)}px;bottom:calc(${bottom}px + ${bottom ? 'env(safe-area-inset-bottom)' : '0px'});--d:${(i % 3) * 0.4}s`;
      el.innerHTML = TREE;
      document.body.appendChild(el);
    });
    if (PAGE === 'home') {
      const sm = document.createElement('div');
      sm.className = 'xmas-snowman';
      sm.setAttribute('aria-hidden', 'true');
      sm.innerHTML = SNOWMAN;
      document.body.appendChild(sm);
    }
  };
  draw();
  addEventListener('resize', draw);
  if (PAGE === 'hr') setInterval(draw, 1500); // the dashboard draws its menu after signing in; place the trees once it is there
}

/* ------------------------------------------------------------ a string of coloured lights along the top */
function lights() {
  const el = document.createElement('div');
  el.className = 'xmas-lights';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  // deep, saturated colours with a bright centre and a glow, on a dark wire
  const COLORS = ['#ff1744', '#ffb300', '#00e676', '#2979ff', '#d500f9', '#ff6d00'];
  const draw = () => {
    const W = innerWidth, gap = W < 520 ? 30 : 38, n = Math.ceil(W / gap) + 1;
    let wire = 'M0 3', bulbs = '';
    for (let i = 0; i < n; i++) {
      const x = i * gap, mid = x + gap / 2;
      wire += ` Q${mid} 16 ${x + gap} 3`;
      const c = COLORS[i % COLORS.length];
      bulbs += `<g class="bulb" style="--d:${(i % 5) * 0.28}s;color:${c}"><circle cx="${mid}" cy="21" r="11" fill="url(#lg${i % COLORS.length})"/><rect x="${mid - 3}" y="10" width="6" height="5" rx="1.2" fill="#1a1f24"/><ellipse cx="${mid}" cy="21" rx="5" ry="7.5" fill="${c}"/><ellipse cx="${mid - 1.6}" cy="18.5" rx="1.6" ry="2.6" fill="#fff" opacity=".85"/></g>`;
    }
    const defs = COLORS.map((c, k) => `<radialGradient id="lg${k}"><stop offset="0" stop-color="${c}" stop-opacity=".75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('');
    el.innerHTML = `<svg width="${W}" height="34" viewBox="0 0 ${W} 34" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs><path d="${wire}" stroke="#0b0f13" stroke-width="2.2" fill="none"/>${bulbs}</svg>`;
  };
  draw();
  addEventListener('resize', draw);
}

/* ------------------------------------------------------------ balloons floating up */
const BALLOON_COLORS = ['#ff1744', '#ffb300', '#00c853', '#2979ff', '#d500f9', '#ff6d00', '#00b8d4'];
function balloon() {
  if (document.hidden) return;
  const c = BALLOON_COLORS[Math.floor(Math.random() * BALLOON_COLORS.length)];
  const el = document.createElement('div');
  el.className = 'xmas-balloon';
  el.setAttribute('aria-hidden', 'true');
  const w = Math.round((innerWidth < 600 ? 28 : 38) + Math.random() * 18);
  el.style.cssText = `left:${Math.round(Math.random() * (innerWidth - w))}px;width:${w}px;--rise:${innerHeight + 220}px;--sway:${Math.round((Math.random() - 0.5) * 120)}px;animation-duration:${(11 + Math.random() * 7).toFixed(1)}s`;
  el.innerHTML = `<svg viewBox="0 0 40 92" xmlns="http://www.w3.org/2000/svg"><path d="M20 50c3 8-5 14 0 22s-3 12 0 20" stroke="#5b6670" stroke-width="1" fill="none"/><ellipse cx="20" cy="24" rx="17" ry="21" fill="${c}"/><ellipse cx="13" cy="15" rx="4" ry="7" fill="#fff" opacity=".45" transform="rotate(-20 13 15)"/><path d="M17 44h6l-3 6z" fill="${c}"/></svg>`;
  el.addEventListener('animationend', () => el.remove());
  document.body.appendChild(el);
}
function balloons() {
  if (reduced) return;
  for (let i = 0; i < 4; i++) setTimeout(balloon, 600 + i * 900);
  setInterval(balloon, innerWidth < 600 ? 5200 : 3400);
}

/* ------------------------------------------------------------ firecrackers bursting, with sound */
// The bang is made in code (Web Audio). It plays only after the person's first tap (a browser rule) and only
// while the music button is on, so turning the music off also silences the crackers.
let fxAudio = null, tapped = false;
const soundOn = () => { try { return tapped && localStorage.getItem('santa.music') !== 'off'; } catch { return tapped; } };
const markTap = () => { tapped = true; try { fxAudio = fxAudio || new (window.AudioContext || window.webkitAudioContext)(); if (fxAudio.state === 'suspended') fxAudio.resume(); } catch {} };
addEventListener('pointerdown', markTap, true);
addEventListener('keydown', markTap, true);
function noise(ac, secs) {
  const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * secs), ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function bang(pan) {
  if (!soundOn() || !fxAudio || document.hidden) return;
  const ac = fxAudio, t = ac.currentTime, out = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : null;
  out.gain.value = 0.55;
  if (p) { p.pan.value = pan; out.connect(p).connect(ac.destination); } else out.connect(ac.destination);
  // the boom
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise(ac, 1.2); f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.9);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 1.2);
  // the crackle that follows
  for (let i = 0; i < 14; i++) {
    const at = t + 0.25 + Math.random() * 0.9, c = ac.createBufferSource(), hf = ac.createBiquadFilter(), cg = ac.createGain();
    c.buffer = noise(ac, 0.05); hf.type = 'highpass'; hf.frequency.value = 2500 + Math.random() * 3000;
    cg.gain.setValueAtTime(0.0001, at); cg.gain.exponentialRampToValueAtTime(0.35 + Math.random() * 0.3, at + 0.004); cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.045);
    c.connect(hf).connect(cg).connect(out); c.start(at); c.stop(at + 0.05);
  }
}
function crackers() {
  if (reduced) return;
  const cv = document.createElement('canvas');
  cv.className = 'xmas-fireworks';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const cx = cv.getContext('2d');
  let W = 0, H = 0, running = false;
  const size = () => { const dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener('resize', size);
  const rockets = [], sparks = [];
  const PAL = [['#ff1744', '#ffd180'], ['#ffb300', '#fff59d'], ['#00e676', '#b9f6ca'], ['#2979ff', '#82b1ff'], ['#d500f9', '#ea80fc'], ['#ff6d00', '#ffe0b2']];
  function launch() {
    if (document.hidden) return;
    const x = W * (0.12 + Math.random() * 0.76), top = H * (0.12 + Math.random() * 0.3);
    rockets.push({ x, y: H + 10, ty: top, vx: (Math.random() - 0.5) * 1.2, col: PAL[Math.floor(Math.random() * PAL.length)] });
    if (!running) { running = true; requestAnimationFrame(tick); }
  }
  function burst(r) {
    const n = 70 + Math.floor(Math.random() * 40), ring = Math.random() < 0.35;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.1, sp = ring ? 4.2 : 1 + Math.random() * 4.4;
      sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, decay: 0.011 + Math.random() * 0.012, c: Math.random() < 0.7 ? r.col[0] : r.col[1], tw: Math.random() < 0.4 });
    }
    bang(Math.max(-1, Math.min(1, (r.x / W) * 2 - 1)));
  }
  let last = performance.now();
  function tick(now) {
    const dt = Math.min(3, (now - last) / 16.7); last = now;
    cx.globalCompositeOperation = 'destination-out';
    cx.fillStyle = 'rgba(0,0,0,.28)'; cx.fillRect(0, 0, W, H); // leaves short glowing trails
    cx.globalCompositeOperation = 'lighter';
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]; r.y -= 9 * dt; r.x += r.vx * dt;
      cx.fillStyle = '#ffe9a8'; cx.beginPath(); cx.arc(r.x, r.y, 2.4, 0, 7); cx.fill();
      cx.fillStyle = 'rgba(255,200,90,.5)'; cx.beginPath(); cx.arc(r.x - r.vx, r.y + 8, 1.6, 0, 7); cx.fill();
      if (r.y <= r.ty) { rockets.splice(i, 1); burst(r); }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.vx *= 0.975; p.vy = p.vy * 0.975 + 0.06 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= p.decay * dt;
      if (p.life <= 0) { sparks.splice(i, 1); continue; }
      if (p.tw && Math.random() < 0.3) continue; // twinkle
      cx.globalAlpha = Math.min(1, p.life * 1.4); cx.fillStyle = p.c;
      cx.beginPath(); cx.arc(p.x, p.y, 2.1, 0, 7); cx.fill();
    }
    cx.globalAlpha = 1;
    if (rockets.length || sparks.length) requestAnimationFrame(tick);
    else { running = false; cx.clearRect(0, 0, W, H); }
  }
  const show = () => { const k = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < k; i++) setTimeout(launch, i * 420); };
  setTimeout(show, 2500);
  setInterval(show, 9000 + Math.random() * 4000);
}

import './music.js';
lights();
snow();
trees();
sleigh();
balloons();
crackers();
