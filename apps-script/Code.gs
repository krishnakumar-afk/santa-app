/**
 * Secret Santa - the guard script.
 *
 * Paste this file into the Google Sheet's script editor (Extensions > Apps Script),
 * run setup() once, then Deploy > New deployment > Web app:
 *   Execute as: Me      Who has access: Anyone
 * The Vercel pages call the web app's /exec address with fetch().
 *
 * This script is the ONLY thing that reads or writes the sheet. People log in with a
 * password (HR: their own; employees: the random one in the Employees tab's Password column,
 * sent with the link in their e-mail); every later request carries a session token signed by this script, which
 * hands each person only their own data. Pairs (Draw) and chat (Messages) are stored encrypted
 * with a key kept in Script Properties, never in the sheet.
 */

/* ------------------------------------------------------------------ tabs */
var TABS = {
  Employees: ['Name', 'Email', 'Department', 'Active', 'Employee code', 'Password'],
  Settings: ['Setting', 'Value'],
  Status: ['Email', 'Link code', 'Sent', 'Opened', 'Revealed', 'Reminders', 'Bounced', 'Wrong-account opens', 'Guesses'],
  Wishes: ['Email', 'Likes', 'Avoid', 'Note', 'Updated'],
  Gifts: ['Giver (hashed)', 'Stage', 'Ideas saved', 'Updated'],
  Messages: ['Id', 'Thread (hashed)', 'From', 'Text (encrypted)', 'Sent at', 'Reported'],
  Draw: ['Link code', 'Giver (hashed)', 'Giftee (hashed)', 'Giver (encrypted)', 'Giftee (encrypted)']
};
var SETTINGS_DEFAULT = [
  ['Event name', 'Secret Santa 2026'],
  ['Budget', '500'],
  ['Currency', '₹'],
  ['Gift day', '2026-12-24'],
  ['Where', 'Staff room, 4 pm'],
  ['E-mail subject', 'Your Secret Santa is waiting'],
  ['Reminder subject', 'Reminder: your Secret Santa is waiting'],
  ['E-mail message', ''],
  ['E-mail sign-off', 'HR Team'],
  ['HR accounts', ''],
  ['App URL', ''],
  ['Reveal from', ''],
  ['Show Santa on gift day', 'Yes'],
  ['Chat', 'On'],
  ['Draw at', ''],
  ['Sent at', '']
];
var HR_EDITABLE = ['Event name', 'Budget', 'Currency', 'Gift day', 'Where', 'E-mail subject', 'Reminder subject', 'E-mail message', 'E-mail sign-off', 'App URL', 'Reveal from', 'Show Santa on gift day', 'Chat'];
var LONG_SETTINGS = { 'E-mail message': 600 };
var STAGES = ['Thinking', 'Bought', 'Wrapped', 'Ready'];
var LIKES = ['Books', 'Coffee', 'Tea', 'Plants', 'Candles', 'Stationery', 'Cricket', 'Board games', 'Music', 'Desk gadgets', 'Chocolate', 'Fitness', 'Art'];
var AVOID = ['Sweets', 'Strong scents', 'Caffeine', 'Plastic', 'More mugs'];
var MAX_MSG = 300, MAX_NOTE = 160, MAX_GUESSES = 3;

/* ------------------------------------------------------------- one-time setup */
/** Run once from the script editor. Creates the 7 tabs, Settings and the secret key. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    widen_(sh, TABS[name].length);
    sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]);
    sh.setFrozenRows(1);
    if (sh.getRange('A:Z').setNumberFormat) sh.getRange('A:Z').setNumberFormat('@'); // keep everything as plain text
  });
  var have = readTab_('Settings').map(function (r) { return r[0]; });
  SETTINGS_DEFAULT.forEach(function (kv) { if (have.indexOf(kv[0]) < 0) ss.getSheetByName('Settings').appendRow(kv); });
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SECRET_KEY')) props.setProperty('SECRET_KEY', Utilities.base64Encode(randomBytes_(32)));
  if (!props.getProperty('DEVELOPER')) props.setProperty('DEVELOPER', String(Session.getEffectiveUser().getEmail() || '').toLowerCase());
  if (!props.getProperty('RELAY_KEY')) props.setProperty('RELAY_KEY', hexOf_(randomBytes_(24)));
  var imported = importEmployees();
  var made = withLock_(fillPasswords_);
  var hrMailed = hrList_().length ? mailFirstPasswords_() : [];
  var msg = 'Setup done. ' + imported + (made ? ' Made a password for ' + made + ' people (Employees > Password).' : '') + (hrMailed.length ? ' First HR password e-mailed to ' + hrMailed.join(', ') + '.' : '') + '\n' +
    'Next: 1) Deploy > New deployment > Web app (Execute as: Me, Access: Anyone). 2) Copy RELAY_KEY (Project Settings > Script properties) into Vercel.\n' +
    'Add HR later? Put the e-mail in Settings > HR accounts, then run setHrPasswords.';
  console.log(msg);
  return msg;
}

/**
 * Copy people from the company's own list (any other tab with a Name and an E-mail column, e.g. "Sheet1")
 * into Employees. Only new e-mails are added, so it is safe to run again when people join.
 * They come in NOT picked: HR picks the roster on the dashboard. Rows whose Status says they left are skipped.
 */
function importEmployees() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), added = 0, from = [];
  var have = {}; employees_().forEach(function (e) { have[e.email] = 1; });
  var list = employees_();
  (ss.getSheets ? ss.getSheets() : []).forEach(function (sh) {
    if (TABS[sh.getName()]) return;
    var v = sh.getDataRange().getValues();
    if (v.length < 2) return;
    var h = v[0].map(lc_);
    var col = function (re) { for (var i = 0; i < h.length; i++) if (re.test(h[i])) return i; return -1; };
    var cE = col(/^(e-?mail|email id|e-?mail address|official e-?mail)/), cN = col(/name/), cD = col(/^dep/), cS = col(/^status$/), cC = col(/(code|emp.*id)/);
    if (cE < 0 || cN < 0) return;
    var n = 0;
    v.slice(1).forEach(function (r) {
      var email = lc_(r[cE]), name = String(r[cN] || '').trim();
      if (!email || have[email]) return;
      if (cS >= 0 && r[cS] && !/^(active|working|yes)$/i.test(String(r[cS]).trim())) return;
      have[email] = 1; n++;
      list.push({ name: name, email: email, dept: cD >= 0 ? String(r[cD] || '').trim().replace(/\s*-\s*/g, '-') : '', active: 'No', code: cC >= 0 ? String(r[cC] || '').trim() : '' });
    });
    if (n) from.push(n + ' from "' + sh.getName() + '"');
    added += n;
  });
  if (added) writeEmployees_(list);
  return added ? 'Added ' + added + ' people to Employees (' + from.join(', ') + '). HR picks the roster on the dashboard.' : 'No new people to add to Employees.';
}

/* ---------------------------------------------------------------- web entry */
function doGet() {
  return json_({ ok: true, app: 'secret-santa', version: 1 });
}

function doPost(e) {
  var body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (x) { return json_({ ok: false, code: 'bad_request', message: 'Bad request.' }); }
  try {
    var fn = ACTIONS[body.action];
    if (!fn) throw err_('bad_request', 'Unknown action.');
    if (body.action.indexOf('login.') === 0) return json_(Object.assign({ ok: true }, fn(body.data || {})));
    var sess = auth_(body.token), email = sess.email;
    var who = roleOf_(sess);
    if (body.action.indexOf('me.') === 0 && (sess.role !== 'emp' || String((body.data || {}).code || '') !== sess.code)) throw err_('signin', 'Please log in for this link.');
    if ((body.action.indexOf('hr.') === 0 || body.action.indexOf('relay.') === 0) && !who.hr) throw err_('forbidden', 'This account is not an HR account.');
    if (body.action.indexOf('relay.') === 0) {
      var rk = prop_('RELAY_KEY');
      if (!rk || !sameStr_(String(body.relayKey || ''), rk)) throw err_('forbidden', 'Only the sending service may do this.');
    }
    var out = fn(email, body.data || {}, who);
    return json_(Object.assign({ ok: true }, out || {}));
  } catch (x) {
    if (x && x.code) return json_({ ok: false, code: x.code, message: x.message });
    console.error(x && x.stack || x);
    return json_({ ok: false, code: 'server', message: 'Something went wrong. Try again.' });
  }
}

