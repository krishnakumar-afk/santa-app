// Tests for sending through HR's SMTP account: the guard's e-mail actions and the sending service (api/_relay.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGas } from '../dev/gas.mjs';
import { runSend } from '../api/_relay.js';

const HR = 'hr@demo.test', DEV = 'dev@demo.test';
const people = n => Array.from({ length: n }, (_, i) => ({ name: `Person ${i + 1}`, email: `p${i + 1}@demo.test`, dept: ['Finance', 'Sales', 'IT'][i % 3], code: `E${1001 + i}` }));
const ACCOUNT = { host: 'smtp.gmail.com', port: '587', security: 'starttls', user: 'hr.sender@demo.test', pass: 'abcd efgh ijkl mnop', fromName: 'HR Team' };

function drawn(n = 5) {
  const g = createGas({ developer: DEV });
  g.setSetting('HR accounts', HR);
  g.setSetting('App URL', 'https://santa.demo.test');
  g.call('hr.saveEmployees', HR, { rows: people(n) });
  assert.equal(g.call('hr.draw', HR).drawn, n);
  return g;
}
/** A stand-in mail server that records what it was asked to send. */
function mailer({ refuse = [], badLogin = false } = {}) {
  const sent = [];
  const transport = smtp => ({
    async sendMail(m) {
      if (badLogin) throw Object.assign(new Error('Invalid login'), { code: 'EAUTH' });
      if (refuse.includes(m.to)) throw Object.assign(new Error('550 No such user'), { code: 'EENVELOPE', response: '550 No such user' });
      sent.push({ ...m, smtp });
    },
    close() {}
  });
  return { sent, transport };
}
const deps = (g, t, relayKey) => ({ guard: async (action, token, data) => g.doPost({ action, token, relayKey: relayKey ?? g.props.get('RELAY_KEY'), data }), transport: t.transport });
const send = (g, t, kind, emails, who = HR, key) => runSend({ token: g.token('hr', who), kind, emails }, deps(g, t, key));

test('the company list in Sheet1 is copied into Employees, not picked, once', () => {
  const g = createGas({ developer: DEV });
  g.setRaw('Sheet1', [
    ['S.No', 'Employee Name', 'Employee Code', 'Department', 'Email', 'Status'],
    ['1', 'Ragini Demo', 'B1', 'ATS - HR', 'Ragini@Demo.test', 'Active'],
    ['2', 'Old Hand', 'B2', 'ATS - MDO', 'old@demo.test', 'Inactive'],
    ['3', 'Amit Demo', 'B3', 'ATS-Accounts', 'amit@demo.test', 'Active'],
    ['4', 'Amit Again', 'B4', 'ATS-Accounts', 'amit@demo.test', 'Active']
  ]);
  assert.match(g.ctx.importEmployees(), /Added 2 people/);
  const emp = g.tab('Employees');
  assert.deepEqual(emp.map(r => r.slice(0, 5)), [['Ragini Demo', 'ragini@demo.test', 'ATS-HR', 'No', 'B1'], ['Amit Demo', 'amit@demo.test', 'ATS-Accounts', 'No', 'B3']]);
  assert.ok(emp.every(r => /^[A-HJ-NP-Z2-9]{8}$/.test(r[5])), 'each imported person gets a password');
  assert.match(g.ctx.importEmployees(), /No new people/);
  assert.ok(g.props.get('RELAY_KEY').length >= 40, 'setup made a relay key');
});

test('the SMTP account: checked on save, password never shown back', () => {
  const g = drawn();
  assert.equal(g.call('hr.saveMail', HR, { ...ACCOUNT, host: 'not a host' }).code, 'invalid');
  assert.equal(g.call('hr.saveMail', HR, { ...ACCOUNT, pass: '' }).code, 'invalid', 'a password is needed the first time');
  assert.equal(g.call('hr.saveMail', 'p1@demo.test', ACCOUNT).code, 'forbidden');
  const r = g.call('hr.saveMail', HR, ACCOUNT);
  assert.equal(r.smtp.ready, true); assert.equal(r.smtp.passSet, true);
  const info = g.call('hr.mailInfo', HR);
  const all = JSON.stringify(info);
  assert.ok(!all.includes('abcd') && !all.includes('v1.'), 'no password, not even encrypted');
  assert.ok(!JSON.stringify(g.dump().sheets).includes('abcd'), 'not in the sheet');
  assert.equal(g.ctx.dec_(JSON.parse(g.props.get('SMTP')).pass), 'abcdefghijklmnop', 'Gmail App Password spaces removed, stored encrypted');
  // saving again without a password keeps the old one
  g.call('hr.saveMail', HR, { ...ACCOUNT, pass: '', fromName: 'Santa Desk' });
  assert.equal(g.ctx.dec_(JSON.parse(g.props.get('SMTP')).pass), 'abcdefghijklmnop');
  // the three e-mails hold the link and the details, never a pairing
  for (const k of ['invite', 'remind', 'change']) {
    const m = info.samples[k];
    assert.match(m.html, /https:\/\/santa\.demo\.test\/s\/sample-link/);
    assert.match(m.text, /Budget: ₹500/);
  }
  const pv = g.call('hr.mailPreview', HR, { values: { 'E-mail message': 'Party at 4 <b>pm</b>', 'E-mail sign-off': 'Team People' } });
  assert.match(pv.samples.invite.html, /Party at 4 &lt;b&gt;pm&lt;\/b&gt;/, 'HR text is escaped');
  assert.match(pv.samples.invite.text, /Team People$/);
  assert.equal(g.call('hr.mailInfo', HR).settings.message, '', 'preview saves nothing');
});

