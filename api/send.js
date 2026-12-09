// POST /api/send: sends Secret Santa e-mails through the SMTP account HR set up on the dashboard.
// Vercel environment variables: GUARD_URL (the Apps Script web app /exec address) and RELAY_KEY (from Script properties).
import nodemailer from 'nodemailer';
import { runSend, guardClient, nodemailerOptions } from './_relay.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ ok: false, code: 'bad_request', message: 'POST only.' }); return; }
  const { GUARD_URL, RELAY_KEY } = process.env;
  if (!GUARD_URL || !RELAY_KEY) { res.status(200).json({ ok: false, code: 'setup', message: 'The sending service is not set up: add GUARD_URL and RELAY_KEY on Vercel.' }); return; }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object') { res.status(200).json({ ok: false, code: 'bad_request', message: 'Bad request.' }); return; }
  try {
    const out = await runSend(body, {
      guard: guardClient(GUARD_URL, RELAY_KEY),
      transport: smtp => nodemailer.createTransport(nodemailerOptions(smtp))
    });
    res.status(200).json(out);
  } catch (e) {
    console.error(e);
    res.status(200).json({ ok: false, code: 'server', message: 'Sending failed. Try again.' });
  }
}