var ACTIONS = {
  'whoami': function (email, d, who) { return { email: email, hr: who.hr, employee: who.emp }; },
  'login.hr': loginHr_,
  'login.emp': loginEmp_,
  'hr.changePassword': hrChangePassword_,

  /* ---- HR ---- */
  'hr.overview': hrOverview_,
  'hr.saveEmployees': hrSaveEmployees_,
  'hr.setActive': hrSetActive_,
  'hr.setRoster': hrSetRoster_,
  'hr.saveSettings': hrSaveSettings_,
  'hr.draw': hrDraw_,
  'hr.clearDraw': hrClearDraw_,
  'hr.sendList': hrSendList_,
  'hr.markSent': hrMarkSent_,
  'hr.markBounced': hrMarkBounced_,
  'hr.fixEmail': hrFixEmail_,
  'hr.addLate': hrAddLate_,
  'hr.leave': hrLeave_,
  'hr.mailInfo': hrMailInfo_,
  'hr.mailPreview': hrMailPreview_,
  'hr.saveMail': hrSaveMail_,

  /* ---- the Vercel sending service only (needs RELAY_KEY as well as an HR sign-in) ---- */
  'relay.job': relayJob_,
  'relay.done': relayDone_,

  /* ---- employee ---- */
  'me.page': mePage_,
  'me.reveal': meReveal_,
  'me.saveWishes': meSaveWishes_,
  'me.setStage': meSetStage_,
  'me.saveIdeas': meSaveIdeas_,
  'me.send': meSend_,
  'me.report': meReport_,
  'me.guess': meGuess_
};