test('only the sending service, with an HR sign-in, gets the account', () => {
  const g = drawn();
  g.call('hr.saveMail', HR, ACCOUNT);
  assert.equal(g.relay('relay.job', HR, { kind: 'test' }, 'wrong-key').code, 'forbidden');
  assert.equal(g.relay('relay.job', HR, { kind: 'test' }, '').code, 'forbidden');
  assert.equal(g.relay('relay.job', 'p1@demo.test', { kind: 'test' }).code, 'forbidden');
  assert.equal(g.call('relay.job', HR, { kind: 'test' }).code, 'forbidden', 'the browser path has no relay key');
  const j = g.relay('relay.job', HR, { kind: 'test' });
  assert.equal(j.smtp.pass, 'abcdefghijklmnop');
  assert.deepEqual(j.messages.map(m => m.to), [HR], 'a test goes only to the HR who asked');
});

test('sending: invites marked sent, a refused address marked bounced, each mail only about its reader', async () => {
  const g = drawn(5);
  g.call('hr.saveMail', HR, ACCOUNT);
  const t = mailer({ refuse: ['p3@demo.test'] });
  const r = await send(g, t, 'invite', ['p1@demo.test', 'p2@demo.test', 'p3@demo.test', 'P4@demo.test', 'nobody@demo.test']);
  assert.equal(r.ok, true);
  assert.deepEqual([...r.sent].sort(), ['p1@demo.test', 'p2@demo.test', 'p4@demo.test']);
  assert.deepEqual(r.failed.map(f => f.email), ['p3@demo.test']);
  assert.ok(!t.sent.some(m => m.to === 'nobody@demo.test'), 'not on the list, not sent');
  for (const m of t.sent) {
    assert.deepEqual(m.from, { name: 'HR Team', address: 'hr.sender@demo.test' });
    const code = g.tab('Status').find(x => x[0] === m.to)[1];
    assert.ok(m.html.includes('/s/' + code));
    const pw = g.tab('Employees').find(x => x[1] === m.to)[5];
    assert.ok(pw && m.text.includes('Your password: ' + pw), 'their own password is in the e-mail');
    const others = people(5).map(p => p.email).filter(e => e !== m.to);
    assert.ok(!others.some(e => m.text.includes(e) || m.html.includes(e)), 'no other address in the mail');
  }
  const st = Object.fromEntries(g.tab('Status').map(x => [x[0], x]));
  assert.ok(st['p1@demo.test'][2] && !st['p1@demo.test'][6]);
  assert.ok(st['p3@demo.test'][6] && !st['p3@demo.test'][2], 'bounced');
  assert.ok(g.call('hr.overview', HR).sentAt);
  // reminders only go to people who got it and have not revealed
  const t2 = mailer();
  const r2 = await send(g, t2, 'remind', ['p1@demo.test', 'p3@demo.test', 'p5@demo.test']);
  assert.deepEqual(r2.sent, ['p1@demo.test']);
  assert.match(t2.sent[0].subject, /^Reminder/);
  assert.equal(g.tab('Status').find(x => x[0] === 'p1@demo.test')[5], '1');
  // at most 10 per call
  const t3 = mailer();
  await send(g, t3, 'invite', Array.from({ length: 30 }, () => 'p5@demo.test').concat(['p2@demo.test']));
  assert.deepEqual(t3.sent.map(m => m.to), ['p5@demo.test']);
});

test('a wrong password stops the run and marks nobody', async () => {
  const g = drawn(4);
  g.call('hr.saveMail', HR, ACCOUNT);
  const r = await send(g, mailer({ badLogin: true }), 'invite', ['p1@demo.test', 'p2@demo.test']);
  assert.equal(r.ok, false); assert.equal(r.code, 'smtp');
  assert.match(r.message, /App Password/);
  assert.ok(g.tab('Status').every(x => !x[2] && !x[6]), 'nobody sent, nobody bounced');
  const info = g.call('hr.mailInfo', HR).smtp;
  assert.match(info.testError, /App Password/);
  await send(g, mailer(), 'test', []);
  const ok = g.call('hr.mailInfo', HR).smtp;
  assert.ok(ok.testedAt && !ok.testError, 'a good test clears the error');
});

