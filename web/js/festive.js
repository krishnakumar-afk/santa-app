// Christmas touches for the employee page: falling snow and ice and Santa's sleigh flying across (the music is in music.js).
// Everything is drawn in code (no image or sound files). Nothing here can block a click: the layers ignore the pointer.
// Browsers do not let a page play sound by itself, so the music starts on the person's first tap or key, and the
// round button turns it off or on (the choice is remembered on that device).

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------ snow and ice */
function snow() {
  const cv = document.createElement('canvas');
  cv.className = 'xmas-snow';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  const cx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const flakes = [];
  const N = reduced ? 25 : 70;
  const make = (top) => ({
    x: Math.random() * W, y: top ? -10 - Math.random() * H * 0.3 : Math.random() * H,
    r: 1.2 + Math.random() * 3.2, s: 0.35 + Math.random() * 1.1, w: Math.random() * Math.PI * 2,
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
function sleigh() {
  const el = document.createElement('div');
  el.className = 'xmas-sleigh';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = SLEIGH;
  document.body.appendChild(el);
  if (reduced) return; // stays out of view; no flying for people who asked for less motion
  const fly = () => {
    el.style.setProperty('--y', Math.round(70 + Math.random() * Math.min(160, innerHeight * 0.25)) + 'px');
    el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  };
  setTimeout(fly, 1800);
  setInterval(fly, 24000);
}

import './music.js';
snow();
sleigh();