/* ------------------------------------------------------------------ helpers */
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function err_(code, message) { var e = new Error(message); e.code = code; return e; }
function sameStr_(a, b) { if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function now_() { return new Date().toISOString(); }
function lc_(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
function str_(v) { return v instanceof Date ? v.toISOString() : String(v == null ? '' : v); }
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw err_('setup', 'The sheet is not set up yet. Ask the developer to run setup().');
  return sh;
}
/** All data rows (header removed), every cell as a string. */
function readTab_(name) {
  var v = sheet_(name).getDataRange().getValues();
  return v.slice(1).filter(function (r) { return r.some(function (c) { return c !== '' && c != null; }); })
    .map(function (r) { return r.map(str_); });
}
/** Make sure a tab has at least w columns (an older sheet may be narrower). */
function widen_(sh, w) {
  var have = sh.getMaxColumns ? sh.getMaxColumns() : w;
  if (have < w) sh.insertColumnsAfter(have, w - have);
}
/** Replace all data rows of a tab. */
function writeTab_(name, rows) {
  var sh = sheet_(name), w = TABS[name].length;
  widen_(sh, w);
  sh.clearContents();
  var all = [TABS[name]].concat(rows.map(function (r) {
    var o = r.slice(0, w); while (o.length < w) o.push(''); return o.map(str_);
  }));
  sh.getRange(1, 1, all.length, w).setValues(all);
}

function settings_() {
  var o = {};
  readTab_('Settings').forEach(function (r) { o[r[0]] = r[1]; });
  return o;
}
function setSetting_(k, v) {
  var rows = readTab_('Settings'), hit = false;
  rows.forEach(function (r) { if (r[0] === k) { r[1] = v; hit = true; } });
  if (!hit) rows.push([k, v]);
  writeTab_('Settings', rows);
}
function publicSettings_(s) {
  return {
    event: s['Event name'] || 'Secret Santa', budget: s['Budget'] || '', currency: s['Currency'] || '₹',
    giftDay: s['Gift day'] || '', where: s['Where'] || '', subject: s['E-mail subject'] || '',
    remindSubject: s['Reminder subject'] || '', message: s['E-mail message'] || '', signOff: s['E-mail sign-off'] || 'HR Team',
    appUrl: s['App URL'] || '', revealFrom: s['Reveal from'] || '',
    showSanta: lc_(s['Show Santa on gift day']) !== 'no', chat: lc_(s['Chat']) !== 'off'
  };
}

/* ------------------------------------------------------------- sign-in: passwords */
// HR: e-mail (must be in "HR accounts") + their own password (stored salted and hashed in Script Properties).
// Employees: the link from their e-mail + their Employee code.
// Either way the script answers with a session token signed with the secret key; it lasts SESSION_HOURS.
var SESSION_HOURS = 12, MAX_FAILS = 5, LOCK_MINUTES = 15;

function b64u_(bytes) { return Utilities.base64Encode(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64u_(str) { str = String(str).replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; return Utilities.base64Decode(str); }
function sign_(b) { return hexOf_(hmac_(bytes_('sess.' + b), keys_().mac)).slice(0, 40); }
/** role: 'hr' or 'emp'. code: the link code (employees only). */
function session_(role, email, code) {
  var p = { r: role, e: lc_(email), c: code || '', x: Date.now() + SESSION_HOURS * 3600e3 };
  if (role === 'hr') p.v = (hrPasswords_()[lc_(email)] || {}).v || 0;
  var b = b64u_(bytes_(JSON.stringify(p)));
  return { token: 's1.' + b + '.' + sign_(b), email: p.e, role: role, expires: p.x };
}
function auth_(token) {
  var m = /^s1\.([A-Za-z0-9_-]+)\.([0-9a-f]{40})$/.exec(String(token || ''));
  if (!m) throw err_('signin', 'Please log in.');
  if (!sameStr_(sign_(m[1]), m[2])) throw err_('signin', 'Please log in again.');
  var p; try { p = JSON.parse(text_(unb64u_(m[1]))); } catch (x) { throw err_('signin', 'Please log in again.'); }
  if (!(p.x > Date.now())) throw err_('signin', 'Your session has ended. Please log in again.');
  if (p.r === 'hr' && ((hrPasswords_()[p.e] || {}).v || 0) !== (p.v || 0)) throw err_('signin', 'The password was changed. Please log in again.');
  return { email: lc_(p.e), role: p.r, code: p.c || '' };
}
function hrList_() { return String(settings_()['HR accounts'] || '').split(/[,;\s]+/).map(lc_).filter(String); }
function roleOf_(sess) {
  var emp = sess.role === 'emp' && readTab_('Employees').some(function (r) { return lc_(r[1]) === sess.email && r[3] !== 'Left'; });
  return { hr: sess.role === 'hr' && hrList_().indexOf(sess.email) >= 0, dev: false, emp: emp, code: sess.code };
}

/* too many wrong passwords: wait LOCK_MINUTES */
function failKey_(k) { return 'fail_' + hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(k))).slice(0, 32); }
function checkFails_(k) { if (Number(CacheService.getScriptCache().get(failKey_(k)) || 0) >= MAX_FAILS) throw err_('limit', 'Too many wrong tries. Wait ' + LOCK_MINUTES + ' minutes and try again.'); }
function addFail_(k) { var c = CacheService.getScriptCache(), key = failKey_(k); c.put(key, String(Number(c.get(key) || 0) + 1), LOCK_MINUTES * 60); }

/* HR passwords */
function hrPasswords_() { try { return JSON.parse(prop_('HR_PASSWORDS') || '{}') || {}; } catch (x) { return {}; } }
function pwHash_(pw, salt) {
  var k = bytes_(salt), h = bytes_('hrpw.' + pw);
  for (var i = 0; i < 300; i++) h = hmac_(h, k);
  return hexOf_(h);
}
function setHrPassword_(email, pw) {
  var all = hrPasswords_(), old = all[lc_(email)] || {}, salt = hexOf_(randomBytes_(16));
  all[lc_(email)] = { s: salt, h: pwHash_(pw, salt), v: (old.v || 0) + 1, at: now_() };
  PropertiesService.getScriptProperties().setProperty('HR_PASSWORDS', JSON.stringify(all));
}
function hrPasswordOk_(email, pw) {
  var rec = hrPasswords_()[lc_(email)];
  return !!rec && sameStr_(pwHash_(String(pw), rec.s), rec.h);
}
function tempPassword_() {
  var A = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789', b = randomBytes_(12), out = '';
  for (var i = 0; i < 12; i++) out += A[(b[i] & 255) % A.length];
  return out;
}
/** Give every HR account that has no password yet a first password, e-mailed to them by the script. */
function mailFirstPasswords_() {
  var all = hrPasswords_(), done = [];
  hrList_().forEach(function (em) {
    if (all[em]) return;
    var pw = tempPassword_();
    setHrPassword_(em, pw);
    var url = String(settings_()['App URL'] || '').replace(/\/$/, '');
    MailApp.sendEmail({ to: em, subject: 'Secret Santa: your HR password',
      body: 'You have been added as HR for Secret Santa.\n\nOpen ' + (url ? url + '/hr' : 'the HR dashboard (/hr on the Secret Santa site)') +
        '\nE-mail: ' + em + '\nPassword: ' + pw + '\n\nChange it after you log in: Settings > Change my password.' });
    done.push(em);
  });
  return done;
}
/** Run from the script editor: sends a first password to every HR account that has none. */
function setHrPasswords() {
  var done = mailFirstPasswords_();
  var msg = done.length ? 'Sent a first password to: ' + done.join(', ') : 'Every HR account already has a password. Use resetHrPasswords to send new ones.';
  console.log(msg); return msg;
}
/** Run from the script editor if HR forgot the password: sends every HR account a new one. */
/**
 * Run from the script editor when HR cannot log in. Shows, for each HR account, whether it has a
 * password and when it was set, and lifts any 15-minute lock from wrong tries. Shows no password.
 */
function checkHrAccounts() {
  var all = hrPasswords_(), list = hrList_(), c = CacheService.getScriptCache(), lines = [];
  if (!list.length) lines.push('No HR accounts: put the e-mail in the Settings tab, row "HR accounts".');
  list.forEach(function (em) {
    var k = failKey_('hr:' + em), fails = Number(c.get(k) || 0);
    c.remove(k);
    lines.push(em + ': ' + (all[em] ? 'password set ' + all[em].at + ' (use the newest "your HR password" e-mail)' : 'NO password yet, run setHrPasswords') +
      (fails ? '; ' + fails + ' wrong tries, lock lifted' : ''));
  });
  var msg = lines.join('\n'); console.log(msg); return msg;
}
/**
 * Run from the script editor to hand out HR passwords yourself, with no e-mail: makes a password for
 * every HR account that has none yet and shows it ONLY in the Execution log.
 */
function newHrPasswordNoEmail() { return hrPasswordsNoEmail_(false); }
/** Same, but gives EVERY HR account a new password (old ones and old log-ins stop working). */
function resetHrPasswordsNoEmail() { return hrPasswordsNoEmail_(true); }
function hrPasswordsNoEmail_(everyone) {
  var all = hrPasswords_(), list = hrList_(), lines = [];
  if (!list.length) { console.log('No HR accounts: put the e-mail in the Settings tab, row "HR accounts".'); return; }
  list.forEach(function (em) {
    if (all[em] && !everyone) return;
    var v = all[em] ? all[em].v || 0 : 0, pw = tempPassword_();
    setHrPassword_(em, pw);
    var now = hrPasswords_(); now[em].v = v + 1;
    PropertiesService.getScriptProperties().setProperty('HR_PASSWORDS', JSON.stringify(now));
    CacheService.getScriptCache().remove(failKey_('hr:' + em));
    lines.push('E-mail: ' + em + '   Password: ' + pw);
  });
  var msg = lines.length ? 'New HR password (no e-mail sent). Give it to the person yourself; they can change it under Settings > Change my password.\n' + lines.join('\n')
    : 'Every HR account already has a password. To give everyone a new one, run resetHrPasswordsNoEmail.';
  console.log(msg); return msg;
}
function resetHrPasswords() {
  var all = hrPasswords_(), vers = {};
  hrList_().forEach(function (em) { if (all[em]) { vers[em] = all[em].v || 0; delete all[em]; } });
  PropertiesService.getScriptProperties().setProperty('HR_PASSWORDS', JSON.stringify(all));
  var done = mailFirstPasswords_(), now = hrPasswords_();
  done.forEach(function (em) { now[em].v = (vers[em] || 0) + 1; }); // old sessions stop working
  PropertiesService.getScriptProperties().setProperty('HR_PASSWORDS', JSON.stringify(now));
  var msg = 'Sent a new password to: ' + (done.join(', ') || 'nobody (no HR accounts in Settings)');
  console.log(msg); return msg;
}

function loginHr_(d) {
  var em = lc_(d.email), pw = String(d.password || '').trim(); // a copied password often brings a space
  checkFails_('hr:' + em);
  if (!em || !pw || hrList_().indexOf(em) < 0 || !hrPasswordOk_(em, pw)) {
    addFail_('hr:' + em);
    if (em && hrList_().indexOf(em) >= 0 && !hrPasswords_()[em]) throw err_('signin', 'This HR account has no password yet. Ask the developer to run setHrPasswords in the script.');
    throw err_('signin', 'Wrong e-mail or password.');
  }
  return session_('hr', em);
}
function normPw_(c) { return lc_(c).replace(/[\s-]+/g, ''); }
function loginEmp_(d) {
  var link = String(d.code || ''), pw = normPw_(d.password);
  checkFails_('emp:' + link);
  return withLock_(function () {
    var st = statusRows_(), row = null;
    st.forEach(function (r) { if (r[1] === link) row = r; });
    if (!row) throw err_('not_found', 'This link is not active. It may be from an old draw.');
    var em = lc_(row[0]), me = employees_().filter(function (e) { return e.email === em; })[0];
    if (!me || !pw || !me.pw || !sameStr_(normPw_(me.pw), pw)) {
      addFail_('emp:' + link);
      row[7] = String(Number(row[7] || 0) + 1); writeTab_('Status', st);
      throw err_('signin', 'That is not the right password for this link.');
    }
    return session_('emp', em, link);
  });
}
/** HR changes their own password. Old sessions end; a new one is returned. */
function hrChangePassword_(email, d) {
  if (!hrPasswordOk_(email, String(d.current || '').trim())) throw err_('invalid', 'The current password is not right.');
  var nw = String(d.next || '').trim();
  if (nw.length < 8) throw err_('invalid', 'Use at least 8 characters.');
  setHrPassword_(email, nw);
  return session_('hr', email);
}

/* ------------------------------------------------------------------ crypto */
function bytes_(s) { return Utilities.newBlob(String(s)).getBytes(); }
function text_(b) { return Utilities.newBlob(b).getDataAsString(); }
function hexOf_(b) { return b.map(function (x) { var h = (x & 255).toString(16); return h.length < 2 ? '0' + h : h; }).join(''); }
function sb_(x) { x = x & 255; return x > 127 ? x - 256 : x; } // to a signed Java byte
var _rndCount = 0;
function randomBytes_(n) {
  var out = [];
  while (out.length < n) {
    var seed = Utilities.getUuid() + Utilities.getUuid() + (++_rndCount) + Date.now();
    out = out.concat(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed));
  }
  return out.slice(0, n);
}
function randInt_(n) { // uniform 0..n-1 by rejection sampling
  var lim = Math.floor(4294967296 / n) * n;
  for (;;) {
    var b = randomBytes_(4), v = ((b[0] & 255) * 16777216) + ((b[1] & 255) << 16) + ((b[2] & 255) << 8) + (b[3] & 255);
    if (v < lim) return v % n;
  }
}
function shuffle_(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = randInt_(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function hmac_(msgBytes, keyBytes) { return Utilities.computeHmacSha256Signature(msgBytes, keyBytes); }
var _keys = null;
function keys_() {
  if (_keys) return _keys;
  var k = prop_('SECRET_KEY');
  if (!k) throw err_('setup', 'No secret key. Ask the developer to run setup().');
  var master = Utilities.base64Decode(k);
  _keys = { enc: hmac_(bytes_('enc'), master), mac: hmac_(bytes_('mac'), master), id: hmac_(bytes_('id'), master) };
  return _keys;
}
/** Keyed hash of an e-mail: the same person always gets the same value, but it cannot be reversed without the key. */
function hid_(email) { return hexOf_(hmac_(bytes_(lc_(email)), keys_().id)).slice(0, 24); }
function threadId_(giverEmail, gifteeEmail) { return hexOf_(hmac_(bytes_(hid_(giverEmail) + '>' + hid_(gifteeEmail)), keys_().id)).slice(0, 20); }
/** Encrypt-then-MAC: HMAC-SHA256 in counter mode for the stream, HMAC-SHA256 tag over iv+ciphertext. */
function enc_(plain) {
  var K = keys_(), iv = randomBytes_(16), pt = bytes_(plain), ct = [];
  for (var blk = 0; blk * 32 < pt.length; blk++) {
    var ks = hmac_(iv.concat([0, 0, sb_(blk >> 8), sb_(blk)]), K.enc);
    for (var i = 0; i < 32 && blk * 32 + i < pt.length; i++) ct.push(sb_(pt[blk * 32 + i] ^ ks[i]));
  }
  var tag = hmac_(iv.concat(ct), K.mac).slice(0, 16);
  return 'v1.' + Utilities.base64Encode(iv.concat(ct, tag));
}
function dec_(token) {
  if (!token || String(token).indexOf('v1.') !== 0) throw err_('server', 'Unreadable data.');
  var K = keys_(), all = Utilities.base64Decode(String(token).slice(3));
  var iv = all.slice(0, 16), ct = all.slice(16, all.length - 16), tag = all.slice(all.length - 16);
  var want = hmac_(iv.concat(ct), K.mac).slice(0, 16), diff = 0;
  for (var t = 0; t < 16; t++) diff |= (want[t] ^ tag[t]);
  if (diff !== 0 || tag.length !== 16) throw err_('server', 'Data failed its integrity check.');
  var pt = [];
  for (var blk = 0; blk * 32 < ct.length; blk++) {
    var ks = hmac_(iv.concat([0, 0, sb_(blk >> 8), sb_(blk)]), K.enc);
    for (var i = 0; i < 32 && blk * 32 + i < ct.length; i++) pt.push(sb_(ct[blk * 32 + i] ^ ks[i]));
  }
  return text_(pt);
}
function linkCode_() {
  var A = 'abcdefghjkmnpqrstuvwxyz23456789', b = randomBytes_(12), s = '';
  for (var i = 0; i < 12; i++) s += A[(b[i] & 255) % A.length];
  return s;
}

/* -------------------------------------------------------------- list checks */
var EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;
/** Same checks as the dashboard (web/js/validate.js). Returns issues per row. */
function checkRows_(rows) {
  var seen = {}, seenCode = {};
  return rows.map(function (r) {
    var issues = [], em = lc_(r.email);
    if (!String(r.name || '').trim()) issues.push('Name is blank');
    if (!em) issues.push('E-mail is blank');
    else if (!EMAIL_RE.test(em)) issues.push('Not a valid e-mail');
    else if (seen[em]) issues.push('Same e-mail as another row');
    else seen[em] = 1;
    var code = lc_(r.code);
    if (!code) { /* optional */ }
    else if (seenCode[code]) issues.push('Same employee code as another row');
    else seenCode[code] = 1;
    return issues;
  });
}

/* ------------------------------------------------------------------ people */
/**
 * Active column = the roster. "Yes" = in this year's draw, "No" (or blank) = not picked, "Left" = left after the e-mails went out.
 * A blank cell counts as "No", so a list pasted straight into the sheet sends nothing until HR picks the roster.
 */
function activeOf_(v) {
  v = lc_(v);
  if (v === 'left') return 'Left';
  return ['yes', 'y', 'true', '1', 'x', 'in'].indexOf(v) >= 0 ? 'Yes' : 'No';
}
function employees_() {
  return readTab_('Employees').map(function (r) { return { name: String(r[0]).trim(), email: lc_(r[1]), dept: String(r[2]).trim(), active: activeOf_(r[3]), code: String(r[4] || '').trim(), pw: String(r[5] || '').trim() }; });
}
/** Writes the list. Everyone keeps their password; anyone without one gets a new random one. */
function writeEmployees_(list) {
  var old = {}; readTab_('Employees').forEach(function (r) { if (r[5]) old[lc_(r[1])] = String(r[5]).trim(); });
  writeTab_('Employees', list.map(function (e) { return [e.name, e.email, e.dept || '', e.active || 'No', e.code || '', e.pw || old[lc_(e.email)] || empPassword_()]; }));
}
/** A random employee password: 8 letters and digits, none that look alike (no O/0, I/1/L). */
function empPassword_() {
  var A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', b = randomBytes_(8), out = '';
  for (var i = 0; i < 8; i++) out += A[(b[i] & 255) % A.length];
  return out;
}
/** Fill blank passwords. Returns how many were made. Call inside withLock_. */
function fillPasswords_() {
  var list = employees_(), n = list.filter(function (e) { return !e.pw; }).length;
  if (n) writeEmployees_(list);
  return n;
}
/** Run from the script editor: gives everyone in Employees without a password a random one (Password column). */
function makePasswords() {
  var n = withLock_(fillPasswords_);
  var msg = n ? 'Made a password for ' + n + ' people (Employees > Password).' : 'Everyone already has a password.';
  console.log(msg); return msg;
}
function inDraw_() { return employees_().filter(function (e) { return e.active === 'Yes'; }); }
function statusRows_() { return readTab_('Status'); }
function statusOf_(rows, email) { for (var i = 0; i < rows.length; i++) if (lc_(rows[i][0]) === email) return rows[i]; return null; }
function drawRows_() { return readTab_('Draw'); }
/** The e-mails are out once HR has sent from the current draw (a cleared Draw tab, e.g. next year's copy, means not sent). */
function isSent_() { return !!settings_()['Sent at'] && drawRows_().length > 0; }

/* ------------------------------------------------------------------ HR: read */
function hrOverview_() {
  var s = settings_(), emps = employees_(), st = statusRows_(), wishes = readTab_('Wishes'), gifts = readTab_('Gifts');
  var msgs = readTab_('Messages'), checks = checkRows_(emps);
  var byEmail = {}; st.forEach(function (r) { byEmail[lc_(r[0])] = r; });
  var wishSet = {}; wishes.forEach(function (r) { wishSet[lc_(r[0])] = 1; }); // "Nothing special" counts as done
  var stages = [0, 0, 0, 0]; gifts.forEach(function (g) { var k = STAGES.indexOf(g[1]); if (k >= 0) stages[k]++; });
  var drawn = drawRows_().length;
  var people = emps.map(function (e, i) {
    var r = byEmail[e.email] || [];
    return {
      name: e.name, email: e.email, dept: e.dept, code: e.code, active: e.active, issues: checks[i],
      sent: r[2] || '', opened: r[3] || '', revealed: r[4] || '', reminders: Number(r[5] || 0),
      bounced: r[6] || '', wish: !!wishSet[e.email], inDraw: !!r[1]
    };
  });
  var reported = msgs.filter(function (m) { return m[5]; }).map(function (m) {
    var t = ''; try { t = dec_(m[3]); } catch (x) { t = '(unreadable)'; }
    return { id: m[0], from: m[2] === 'santa' ? 'A Secret Santa' : 'A giftee', text: t, at: m[4], reportedAt: m[5] };
  });
  return {
    settings: publicSettings_(s), drawAt: s['Draw at'] || '', sentAt: s['Sent at'] || '',
    people: people, drawn: drawn, stages: stages, messages: msgs.length, reported: reported,
    wrongOpens: st.reduce(function (a, r) { return a + Number(r[7] || 0); }, 0),
    hrAccounts: String(s['HR accounts'] || '')
  };
}

/* ---------------------------------------------------------------- HR: list */
function hrSaveEmployees_(email, d) {
  return withLock_(function () {
    var act = d.inRoster === false ? 'No' : 'Yes';
    var rows = (d.rows || []).map(function (r) { return { name: String(r.name || '').trim(), email: lc_(r.email), dept: String(r.dept || '').trim(), active: act, code: String(r.code || '').trim() }; });
    if (!rows.length) throw err_('invalid', 'No rows to save.');
    if (rows.length > 2000) throw err_('invalid', 'Too many rows (2,000 at most).');
    var issues = checkRows_(rows), bad = [];
    issues.forEach(function (x, i) { if (x.length) bad.push({ row: i + 1, issues: x }); });
    if (bad.length) return { saved: false, bad: bad };
    var sent = isSent_();
    if (sent) throw err_('locked', 'The e-mails are already out. Use "Add a late joiner" or "Leaves" instead.');
    var mode = d.mode === 'add' ? 'add' : 'replace';
    var list = mode === 'add' ? employees_() : [];
    var have = {}; list.forEach(function (e) { have[e.email] = 1; });
    var added = 0, skipped = 0;
    rows.forEach(function (r) { if (have[r.email]) { skipped++; return; } have[r.email] = 1; list.push(r); added++; });
    writeEmployees_(list);
    var cleared = clearDrawIfAny_();
    return { saved: true, added: added, skipped: skipped, total: list.length, drawCleared: cleared };
  });
}
function hrSetActive_(email, d) { return hrSetRoster_(email, { emails: [d.email], active: d.active }); }
/** HR picks the roster: put the given people in (active: true) or take them out (active: false). */
function hrSetRoster_(email, d) {
  return withLock_(function () {
    if (isSent_()) throw err_('locked', 'The e-mails are already out. Use "Add a late joiner" or "Leaves" instead.');
    var want = {}, n = 0;
    (d.emails || []).forEach(function (e) { want[lc_(e)] = 1; n++; });
    if (!n) throw err_('invalid', 'Choose at least one person.');
    var list = employees_(), to = d.active ? 'Yes' : 'No', changed = 0, found = 0;
    list.forEach(function (e) {
      if (!want[e.email] || e.active === 'Left') return;
      found++;
      if (e.active !== to) { e.active = to; changed++; }
    });
    if (!found) throw err_('not_found', 'No such person.');
    if (!changed) return { changed: 0, drawCleared: false, inRoster: inDraw_().length };
    writeEmployees_(list);
    return { changed: changed, drawCleared: clearDrawIfAny_(), inRoster: list.filter(function (e) { return e.active === 'Yes'; }).length };
  });
}
function clearDrawIfAny_() {
  if (!drawRows_().length) return false;
  ['Draw', 'Status', 'Gifts', 'Messages'].forEach(function (t) { writeTab_(t, []); });
  setSetting_('Draw at', '');
  setSetting_('Sent at', '');
  return true;
}
function hrSaveSettings_(email, d) {
  return withLock_(function () {
    var rows = readTab_('Settings'), v = d.values || {};
    if (v['Budget'] != null && !/^\d{1,7}$/.test(String(v['Budget']).trim())) throw err_('invalid', 'Budget must be a whole number.');
    ['Gift day', 'Reveal from'].forEach(function (k) {
      if (v[k] && !/^\d{4}-\d{2}-\d{2}$/.test(String(v[k]))) throw err_('invalid', k + ' must be a date.');
    });
    if (v['App URL'] && !/^https:\/\/[^\s]+$/.test(String(v['App URL'])) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(String(v['App URL']))) throw err_('invalid', 'App URL must start with https://');
    if (v['HR accounts'] != null) {
      // who may open the dashboard: the developer adds the first HR here; HR can add colleagues but not remove themselves
      var dev = lc_(prop_('DEVELOPER')), seen = {}, list = [];
      String(v['HR accounts']).split(/[,;\s]+/).map(lc_).filter(String).forEach(function (e) {
        if (!EMAIL_RE.test(e)) throw err_('invalid', '"' + e + '" in HR accounts is not a valid e-mail.');
        if (!seen[e]) { seen[e] = 1; list.push(e); }
      });
      if (list.length > 10) throw err_('invalid', 'At most 10 HR accounts.');
      if (email !== dev && !seen[email]) throw err_('invalid', 'You cannot remove your own HR access.');
      var hitHr = false;
      rows.forEach(function (r) { if (r[0] === 'HR accounts') { r[1] = list.join(', '); hitHr = true; } });
      if (!hitHr) rows.push(['HR accounts', list.join(', ')]);
      var newHr = true;
    }
    HR_EDITABLE.forEach(function (k) {
      if (v[k] == null) return;
      var val = String(v[k]).slice(0, LONG_SETTINGS[k] || 200), hit = false;
      rows.forEach(function (r) { if (r[0] === k) { r[1] = val; hit = true; } });
      if (!hit) rows.push([k, val]);
    });
    writeTab_('Settings', rows);
    var mailed = newHr ? mailFirstPasswords_() : [];
    return { settings: publicSettings_(settings_()), passwordsSent: mailed };
  });
}

/* ---------------------------------------------------------------- HR: draw */
function hrDraw_() {
  return withLock_(function () {
    if (isSent_()) throw err_('locked', 'The e-mails are already out. The draw cannot be run again.');
    var people = inDraw_(), issues = checkRows_(people);
    if (issues.some(function (x) { return x.length; })) throw err_('invalid', 'Fix the flagged people in the roster first.');
    if (people.length < 3) throw err_('invalid', 'Pick at least 3 people for the roster.');
    fillPasswords_();
    var order = orderByDept_(people), n = order.length;
    var rows = [], status = [];
    for (var i = 0; i < n; i++) {
      var g = order[i], t = order[(i + 1) % n], code = linkCode_();
      rows.push([code, hid_(g.email), hid_(t.email), enc_(g.email), enc_(t.email)]);
      status.push([g.email, code, '', '', '', '0', '', '0', '0']);
    }
    verifyLoop_(rows, people, true);
    writeTab_('Draw', rows);
    writeTab_('Status', status);
    writeTab_('Gifts', []);
    writeTab_('Messages', []);
    setSetting_('Draw at', now_());
    setSetting_('Sent at', '');
    return { drawn: n };
  });
}
/** Which group a person counts in for the department rule. A blank department is a group of its own (one person). */
function deptKey_(p) { var d = lc_(p.dept).replace(/\s+/g, ' '); return d ? 'd:' + d : 'p:' + lc_(p.email); }
/**
 * Order the people into a loop (each buys for the next, the last for the first) where nobody buys for someone
 * in their own department. Possible only if no department has more than half of everyone; otherwise HR is told.
 */
function orderByDept_(people) {
  var n = people.length, size = {}, names = {};
  people.forEach(function (p) { var k = deptKey_(p); size[k] = (size[k] || 0) + 1; names[k] = String(p.dept || '').trim(); });
  Object.keys(size).forEach(function (k) {
    if (size[k] * 2 > n) throw err_('invalid', 'Too many people from ' + (names[k] || 'one department') + ' (' + size[k] + ' of ' + n + '): nobody may buy for their own department, so at most half may be from one department. Pick more people from other departments.');
  });
  for (var attempt = 0; attempt < 500; attempt++) {
    var left = {};
    shuffle_(people).forEach(function (p) { var k = deptKey_(p); (left[k] = left[k] || []).push(p); });
    var seq = [], prev = '', first = '', ok = true;
    for (var step = 0; step < n; step++) {
      var rem = n - step, keys = Object.keys(left).filter(function (k) { return left[k].length && k !== prev; });
      if (!keys.length) { ok = false; break; }
      // a department that fills half of what is left must go now, or it can no longer be kept apart
      var must = keys.filter(function (k) { return left[k].length * 2 >= rem; });
      var pool = must.length ? must : keys, total = 0, pick = pool[0];
      pool.forEach(function (k) { total += left[k].length; });
      var r = randInt_(total);
      for (var i = 0; i < pool.length; i++) { r -= left[pool[i]].length; if (r < 0) { pick = pool[i]; break; } }
      seq.push(left[pick].pop());
      prev = pick; if (!step) first = pick;
    }
    if (ok && (n < 2 || prev !== first)) return seq;
  }
  throw err_('invalid', 'Could not keep departments apart. Pick more people from other departments and try again.');
}
/** Re-check the saved pairs: one closed loop through everyone, nobody gets themselves (nor, for a new draw, their own department). */
function verifyLoop_(rows, people, sameDeptCheck) {
  var next = {}, n = rows.length, keyOf = {};
  if (people) people.forEach(function (p) { keyOf[lc_(p.email)] = deptKey_(p); });
  rows.forEach(function (r) {
    var g = dec_(r[3]), t = dec_(r[4]);
    if (g === t) throw err_('server', 'Draw check failed (self).');
    if (sameDeptCheck && keyOf[g] === keyOf[t]) throw err_('server', 'Draw check failed (same department).');
    if (next[g]) throw err_('server', 'Draw check failed (giver twice).');
    next[g] = t;
  });
  if (people && people.length !== n) throw err_('server', 'Draw check failed (count).');
  var start = Object.keys(next)[0], cur = start, steps = 0;
  do { cur = next[cur]; steps++; if (!cur) throw err_('server', 'Draw check failed (gap).'); } while (cur !== start && steps <= n);
  if (steps !== n) throw err_('server', 'Draw check failed (more than one loop).');
}
function hrClearDraw_() {
  return withLock_(function () {
    if (isSent_()) throw err_('locked', 'The e-mails are already out. The draw cannot be cleared.');
    return { cleared: clearDrawIfAny_() };
  });
}

/* ---------------------------------------------------------------- HR: mail */
function hrSendList_(email, d) {
  var st = statusRows_(), emps = employees_(), names = {};
  if (!st.length) throw err_('invalid', 'Run the draw first.');
  emps.forEach(function (e) { names[e.email] = e.name; });
  var want = d.which || 'unsent', only = (d.emails || []).map(lc_);
  var list = st.filter(function (r) {
    if (only.length) return only.indexOf(lc_(r[0])) >= 0;
    if (want === 'all') return true;
    if (want === 'remind') return r[2] && !r[6] && !r[4]; // sent, not bounced, not revealed
    return !r[2]; // unsent
  }).map(function (r) { return { email: lc_(r[0]), name: names[lc_(r[0])] || '', code: r[1] }; });
  return { recipients: list, settings: publicSettings_(settings_()) };
}
function hrMarkSent_(email, d) {
  return withLock_(function () {
    var st = statusRows_(), sent = (d.sent || []).map(lc_), remind = !!d.reminder, t = now_();
    st.forEach(function (r) {
      if (sent.indexOf(lc_(r[0])) < 0) return;
      if (remind) r[5] = String(Number(r[5] || 0) + 1);
      else { r[2] = t; r[6] = ''; }
    });
    writeTab_('Status', st);
    if (!remind && !settings_()['Sent at'] && sent.length) setSetting_('Sent at', t);
    return { marked: sent.length };
  });
}
function hrMarkBounced_(email, d) {
  return withLock_(function () {
    var st = statusRows_(), target = lc_(d.email), hit = statusOf_(st, target);
    if (!hit) throw err_('not_found', 'No such person in the draw.');
    hit[6] = d.bounced === false ? '' : now_();
    writeTab_('Status', st);
    return {};
  });
}
/** Correct a wrong e-mail address everywhere (list, status, wishes, the encrypted pairs, gifts and chat threads). */
function hrFixEmail_(email, d) {
  return withLock_(function () {
    var from = lc_(d.from), to = lc_(d.to);
    if (!EMAIL_RE.test(to)) throw err_('invalid', 'Not a valid e-mail.');
    var emps = employees_();
    if (emps.some(function (e) { return e.email === to; })) throw err_('invalid', 'That e-mail is already on the list.');
    var hit = emps.filter(function (e) { return e.email === from; })[0];
    if (!hit) throw err_('not_found', 'No such person.');
    hit.email = to; writeEmployees_(emps);
    var st = statusRows_(); st.forEach(function (r) { if (lc_(r[0]) === from) { r[0] = to; r[6] = ''; } }); writeTab_('Status', st);
    var w = readTab_('Wishes'); w.forEach(function (r) { if (lc_(r[0]) === from) r[0] = to; }); writeTab_('Wishes', w);
    var dr = drawRows_();
    if (dr.length) {
      var oldThreads = {}, hf = hid_(from), ht = hid_(to);
      dr.forEach(function (r) {
        var g = dec_(r[3]), t = dec_(r[4]);
        if (g !== from && t !== from) return;
        var ng = g === from ? to : g, nt = t === from ? to : t;
        oldThreads[threadId_(g, t)] = threadId_(ng, nt);
        r[1] = hid_(ng); r[2] = hid_(nt); r[3] = enc_(ng); r[4] = enc_(nt);
      });
      writeTab_('Draw', dr);
      var gifts = readTab_('Gifts'); gifts.forEach(function (r) { if (r[0] === hf) r[0] = ht; }); writeTab_('Gifts', gifts);
      var msgs = readTab_('Messages'); msgs.forEach(function (m) { if (oldThreads[m[1]]) m[1] = oldThreads[m[1]]; }); writeTab_('Messages', msgs);
    }
    var code = (statusOf_(statusRows_(), to) || [])[1] || '';
    return { email: to, name: hit.name, code: code };
  });
}

/* ------------------------------------------- HR: changes after the e-mails are out */
function hrAddLate_(email, d) {
  return withLock_(function () {
    if (!isSent_()) throw err_('invalid', 'The e-mails are not out yet. Add them to the list and run the draw again.');
    var p = { name: String(d.name || '').trim(), email: lc_(d.email), dept: String(d.dept || '').trim(), active: 'Yes', code: String(d.code || '').trim() };
    var emps = employees_();
    // someone already on the list but not picked (or who left earlier) joins late: reuse their row
    var had = emps.filter(function (e) { return e.email === p.email; })[0];
    if (had && (had.active === 'Yes' || statusOf_(statusRows_(), p.email))) throw err_('invalid', 'Already in the draw.');
    if (had) { p.name = p.name || had.name; p.dept = p.dept || had.dept; p.code = p.code || had.code; emps = emps.filter(function (e) { return e !== had; }); }
    var issues = checkRows_(emps.concat([p])).pop();
    if (issues.length) throw err_('invalid', issues.join(', '));
    // slot the newcomer between two people from other departments, if there is such a place
    var dr = drawRows_(), keyOf = {}, pk = deptKey_(p), fits = [];
    emps.forEach(function (e) { keyOf[e.email] = deptKey_(e); });
    dr.forEach(function (r, i) { if (keyOf[dec_(r[3])] !== pk && keyOf[dec_(r[4])] !== pk) fits.push(i); });
    var k = fits.length ? fits[randInt_(fits.length)] : randInt_(dr.length), row = dr[k];
    var santa = dec_(row[3]), oldGiftee = dec_(row[4]);
    // santa -> newcomer -> oldGiftee
    row[2] = hid_(p.email); row[4] = enc_(p.email);
    var code = linkCode_();
    dr.splice(k + 1, 0, [code, hid_(p.email), hid_(oldGiftee), enc_(p.email), enc_(oldGiftee)]);
    verifyLoop_(dr);
    emps.push(p); writeEmployees_(emps);
    writeTab_('Draw', dr);
    var st = statusRows_(); st.push([p.email, code, '', '', '', '0', '', '0', '0']);
    var ss = statusOf_(st, santa); if (ss) ss[4] = '';
    writeTab_('Status', st);
    resetGift_(santa);
    notifyChange_(santa, ss ? ss[1] : '');
    return { email: p.email, name: p.name, code: code, santaNotified: true };
  });
}
function hrLeave_(email, d) {
  return withLock_(function () {
    var who = lc_(d.email), emps = employees_(), e = emps.filter(function (x) { return x.email === who; })[0];
    if (!e) throw err_('not_found', 'No such person.');
    var dr = drawRows_();
    if (!isSent_()) { e.active = 'Left'; writeEmployees_(emps); return { drawCleared: clearDrawIfAny_() }; }
    if (dr.length <= 3) throw err_('invalid', 'That would leave fewer than 3 people in the draw.');
    var mine = -1, santaRow = -1;
    dr.forEach(function (r, i) { if (dec_(r[3]) === who) mine = i; if (dec_(r[4]) === who) santaRow = i; });
    if (mine < 0 || santaRow < 0) throw err_('not_found', 'Not in the draw.');
    var santa = dec_(dr[santaRow][3]), myGiftee = dec_(dr[mine][4]);
    dr[santaRow][2] = hid_(myGiftee); dr[santaRow][4] = enc_(myGiftee);
    dr.splice(mine, 1);
    verifyLoop_(dr);
    writeTab_('Draw', dr);
    e.active = 'Left'; writeEmployees_(emps);
    var st = statusRows_().filter(function (r) { return lc_(r[0]) !== who; });
    var ss = statusOf_(st, santa); if (ss) ss[4] = '';
    writeTab_('Status', st);
    writeTab_('Gifts', readTab_('Gifts').filter(function (g) { return g[0] !== hid_(who); }));
    resetGift_(santa);
    notifyChange_(santa, ss ? ss[1] : '');
    return { santaNotified: true };
  });
}
function resetGift_(giverEmail) {
  var gifts = readTab_('Gifts'), h = hid_(giverEmail);
  writeTab_('Gifts', gifts.filter(function (g) { return g[0] !== h; }));
}
/** The change notice goes from the script (the sheet owner's account), never through HR, so HR never learns whose person changed. */
function notifyChange_(santaEmail, code) {
  if (smtp_()) { // queued encrypted; the sending service picks it up. HR's screen only ever sees a count.
    var box = outbox_();
    box.push({ id: Utilities.getUuid(), to: enc_(santaEmail), code: code, at: now_() });
    PropertiesService.getScriptProperties().setProperty('OUTBOX', JSON.stringify(box));
    return;
  }
  var s = publicSettings_(settings_()), me = employees_().filter(function (e) { return e.email === lc_(santaEmail); })[0];
  var m = renderMail_('change', s, { email: santaEmail, name: '', code: code, pw: me ? me.pw : '' });
  MailApp.sendEmail({ to: santaEmail, subject: m.subject, body: m.text, htmlBody: m.html, name: s.event });
}
function outbox_() { try { return JSON.parse(prop_('OUTBOX') || '[]'); } catch (x) { return []; } }

/* ------------------------------------------------------------- e-mail: account and wording */
/** The SMTP account HR set up. Stored in Script Properties (never in the sheet), the password encrypted. */
function smtp_() { try { var o = JSON.parse(prop_('SMTP') || 'null'); return o && o.host && o.user && o.pass ? o : null; } catch (x) { return null; } }
function smtpPublic_() {
  var o = null; try { o = JSON.parse(prop_('SMTP') || 'null'); } catch (x) {}
  o = o || {};
  return { host: o.host || '', port: o.port || '', security: o.security || 'starttls', user: o.user || '', fromName: o.fromName || '', replyTo: o.replyTo || '',
    passSet: !!o.pass, updatedAt: o.updatedAt || '', updatedBy: o.updatedBy || '', testedAt: o.testedAt || '', testError: o.testError || '', ready: !!(o.host && o.user && o.pass) };
}
function hrSaveMail_(email, d) {
  return withLock_(function () {
    var old = {}; try { old = JSON.parse(prop_('SMTP') || '{}') || {}; } catch (x) {}
    var host = lc_(d.host), port = Number(d.port), sec = String(d.security || 'starttls'), user = lc_(d.user);
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) throw err_('invalid', 'Server must look like smtp.gmail.com');
    if (!(port > 0 && port < 65536 && port === Math.floor(port))) throw err_('invalid', 'Port must be a number such as 587.');
    if (['starttls', 'ssl', 'none'].indexOf(sec) < 0) throw err_('invalid', 'Choose the security type.');
    if (!EMAIL_RE.test(user)) throw err_('invalid', 'The e-mail ID is not valid.');
    var reply = lc_(d.replyTo);
    if (reply && !EMAIL_RE.test(reply)) throw err_('invalid', 'The reply-to address is not valid.');
    var pass = d.pass ? enc_(String(d.pass).replace(/\s+/g, host === 'smtp.gmail.com' ? '' : ' ').trim()) : (old.user === user && old.host === host ? old.pass : '');
    if (!pass) throw err_('invalid', 'Enter the password for this e-mail ID.');
    var o = { host: host, port: port, security: sec, user: user, pass: pass, fromName: String(d.fromName || '').trim().slice(0, 60), replyTo: reply,
      updatedAt: now_(), updatedBy: email, testedAt: '', testError: '' };
    PropertiesService.getScriptProperties().setProperty('SMTP', JSON.stringify(o));
    return { smtp: smtpPublic_() };
  });
}
function samplePerson_() {
  var p = inDraw_()[0] || employees_()[0] || { name: 'Your colleague', email: 'name@company.com', code: 'B0000' };
  return { name: p.name, email: p.email, code: 'sample-link', pw: p.pw || 'K7PQ3XM9' };
}
function samples_(s) {
  var p = samplePerson_();
  return { invite: renderMail_('invite', s, p), remind: renderMail_('remind', s, p), change: renderMail_('change', s, p) };
}
function hrMailInfo_() {
  var s = publicSettings_(settings_());
  return { smtp: smtpPublic_(), settings: s, samples: samples_(s), queued: outbox_().length };
}
/** Preview the e-mails with wording HR is still typing (nothing is saved). */
function hrMailPreview_(email, d) {
  var raw = settings_(), v = d.values || {};
  ['E-mail subject', 'Reminder subject', 'E-mail message', 'E-mail sign-off', 'Event name'].forEach(function (k) { if (v[k] != null) raw[k] = String(v[k]).slice(0, LONG_SETTINGS[k] || 200); });
  return { samples: samples_(publicSettings_(raw)) };
}

function escH_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function niceDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  return Number(m[3]) + ' ' + ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(m[2]) - 1] + ' ' + m[1];
}
/**
 * The three e-mails. kind: invite (first e-mail), remind (not revealed yet), change (their person changed).
 * Each holds: greeting, HR's own message, the personal link button, the sign-in note, the event facts, the sign-off.
 * It never holds who buys for whom.
 */
