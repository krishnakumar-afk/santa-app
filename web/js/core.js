// Shared helpers: talking to the guard script, Google sign-in, Gmail sending, small UI bits.
import { SPRITE } from './icons.js';

const CFG = window.SANTA_CONFIG || {};
/** On localhost the app talks to the local dev server, which runs the same guard script on a fake sheet. */
export const DEV = ['localhost', '127.0.0.1'].includes(location.hostname);
const API = DEV ? '/api' : CFG.apiUrl;
const TOKEN_KEY = 'santa.idt';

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

/* ---------------------------------------------------------------- sign-in */
function payloadOf(tok) {
  try {
    if (tok.startsWith('dev.')) return JSON.parse(atob(tok.slice(4).replace(/-/g, '+').replace(/_/g, '/')));
    return JSON.parse(decodeURIComponent(escape(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
  } catch { return null; }
}
export function currentUser() {
  const tok = sessionStorage.getItem(TOKEN_KEY);
  if (!tok) return null;
  const p = payloadOf(tok);
  if (!p || !p.email) return null;
  const exp = p.exp ? p.exp * 1000 : Number(sessionStorage.getItem(TOKEN_KEY + '.at') || 0) + 3600e3;
  if (exp - 60e3 < Date.now()) { signOut(); return null; }
  return { email: String(p.email).toLowerCase(), name: p.name || '', token: tok };
}
export function signOut() {
  sessionStorage.removeItem(TOKEN_KEY);
  if (!DEV && window.google?.accounts?.id) google.accounts.id.disableAutoSelect();
}
function keep(tok) { sessionStorage.setItem(TOKEN_KEY, tok); sessionStorage.setItem(TOKEN_KEY + '.at', String(Date.now())); }

function loadScript(src) {
  return new Promise((res, rej) => {
    if ([...document.scripts].some(s => s.src === src)) return res();
    const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res; s.onerror = () => rej(new Error('Could not load Google sign-in. Check the connection.'));
    document.head.appendChild(s);
  });
}
const gisReady = () => DEV ? Promise.resolve() : loadScript('https://accounts.google.com/gsi/client').then(() => new Promise(r => { const w = () => window.google?.accounts ? r() : setTimeout(w, 50); w(); }));

/**
 * Show a sign-in card inside `host` and resolve with the signed-in user.
 * Production: Google's own "Sign in with Google" button. Localhost: a picker of the demo accounts.
 */
export async function signIn(host, { title = 'Sign in', text = '', icon = 'shield' } = {}) {
  host.innerHTML = `<div class="signin card"><div class="si-ic">${ic(icon, 'lg')}</div><h2>${esc(title)}</h2>${text ? `<p class="muted">${text}</p>` : ''}<div id="gbtn" class="gbtn"></div><p class="si-note">${ic('lock')} Only your e-mail address is shared with the app.</p></div>`;
  const slot = $('#gbtn', host);
  if (DEV) {
    const list = await fetch('/dev/accounts').then(r => r.json());
    slot.innerHTML = `<div class="devpick"><div class="blueprint-only">${ic('code')} Local test mode: choose an account (stands in for Google sign-in)</div><select class="inp" id="devAcc">${list.map(a => `<option value="${esc(a.email)}">${esc(a.name)} · ${esc(a.email)}${a.role ? ' (' + esc(a.role) + ')' : ''}</option>`).join('')}</select><button class="btn b-berry" id="devGo">${ic('shield')}Sign in</button></div>`;
    return new Promise(res => {
      $('#devGo', host).onclick = () => {
        const email = $('#devAcc', host).value;
        keep('dev.' + btoa(JSON.stringify({ email })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
        res(currentUser());
      };
    });
  }
  if (!CFG.googleClientId || /PASTE/.test(CFG.googleClientId)) { slot.innerHTML = '<div class="msg m-bad">The app is not set up yet: the Google client ID is missing in config.js.</div>'; return new Promise(() => {}); }
  await gisReady();
  return new Promise(res => {
    google.accounts.id.initialize({
      client_id: CFG.googleClientId, auto_select: true, cancel_on_tap_outside: false, itp_support: true,
      callback: r => { keep(r.credential); res(currentUser()); }
    });
    google.accounts.id.renderButton(slot, { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with', width: 260 });
    google.accounts.id.prompt();
  });
}

/* ---------------------------------------------------------------- the guard script */
export class ApiError extends Error { constructor(code, message) { super(message); this.code = code; } }
export async function api(action, data = {}) {
  const u = currentUser();
  if (!u) throw new ApiError('signin', 'Sign in with Google first.');
  if (!API || /PASTE/.test(API)) throw new ApiError('setup', 'The app is not set up yet: the script address is missing in config.js.');
  let r;
  try {
    // text/plain keeps this a "simple" request, so the browser sends no CORS pre-flight (Apps Script cannot answer one).
    r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token: u.token, data }) });
  } catch {
    throw new ApiError('network', DEV
      ? 'The local test server is not running. Start it with "npm run dev" in the project folder, then try again.'
      : 'Cannot reach the server. Check the connection and try again.');
  }
  let j;
  try { j = await r.json(); } catch { throw new ApiError('server', 'The server sent something unexpected. Try again.'); }
  if (!j.ok) {
    if (j.code === 'signin') signOut();
    throw new ApiError(j.code || 'server', j.message || 'Something went wrong.');
  }
  return j;
}

/* ---------------------------------------------------------------- Gmail (HR's own account) */
let gmailTok = null, gmailExp = 0;
/** Ask HR (once per hour) to allow "send e-mail on your behalf". The token stays in this tab only. */
export async function gmailAccess(hint) {
  if (DEV) return 'dev';
  if (gmailTok && gmailExp > Date.now() + 60e3) return gmailTok;
  await gisReady();
  return new Promise((res, rej) => {
    const c = google.accounts.oauth2.initTokenClient({
      client_id: CFG.googleClientId, scope: 'https://www.googleapis.com/auth/gmail.send', hint,
      callback: r => { if (r.error || !r.access_token) return rej(new Error('Sending was not allowed.')); gmailTok = r.access_token; gmailExp = Date.now() + (Number(r.expires_in) || 3600) * 1000; res(gmailTok); },
      error_callback: () => rej(new Error('The Google window was closed before sending was allowed.'))
    });
    c.requestAccessToken({ prompt: '' });
  });
}
const b64 = s => btoa(unescape(encodeURIComponent(s)));
const wrap76 = s => s.replace(/.{1,76}/g, '$&\r\n').trim();
function mime({ to, subject, text, html }) {
  const b = 'santa_' + Math.random().toString(36).slice(2);
  return [
    `To: ${to}`, `Subject: =?UTF-8?B?${b64(subject)}?=`, 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${b}"`, '',
    `--${b}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64(text)),
    `--${b}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64(html)),
    `--${b}--`, ''
  ].join('\r\n');
}
/** Send one e-mail from HR's Gmail. Throws with a readable message on failure. */
export async function gmailSend(token, msg) {
  if (DEV) {
    const r = await fetch('/dev/gmail', { method: 'POST', body: JSON.stringify(msg) });
    if (!r.ok) throw new Error((await r.json()).error?.message || 'Not sent');
    return;
  }
  const raw = b64(mime(msg)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw })
  });
  if (r.status === 401) { gmailTok = null; throw new Error('expired'); }
  if (!r.ok) { let m = 'Not sent'; try { m = (await r.json()).error.message; } catch {} throw new Error(m); }
}
