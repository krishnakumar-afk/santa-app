// Shared helpers: talking to the guard script, password log-in, sending e-mail, small UI bits.
import { SPRITE } from './icons.js';

const CFG = window.SANTA_CONFIG || {};
/** On localhost the app talks to the local dev server, which runs the same guard script on a fake sheet. */
export const DEV = ['localhost', '127.0.0.1'].includes(location.hostname);
const API = DEV ? '/api' : CFG.apiUrl;

document.body.insertAdjacentHTML('afterbegin', SPRITE);
if (!document.getElementById('toast')) document.body.insertAdjacentHTML('beforeend', '<div id="toast" role="status" aria-live="polite"></div>');

/* ---------------------------------------------------------------- small UI */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ic = (id, c) => `<svg class="ic ${c ?? 'sm'}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
export const ini = n => (n || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
export const first = n => String(n || '').split(' ')[0];
const COLORS = ['#d23a5a', '#1f7a4d', '#3b82c4', '#b7791f', '#7c3aed', '#0e7490', '#c2410c', '#be185d', '#4d7c0f', '#475569'];
export const colorOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
export function fmtDate(d) {
  if (!d) return '';
  const x = new Date(String(d).length === 10 ? d + 'T00:00:00' : d);
  return isNaN(x) ? String(d) : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
export function ago(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return fmtDate(iso);
}
let toastT;
export function toast(t, icn) {
  const el = $('#toast');
  el.innerHTML = (icn ? ic(icn) : '') + esc(t);
  el.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('on'), 3200);
}
export function confetti(host = document.body) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const c = document.createElement('div'); c.className = 'conf'; host.appendChild(c);
  const cols = ['#f4b740', '#d23a5a', '#1f7a4d', '#3b82c4', '#fff'];
  for (let k = 0; k < 50; k++) {
    const p = document.createElement('i'); p.style.background = cols[k % 5];
    p.style.setProperty('--dx', (Math.random() * 300 - 150) + 'px'); p.style.setProperty('--dy', (Math.random() * 320 - 220) + 'px');
    p.style.animationDelay = Math.random() * 0.2 + 's'; c.appendChild(p);
  }
  setTimeout(() => c.remove(), 1900);
}
export function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.html = btn.innerHTML; btn.disabled = true; if (label) btn.textContent = label; }
  else { btn.disabled = false; if (btn.dataset.html) btn.innerHTML = btn.dataset.html; }
}

/* ---------------------------------------------------------------- log in (passwords, no Google) */
// HR: e-mail + their own password. Employees: their personal link + their Employee Code.
// The guard script answers with a signed session token, kept in this browser tab only (sessionStorage).
let KIND = 'hr';
const key = () => 'santa.' + KIND;
/** Each page says which session it uses: 'hr' (dashboard) or 'emp' (an employee's link). */
export function useSession(kind) { KIND = kind; }
function payloadOf(tok) {
  try { return JSON.parse(decodeURIComponent(escape(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch { return null; }
}
export function currentUser() {
  const tok = sessionStorage.getItem(key());
  if (!tok) return null;
  const p = payloadOf(tok);
  if (!p || !p.e || p.r !== KIND) return null;
  if (p.x - 60e3 < Date.now()) { signOut(); return null; }
  return { email: String(p.e).toLowerCase(), role: p.r, code: p.c || '', token: tok };
}
export function signOut() { sessionStorage.removeItem(key()); }
const keep = tok => sessionStorage.setItem(key(), tok);

function loginCard(host, { title, text, icon, fields, button, note, devHint }) {
  host.innerHTML = `<form class="signin card" id="loginForm" autocomplete="on" novalidate>
    <div class="si-ic">${ic(icon, 'lg')}</div><h2>${esc(title)}</h2>${text ? `<p class="muted">${text}</p>` : ''}
    <div class="si-fields">${fields}</div>
    <div class="msg m-bad" id="loginErr" role="alert" hidden></div>
    <button class="btn b-berry" type="submit" style="width:100%">${ic('lock')}${esc(button)}</button>
    ${note ? `<p class="si-note">${note}</p>` : ''}
    ${DEV && devHint ? `<div class="blueprint-only" style="margin-top:10px;text-align:left">${ic('code')} Local test mode: ${devHint}</div>` : ''}
  </form>`;
  const f = $('#loginForm', host), err = $('#loginErr', host);
  const pw = $('[data-pw]', host), eye = $('[data-eye]', host);
  if (eye) eye.onclick = () => { pw.type = pw.type === 'password' ? 'text' : 'password'; };
  setTimeout(() => f.querySelector('input')?.focus(), 0);
  return { f, err };
}
const pwField = (name, label, extra = '') => `<label class="field">${label}<span class="pw"><input class="inp" name="${name}" type="password" data-pw required ${extra}><button type="button" class="lnk" data-eye aria-label="Show or hide">${ic('eyeoff')}</button></span></label>`;
function onLogin(f, err, action, toData) {
  return new Promise(res => {
    f.onsubmit = async e => {
      e.preventDefault();
      const data = toData(Object.fromEntries(new FormData(f).entries()));
      if (Object.values(data).some(v => !String(v).trim())) { err.hidden = false; err.textContent = 'Fill in every box.'; return; }
      const b = f.querySelector('[type=submit]'); busy(b, true, 'Checking…'); err.hidden = true;
      try { const r = await call(action, data); keep(r.token); res(currentUser()); }
      catch (x) { err.hidden = false; err.textContent = x.message; busy(b, false); }
    };
  });
}
/** The HR log-in card. Resolves with the user once the password is right. */
export function hrLogin(host) {
  const { f, err } = loginCard(host, {
    title: 'HR dashboard', text: 'Log in with your HR e-mail and password.', icon: 'gift', button: 'Log in',
    fields: `<label class="field">E-mail<input class="inp" name="email" type="email" autocomplete="username" required></label>${pwField('password', 'Password', 'autocomplete="current-password"')}`,
    note: `${ic('key')} Forgot it? Ask the developer to send a new one.`,
    devHint: '<b>hr@demo.test</b> with password <b>santa-hr-demo</b>.'
  });
  return onLogin(f, err, 'login.hr', v => ({ email: v.email.trim(), password: v.password }));
}
/** The employee log-in card for one link. */
export function empLogin(host, link) {
  const { f, err } = loginCard(host, {
    title: 'Your Secret Santa', text: 'Enter your <b>Employee Code</b> to open your page. It is in the e-mail from HR.', icon: 'gift', button: 'Open my page',
    fields: pwField('password', 'Employee Code', 'autocomplete="off" autocapitalize="characters" spellcheck="false"'),
    note: `${ic('lock')} This link opens only with the code of the person it was sent to.`,
    devHint: 'the code is in each e-mail at <a href="/dev" target="_blank">/dev</a> (demo codes look like E1001).'
  });
  return onLogin(f, err, 'login.emp', v => ({ code: link, password: v.password }));
}

/* ---------------------------------------------------------------- the guard script */
export class ApiError extends Error { constructor(code, message) { super(message); this.code = code; } }
/** Call the guard script as the logged-in person. */
export async function api(action, data = {}) {
  const u = currentUser();
  if (!u) throw new ApiError('signin', 'Please log in.');
  try { return await call(action, data, u.token); }
  catch (e) { if (e.code === 'signin') signOut(); throw e; }
}
async function call(action, data, token) {
  if (!API || /PASTE/.test(API)) throw new ApiError('setup', 'The app is not set up yet: the script address is missing in config.js.');
  let r;
  try {
    // text/plain keeps this a "simple" request, so the browser sends no CORS pre-flight (Apps Script cannot answer one).
    r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token, data }) });
  } catch {
    throw new ApiError('network', DEV
      ? 'The local test server is not running. Start it with "npm run dev" in the project folder, then try again.'
      : 'Cannot reach the server. Check the connection and try again.');
  }
  let j;
  try { j = await r.json(); } catch { throw new ApiError('server', 'The server sent something unexpected. Try again.'); }
  if (!j.ok) throw new ApiError(j.code || 'server', j.message || 'Something went wrong.');
  return j;
}

/* ---------------------------------------------------------------- sending e-mail (HR's SMTP account) */
/**
 * Ask the sending service (/api/send on the same site) to send. kind: invite | remind | test | flush.
 * At most 10 e-mail addresses per call. The SMTP password never comes to the browser.
 * Returns {sent: [emails], failed: [{email, error}], notices}. Throws ApiError for account problems.
 */
export async function sendMail(kind, emails = []) {
  const u = currentUser();
  if (!u) throw new ApiError('signin', 'Please log in.');
  let r;
  try { r = await fetch('/api/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: u.token, kind, emails }) }); }
  catch { throw new ApiError('network', 'Cannot reach the sending service. Check the connection and try again.'); }
  let j;
  try { j = await r.json(); } catch { throw new ApiError('server', 'The sending service is not available on this site yet.'); }
  if (!j.ok) { if (j.code === 'signin') signOut(); throw Object.assign(new ApiError(j.code || 'server', j.message || 'Sending failed.'), { partial: j }); }
  return j;
}