function renderMail_(kind, s, person) {
  var link = String(s.appUrl || '').replace(/\/$/, '') + '/s/' + person.code;
  var first = String(person.name || '').trim().split(/\s+/)[0] || 'there';
  first = first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  var ev = s.event || 'Secret Santa';
  var subject = kind === 'remind' ? (s.remindSubject || 'Reminder: your Secret Santa is waiting')
    : kind === 'change' ? ev + ': your person has changed' : (s.subject || 'Your Secret Santa is waiting');
  var title = kind === 'remind' ? 'Your person is still waiting' : kind === 'change' ? 'Your person has changed' : 'Your Secret Santa is waiting';
  var lead = kind === 'remind' ? 'You have not opened your Secret Santa page yet. Your person is waiting!'
    : kind === 'change' ? 'Someone joined or left ' + ev + ', so the person you are Secret Santa for has changed. Your link stays the same.'
    : 'You are part of ' + ev + '! Someone has been picked for you to surprise with a small gift.';
  var note = kind === 'invite' ? String(s.message || '').trim() : '';
  var facts = [
    s.budget ? 'Budget: ' + (s.currency || '') + s.budget : '',
    s.giftDay ? 'Gift day: ' + niceDate_(s.giftDay) : '',
    s.where ? 'Where: ' + s.where : '',
    s.revealFrom ? 'Your gift box opens on ' + niceDate_(s.revealFrom) : ''
  ].filter(String);
  var sign = s.signOff || 'HR Team';
  var text = 'Hi ' + first + ',\n\n' + lead + '\n\n' + (note ? note + '\n\n' : '') +
    'Open your personal page to find out who:\n' + link + '\n\n' +
    'Your password: ' + (person.pw || '') + '\n' +
    'The link and password are only for you, so please do not forward this e-mail.\n\n' +
    (facts.length ? facts.join('\n') + '\n\n' : '') + 'Keep it a secret!\n' + sign;
  var html = '<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1d2731">' +
    '<div style="background:#0e2233;color:#fff;text-align:center;padding:22px 14px;border-radius:14px 14px 0 0;border-bottom:4px solid #d23a5a">' +
    '<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#f4b740;font-weight:700">' + escH_(ev) + '</div>' +
    '<div style="font-family:Georgia,serif;font-size:24px;font-weight:700;margin-top:6px">' + title + '</div></div>' +
    '<div style="background:#fff;padding:20px 22px;border:1px solid #ece4d8;border-top:0;border-radius:0 0 14px 14px">' +
    '<p style="margin:0 0 12px">Hi ' + escH_(first) + ',</p><p style="margin:0 0 16px">' + escH_(lead) + '</p>' +
    (note ? '<p style="margin:0 0 16px;white-space:pre-line">' + escH_(note) + '</p>' : '') +
    '<p style="text-align:center;margin:20px 0"><a href="' + escH_(link) + '" style="background:#d23a5a;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:11px;display:inline-block">Open my Secret Santa page</a></p>' +
    '<p style="text-align:center;margin:0 0 14px;font-size:14px">Your password: <b style="font-family:Consolas,monospace;font-size:16px;letter-spacing:.06em;background:#fbf7f1;padding:3px 8px;border-radius:6px">' + escH_(person.pw || '') + '</b></p>' +
    '<p style="font-size:13px;color:#667482;margin:0 0 14px">The link and password are only for you, so please do not forward this e-mail.</p>' +
    (facts.length ? '<div style="background:#fbf7f1;border-radius:10px;padding:10px 14px;font-size:13px">' + facts.map(escH_).join('<br>') + '</div>' : '') +
    '<p style="margin:16px 0 0;white-space:pre-line">Keep it a secret!\n' + escH_(sign) + '</p></div></div>';
  return { to: person.email, subject: subject, text: text, html: html };
}