test('change notices leave through the SMTP account, and HR never sees whom they went to', async () => {
  const g = drawn(5);
  g.call('hr.saveMail', HR, ACCOUNT);
  const all = people(5).map(p => p.email);
  await send(g, mailer(), 'invite', all);
  const late = g.call('hr.addLate', HR, { name: 'New Person', email: 'new@demo.test', code: 'N1' });
  assert.equal(late.ok, true);
  assert.equal(g.outbox.length, 0, 'not sent by the script');
  assert.ok(!all.some(e => JSON.stringify(late).includes(e)), 'the answer HR gets names no Santa');
  assert.ok(!all.some(e => (g.props.get('OUTBOX') || '').includes(e)), 'queued encrypted');
  const t = mailer();
  const r = await send(g, t, 'flush', []);
  assert.equal(r.notices, 1);
  assert.equal(JSON.stringify(r).includes('@'), false, 'HR only learns the count');
  assert.equal(t.sent.length, 1);
  assert.match(t.sent[0].subject, /your person has changed/);
  assert.ok(all.includes(t.sent[0].to));
  assert.equal(JSON.parse(g.props.get('OUTBOX')).length, 0, 'sent notices are cleared');
  assert.equal((await send(g, mailer(), 'flush', [])).notices, 0);
});

test('without an SMTP account the notice still goes, from the script', () => {
  const g = drawn(4);
  for (const r of g.tab('Status')) g.call('hr.markSent', HR, { sent: [r[0]] });
  g.call('hr.leave', HR, { email: 'p1@demo.test' });
  assert.equal(g.outbox.length, 1);
  assert.equal(g.outbox[0].via, 'script');
});

test('someone on the list but not picked can join late after sending', () => {
  const g = createGas({ developer: DEV });
  g.setSetting('HR accounts', HR); g.setSetting('App URL', 'https://santa.demo.test');
  g.call('hr.saveEmployees', HR, { rows: people(5) });
  g.call('hr.setRoster', HR, { emails: ['p5@demo.test'], active: false });
  g.call('hr.draw', HR);
  g.call('hr.markSent', HR, { sent: ['p1@demo.test', 'p2@demo.test', 'p3@demo.test', 'p4@demo.test'] });
  assert.equal(g.call('hr.addLate', HR, { email: 'p1@demo.test', name: 'X' }).message, 'Already in the draw.');
  const r = g.call('hr.addLate', HR, { email: 'P5@demo.test', name: '' });
  assert.equal(r.ok, true); assert.equal(r.name, 'Person 5');
  assert.equal(g.tab('Employees').filter(x => x[1] === 'p5@demo.test').length, 1, 'no duplicate row');
  assert.equal(g.tab('Draw').length, 5);
});

test('HR accounts: HR adds a colleague, who gets a first password by e-mail; nobody locks themselves out', () => {
  const g = createGas({ developer: DEV });
  g.setSetting('HR accounts', 'hr.one@demo.test');
  assert.equal(g.call('hr.overview', 'hr.new@demo.test').code, 'forbidden', 'not listed yet');
  assert.equal(g.call('hr.saveSettings', 'hr.one@demo.test', { values: { 'HR accounts': 'hr.one@demo.test, not-an-email' } }).code, 'invalid');
  assert.equal(g.call('hr.saveSettings', 'hr.one@demo.test', { values: { 'HR accounts': 'hr.one@demo.test' } }).message, undefined);
  const r = g.call('hr.saveSettings', 'hr.one@demo.test', { values: { 'HR accounts': 'HR.One@demo.test, hr.new@demo.test; hr.new@demo.test, dev@demo.test' } });
  assert.equal(g.call('hr.overview', 'hr.one@demo.test').hrAccounts, 'hr.one@demo.test, hr.new@demo.test, dev@demo.test', 'cleaned, no duplicates' );
  assert.deepEqual(r.passwordsSent.sort(), ['dev@demo.test', 'hr.new@demo.test'], 'only the new accounts (the developer may be HR too); hr.one got theirs when first saved');
  const m = g.outbox.find(x => x.to === 'hr.new@demo.test');
  assert.match(m.subject, /HR password/);
  const pw = /Password: (\S+)/.exec(m.body)[1];
  assert.equal(g.doPost({ action: 'login.hr', data: { email: 'hr.new@demo.test', password: pw } }).ok, true);
  assert.ok(!JSON.stringify(r).includes(pw), 'the password is not shown to the HR who added them');
  assert.equal(g.call('hr.saveSettings', 'hr.new@demo.test', { values: { 'HR accounts': 'hr.one@demo.test' } }).message, 'You cannot remove your own HR access.');
  assert.equal(g.call('hr.saveSettings', 'p1@demo.test', { values: { 'HR accounts': 'p1@demo.test' } }).code, 'forbidden', 'employees cannot add themselves');
});
