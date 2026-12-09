// The sending service's logic, kept apart from Vercel so the tests and the dev server run the same code.
// Files starting with "_" in api/ are not routes on Vercel.
//
// Flow for one call (the HR screen sends at most a few people per call):
//   1. ask the guard script what to send (relay.job): it checks HR's Google sign-in AND the relay key,
//      then returns the SMTP account and the finished e-mails (plus any queued "your person changed" notices);
//   2. send them over SMTP;
//   3. report back (relay.done) so the sheet marks who got it and whose address failed.
// HR's browser never receives the SMTP password, nor whom a change notice went to.

/** Errors that mean the account or server is wrong, not one address: stop and mark nobody as bounced. */
const ACCOUNT_ERRORS = new Set(['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ETLS', 'ECONNREFUSED', 'ENOTFOUND', 'EPROTOCOL']);

export function accountProblem(e) {
  if (e && e.code === 'EAUTH') {
    return 'The mail server did not accept the e-mail ID and password. For Google Workspace or Gmail, use a 16-letter App Password, not the normal password.';
  }
  if (e && (e.code === 'EDNS' || e.code === 'ENOTFOUND')) return 'The mail server address was not found. Check the server name.';
  if (e && (e.code === 'ETIMEDOUT' || e.code === 'ECONNECTION' || e.code === 'ECONNREFUSED')) return 'Could not connect to the mail server. Check the server, port and security type.';
  if (e && e.code === 'ETLS') return 'The secure connection failed. Try port 587 with STARTTLS, or 465 with SSL.';
  return 'The mail server refused to send: ' + String((e && (e.response || e.message)) || 'unknown error').slice(0, 160);
}

/**
 * @param body {token, kind: 'invite'|'remind'|'test'|'flush', emails: string[]}
 * @param deps {guard(action, token, data) -> Promise<json>, transport(smtp) -> {sendMail, close}}
 */
export async function runSend(body, { guard, transport }) {
  const kind = String(body.kind || '');
  if (!['invite', 'remind', 'test', 'flush'].includes(kind)) return { ok: false, code: 'invalid', message: 'Unknown kind.' };
  const emails = Array.isArray(body.emails) ? body.emails.map(String).slice(0, 10) : [];
  const job = await guard('relay.job', body.token, { kind, emails });
  if (!job.ok) return job;

  const smtp = job.smtp;
  const from = { name: smtp.fromName || 'Secret Santa', address: smtp.user };
  let tx;
  try { tx = transport(smtp); } catch (e) { return { ok: false, code: 'smtp', message: accountProblem(e) }; }

  const sent = [], failed = [], notices = [];
  let accountError = '';
  const all = [...job.messages.map(m => ({ ...m, notice: false })), ...job.notices.map(m => ({ ...m, notice: true }))];
  try {
    for (const m of all) {
      try {
        await tx.sendMail({ from, to: m.to, replyTo: smtp.replyTo || undefined, subject: m.subject, text: m.text, html: m.html });
        if (m.notice) notices.push(m.key); else sent.push(m.key);
      } catch (e) {
        if (ACCOUNT_ERRORS.has(e && e.code)) { accountError = accountProblem(e); break; }
        if (!m.notice) failed.push({ email: m.key, error: String(e.response || e.message || 'Not sent').slice(0, 160) });
      }
    }
  } finally { try { tx.close && tx.close(); } catch {} }

  const done = await guard('relay.done', body.token, { kind, sent, failed, notices, accountError });
  if (!done.ok) return done;
  if (accountError) return { ok: false, code: 'smtp', message: accountError, sent, failed };
  return { ok: true, sent, failed, notices: notices.length };
}

/** Calls the guard script (Apps Script web app) from the server, adding the relay key. */
export function guardClient(url, relayKey, fetchImpl = fetch) {
  return async (action, token, data) => {
    let r;
    try {
      r = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token, relayKey, data }), redirect: 'follow' });
    } catch { return { ok: false, code: 'server', message: 'The sending service could not reach the sheet.' }; }
    try { return await r.json(); } catch { return { ok: false, code: 'server', message: 'The sheet gave an unreadable answer. Check GUARD_URL on Vercel.' }; }
  };
}

/** SMTP settings for nodemailer. */
export function nodemailerOptions(smtp) {
  const port = Number(smtp.port) || 587;
  return {
    host: smtp.host, port,
    secure: smtp.security === 'ssl',
    requireTLS: smtp.security === 'starttls',
    ignoreTLS: smtp.security === 'none',
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
    pool: false
  };
}