/* ------------------------------------------------- e-mail: the Vercel sending service */
/**
 * What the sending service should send now. kind: invite | remind | test | flush.
 * Always includes the queued change notices, so they leave through the same account without HR seeing who gets them.
 */
function relayJob_(email, d) {
  var smtp = smtp_();
  if (!smtp) throw err_('setup', 'Set up the e-mail account first (E-mail setup).');
  var s = publicSettings_(settings_()), kind = d.kind || 'invite', out = [];
  if (!s.appUrl) throw err_('setup', 'Set the App address in Settings first.');
  if (kind === 'test') {
    out.push(Object.assign(renderMail_('invite', s, { name: 'Test', email: email, code: 'test-only', pw: 'TEST2345' }), { key: email, subject: '[Test] ' + (s.subject || 'Your Secret Santa is waiting') }));
  } else if (kind === 'invite' || kind === 'remind') {
    if (employees_().some(function (e) { return e.active === 'Yes' && !e.pw; })) withLock_(fillPasswords_);
    var names = {}, codes = {}; employees_().forEach(function (e) { names[e.email] = e.name; codes[e.email] = e.pw; });
    var want = {}; (d.emails || []).forEach(function (e) { want[lc_(e)] = 1; });
    statusRows_().forEach(function (r) {
      var em = lc_(r[0]);
      if (!want[em]) return;
      if (kind === 'remind' && (!r[2] || r[6] || r[4])) return; // only sent, not bounced, not revealed
      out.push(Object.assign(renderMail_(kind, s, { name: names[em] || '', email: em, code: r[1], pw: codes[em] }), { key: em }));
    });
  } else if (kind !== 'flush') throw err_('invalid', 'Unknown kind.');
  var empCodes = {}; employees_().forEach(function (e) { empCodes[e.email] = e.pw; });
  var notices = outbox_().map(function (n) {
    var to = ''; try { to = dec_(n.to); } catch (x) { return null; }
    return Object.assign(renderMail_('change', s, { name: '', email: to, code: n.code, pw: empCodes[to] }), { key: 'notice:' + n.id });
  }).filter(Boolean);
  var pass = dec_(smtp.pass);
  return {
    smtp: { host: smtp.host, port: smtp.port, security: smtp.security, user: smtp.user, pass: pass, fromName: smtp.fromName || s.event, replyTo: smtp.replyTo || '' },
    messages: out, notices: notices
  };
}
/** The sending service reports back: who got it, whose address failed, which notices went, and the test result. */
function relayDone_(email, d) {
  return withLock_(function () {
    var kind = d.kind, sent = (d.sent || []).map(lc_), failed = (d.failed || []).map(function (f) { return lc_(f.email); });
    if ((kind === 'invite' || kind === 'remind') && (sent.length || failed.length)) {
      var st = statusRows_(), t = now_();
      st.forEach(function (r) {
        var em = lc_(r[0]);
        if (sent.indexOf(em) >= 0) { if (kind === 'remind') r[5] = String(Number(r[5] || 0) + 1); else { r[2] = t; r[6] = ''; } }
        else if (failed.indexOf(em) >= 0) r[6] = t;
      });
      writeTab_('Status', st);
      if (kind === 'invite' && sent.length && !settings_()['Sent at']) setSetting_('Sent at', t);
    }
    var gone = {}; (d.notices || []).forEach(function (k) { gone[String(k).replace(/^notice:/, '')] = 1; });
    if (Object.keys(gone).length) PropertiesService.getScriptProperties().setProperty('OUTBOX', JSON.stringify(outbox_().filter(function (n) { return !gone[n.id]; })));
    if (kind === 'test' || d.accountError) {
      var o = JSON.parse(prop_('SMTP') || '{}');
      o.testedAt = d.accountError ? '' : now_(); o.testError = String(d.accountError || '').slice(0, 200);
      PropertiesService.getScriptProperties().setProperty('SMTP', JSON.stringify(o));
    }
    return { marked: sent.length, failed: failed.length };
  });
}

