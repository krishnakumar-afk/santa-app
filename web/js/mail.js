// The e-mails HR sends from their own Gmail. No names of who buys for whom: only a personal link.
import { esc, fmtDate } from './core.js';

export function linkFor(settings, code) {
  const base = (settings.appUrl || location.origin).replace(/\/$/, '');
  return `${base}/s/${code}`;
}

export function inviteMail(settings, person, { reminder = false } = {}) {
  const link = linkFor(settings, person.code);
  const name = String(person.name || '').split(' ')[0] || 'there';
  const subject = reminder ? `Reminder: ${settings.subject || 'Your Secret Santa is waiting'}` : (settings.subject || 'Your Secret Santa is waiting');
  const facts = [
    settings.budget ? `Budget: ${settings.currency || ''}${settings.budget}` : '',
    settings.giftDay ? `Gift day: ${fmtDate(settings.giftDay)}` : '',
    settings.where ? `Where: ${settings.where}` : '',
    settings.revealFrom ? `Your gift box opens on ${fmtDate(settings.revealFrom)}` : ''
  ].filter(Boolean);
  const lead = reminder
    ? `You have not opened your Secret Santa page yet. Your person is waiting!`
    : `You are part of ${settings.event || 'Secret Santa'}! Someone has been picked for you to surprise with a small gift.`;
  const text = `Hi ${name},\n\n${lead}\n\nOpen your personal page to find out who:\n${link}\n\nYou will be asked to sign in with Google using this e-mail address (${person.email}). The link only works for you.\n\n${facts.join('\n')}\n\nKeep it a secret!\nHR Team`;
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;color:#1d2731">
<div style="background:#0e2233;color:#fff;text-align:center;padding:22px 14px;border-radius:14px 14px 0 0;border-bottom:4px solid #d23a5a">
<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#f4b740;font-weight:700">${esc(settings.event || 'Secret Santa')}</div>
<div style="font-family:Georgia,serif;font-size:24px;font-weight:700;margin-top:6px">${reminder ? 'Your person is still waiting' : 'Your Secret Santa is waiting'}</div></div>
<div style="background:#fff;padding:20px 22px;border:1px solid #ece4d8;border-top:0;border-radius:0 0 14px 14px">
<p style="margin:0 0 12px">Hi ${esc(name)},</p><p style="margin:0 0 16px">${esc(lead)}</p>
<p style="text-align:center;margin:20px 0"><a href="${esc(link)}" style="background:#d23a5a;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:11px;display:inline-block">Open my Secret Santa page</a></p>
<p style="font-size:13px;color:#667482;margin:0 0 14px">You will be asked to sign in with Google as <b>${esc(person.email)}</b>. The link only works for you, so please do not forward it.</p>
${facts.length ? `<div style="background:#fbf7f1;border-radius:10px;padding:10px 14px;font-size:13px">${facts.map(f => esc(f)).join('<br>')}</div>` : ''}
<p style="margin:16px 0 0">Keep it a secret!<br>HR Team</p></div></div>`;
  return { to: person.email, subject, text, html };
}