/* ------------------------------------------------------------- employee page */
function myStatus_(email, code) {
  var st = statusRows_(), row = null, idx = -1;
  for (var i = 0; i < st.length; i++) if (st[i][1] === code) { row = st[i]; idx = i; }
  if (!row) throw err_('not_found', 'This link is not active. It may be from an old draw.');
  if (lc_(row[0]) !== email) {
    row[7] = String(Number(row[7] || 0) + 1);
    writeTab_('Status', st);
    throw err_('not_for_you', 'This link was sent to someone else, so nothing is shown.');
  }
  return { rows: st, row: row, idx: idx };
}
function myPair_(email) {
  var h = hid_(email), dr = drawRows_(), giftee = '', santa = '';
  dr.forEach(function (r) { if (r[1] === h) giftee = dec_(r[4]); if (r[2] === h) santa = dec_(r[3]); });
  return { giftee: giftee, santa: santa };
}
function wishOf_(email) {
  var r = readTab_('Wishes').filter(function (w) { return lc_(w[0]) === email; })[0];
  // a saved row with nothing in it means they chose "Nothing special"; no row means not answered yet
  if (!r) return { likes: [], avoid: [], note: '', done: false, nothing: false };
  return { likes: split_(r[1]), avoid: split_(r[2]), note: r[3], done: true, nothing: !r[1] && !r[2] && !r[3] };
}
function split_(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(String); }
function dayStr_(d) { return Utilities.formatDate(d || new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
function isGiftDay_(s) { return !!s.giftDay && dayStr_() >= s.giftDay; }
function revealOpen_(s) { return !s.revealFrom || dayStr_() >= s.revealFrom; }

function mePage_(email, d) {
  return withLock_(function () { return pageData_(email, d); });
}
function pageData_(email, d) {
  {
    var m = myStatus_(email, String(d.code || ''));
    var s = publicSettings_(settings_()), emps = employees_(), byEmail = {};
    emps.forEach(function (e) { byEmail[e.email] = e; });
    if (!m.row[3]) { m.row[3] = now_(); writeTab_('Status', m.rows); }
    var pair = myPair_(email), revealed = !!m.row[4], giftDay = isGiftDay_(s);
    var out = {
      me: { name: (byEmail[email] || {}).name || '', email: email },
      settings: s, giftDay: giftDay, revealOpen: revealOpen_(s), revealed: revealed,
      wish: wishOf_(email), catalogue: { likes: LIKES, avoid: AVOID }, stages: STAGES
    };
    var gh = hid_(email), gift = readTab_('Gifts').filter(function (g) { return g[0] === gh; })[0];
    out.gift = { stage: gift ? Math.max(0, STAGES.indexOf(gift[1])) : 0, saved: gift ? split_(gift[2]).map(function (x) { return x.replace(/;/g, ','); }) : [] };
    if (revealed && pair.giftee) {
      var g = byEmail[pair.giftee] || {};
      out.giftee = { name: g.name || '', dept: g.dept || '', wish: wishOf_(pair.giftee) };
    } else if (revealOpen_(s) && out.wish.done && pair.giftee) {
      // the name is sent only so the reveal animation can play, and only after their own wish list is in
      out.giftee = { name: (byEmail[pair.giftee] || {}).name || '', dept: (byEmail[pair.giftee] || {}).dept || '', wish: null };
    }
    if (s.chat) out.chat = threads_(email, pair, revealed);
    var guesses = parseInt(m.row[8] || '0', 10) || 0;
    if (giftDay && s.showSanta) {
      out.guess = { used: guesses, max: MAX_GUESSES, options: emps.filter(function (e) { return e.active === 'Yes' && e.email !== email; }).map(function (e) { return e.name; }).sort() };
      if (guesses >= MAX_GUESSES || String(m.row[8]).indexOf('ok') >= 0) out.guess.santa = (byEmail[pair.santa] || {}).name || '';
      out.guess.right = String(m.row[8]).indexOf('ok') >= 0;
    }
    return out;
  }
}
function threads_(email, pair, revealed) {
  var msgs = readTab_('Messages');
  function list(tid, mySide) {
    return msgs.filter(function (m) { return m[1] === tid; }).map(function (m) {
      var mine = m[2] === mySide;
      if (m[5] && !mine) return { id: m[0], mine: false, hidden: true, at: m[4] };
      var t = ''; try { t = dec_(m[3]); } catch (x) { t = '(unreadable)'; }
      return { id: m[0], mine: mine, text: t, at: m[4], reported: !!m[5] };
    });
  }
  return {
    person: revealed && pair.giftee ? list(threadId_(email, pair.giftee), 'santa') : null,
    santa: pair.santa ? list(threadId_(pair.santa, email), 'person') : []
  };
}
function meReveal_(email, d) {
  return withLock_(function () {
    var m = myStatus_(email, String(d.code || ''));
    if (!revealOpen_(publicSettings_(settings_()))) throw err_('locked', 'Not yet. Your person can be opened from the date in the e-mail.');
    if (!m.row[4]) {
      if (!wishOf_(email).done) throw err_('locked', 'First fill your wish list, or choose "Nothing special".');
      m.row[4] = now_(); writeTab_('Status', m.rows);
    }
    return pageData_(email, d);
  });
}
function meSaveWishes_(email, d) {
  return withLock_(function () {
    myStatus_(email, String(d.code || ''));
    var likes = (d.likes || []).filter(function (x) { return LIKES.indexOf(x) >= 0; });
    var avoid = (d.avoid || []).filter(function (x) { return AVOID.indexOf(x) >= 0; });
    var note = String(d.note || '').replace(/[\r\n]+/g, ' ').trim().slice(0, MAX_NOTE);
    if (d.nothing === true) { likes = []; avoid = []; note = ''; }
    else if (!likes.length && !avoid.length && !note) throw err_('invalid', 'Pick at least one wish, or choose "Nothing special".');
    var rows = readTab_('Wishes').filter(function (r) { return lc_(r[0]) !== email; });
    rows.push([email, likes.join(', '), avoid.join(', '), note, now_()]);
    writeTab_('Wishes', rows);
    return pageData_(email, d); // the whole page: saving the first time unlocks the gift box
  });
}
function giftRow_(email, fn) {
  var rows = readTab_('Gifts'), h = hid_(email), r = rows.filter(function (g) { return g[0] === h; })[0];
  if (!r) { r = [h, STAGES[0], '', '']; rows.push(r); }
  fn(r); r[3] = now_();
  writeTab_('Gifts', rows);
  return r;
}
function meSetStage_(email, d) {
  return withLock_(function () {
    myStatus_(email, String(d.code || ''));
    var k = Number(d.stage);
    if (!(k >= 0 && k < STAGES.length)) throw err_('invalid', 'Unknown stage.');
    giftRow_(email, function (r) { r[1] = STAGES[k]; });
    return { stage: k };
  });
}
function meSaveIdeas_(email, d) {
  return withLock_(function () {
    myStatus_(email, String(d.code || ''));
    var saved = (d.saved || []).slice(0, 12).map(function (x) { return String(x).replace(/,/g, ';').slice(0, 80); });
    giftRow_(email, function (r) { r[2] = saved.join(', '); });
    return {};
  });
}
function meSend_(email, d) {
  return withLock_(function () {
    var m = myStatus_(email, String(d.code || ''));
    var s = publicSettings_(settings_());
    if (!s.chat) throw err_('locked', 'Chat is off.');
    var text = String(d.text || '').replace(/\s+/g, ' ').trim();
    if (!text) throw err_('invalid', 'Type a message first.');
    if (text.length > MAX_MSG) throw err_('invalid', 'Keep it under ' + MAX_MSG + ' characters.');
    var pair = myPair_(email), tid, side;
    if (d.to === 'person') {
      if (!m.row[4]) throw err_('locked', 'Reveal your person first.');
      tid = threadId_(email, pair.giftee); side = 'santa';
    } else if (d.to === 'santa') {
      tid = threadId_(pair.santa, email); side = 'person';
    } else throw err_('invalid', 'Unknown chat.');
    var rows = readTab_('Messages'), today = dayStr_();
    var mineToday = rows.filter(function (r) { return r[1] === tid && r[2] === side && String(r[4]).slice(0, 10) === today; }).length;
    if (mineToday >= 40) throw err_('limit', 'That is a lot of messages for one day. Try again tomorrow.');
    rows.push([hexOf_(randomBytes_(6)), tid, side, enc_(text), now_(), '']);
    writeTab_('Messages', rows);
    return { chat: threads_(email, pair, !!m.row[4]) };
  });
}
function meReport_(email, d) {
  return withLock_(function () {
    var m = myStatus_(email, String(d.code || ''));
    var pair = myPair_(email), rows = readTab_('Messages');
    var mine = [];
    if (pair.giftee && m.row[4]) mine.push([threadId_(email, pair.giftee), 'person']); // messages from my person
    if (pair.santa) mine.push([threadId_(pair.santa, email), 'santa']); // messages from my santa
    var hit = rows.filter(function (r) { return r[0] === d.id && mine.some(function (t) { return t[0] === r[1] && t[1] === r[2]; }); })[0];
    if (!hit) throw err_('not_found', 'Message not found.');
    hit[5] = now_();
    writeTab_('Messages', rows);
    return { chat: threads_(email, pair, !!m.row[4]) };
  });
}
function meGuess_(email, d) {
  return withLock_(function () {
    var m = myStatus_(email, String(d.code || ''));
    var s = publicSettings_(settings_());
    if (!isGiftDay_(s) || !s.showSanta) throw err_('locked', 'The guessing game opens on gift day.');
    var raw = String(m.row[8] || '0'), used = parseInt(raw, 10) || 0;
    if (raw.indexOf('ok') >= 0 || used >= MAX_GUESSES) throw err_('locked', 'No guesses left.');
    var pair = myPair_(email), santaName = ((employees_().filter(function (e) { return e.email === pair.santa; })[0]) || {}).name || '';
    var right = String(d.name || '').trim() === santaName;
    used++;
    m.row[8] = String(used) + (right ? 'ok' : '');
    writeTab_('Status', m.rows);
    var out = { right: right, used: used, max: MAX_GUESSES };
    if (right || used >= MAX_GUESSES) out.santa = santaName;
    return out;
  });
}
