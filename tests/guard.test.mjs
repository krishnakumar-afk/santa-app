// Tests for apps-script/Code.gs, run in Node with stand-in Google services.  Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGas } from '../dev/gas.mjs';

const HR = 'hr@demo.test', DEV = 'dev@demo.test';
const people = n => Array.from({ length: n }, (_, i) => ({ name: `Person ${i + 1}`, email: `p${i + 1}@demo.test`, dept: ['Finance', 'Sales', 'IT'][i % 3], code: `E${1001 + i}` }));

function fresh(n = 6) {
  const g = createGas({ developer: DEV });
  g.setSetting('HR accounts', HR);
  g.setSetting('App URL', 'https://santa.demo.test');
  if (n) assert.equal(g.call('hr.saveEmployees', HR, { rows: people(n) }).saved, true);
  return g;
}
/** Decrypt the Draw tab into giver -> giftee (test-only: uses the script's own key). */
function pairs(g) {
  const m = {};
  for (const r of g.tab('Draw')) m[g.ctx.dec_(r[3])] = g.ctx.dec_(r[4]);
  return m;
}
function assertOneLoop(m, n) {
  const keys = Object.keys(m);
  assert.equal(keys.length, n, 'everyone gives once');
  assert.equal(new Set(Object.values(m)).size, n, 'everyone receives once');
  for (const k of keys) assert.notEqual(m[k], k, 'nobody gets themselves');
  let cur = keys[0], steps = 0;
  do { cur = m[cur]; steps++; } while (cur !== keys[0] && steps <= n);
  assert.equal(steps, n, 'a single closed loop');
}
const deptOf = email => people(40).find(p => p.email === email)?.dept;
const codeOf = (g, email) => g.tab('Status').find(r => r[0] === email)[1];
const wishNone = (g, email) => g.call('me.saveWishes', email, { code: codeOf(g, email), nothing: true });
const santaOf = (m, email) => Object.keys(m).find(k => m[k] === email);

test('setup makes the 7 tabs and a secret key', () => {
  const g = createGas();
  for (const t of ['Employees', 'Settings', 'Status', 'Wishes', 'Gifts', 'Messages', 'Draw']) assert.ok(g.tab(t));
  assert.ok(g.props.get('SECRET_KEY').length >= 40);
});

test('a session is required, signed and time-limited', () => {
  const g = fresh(3);
  assert.equal(g.doPost({ action: 'whoami' }).code, 'signin');
  assert.equal(g.doPost({ action: 'whoami', token: 'not-a-token' }).code, 'signin');
  const t = g.token('hr', HR);
  const [, body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ r: 'hr', e: HR, c: '', x: Date.now() + 9e6, v: 0 })).toString('base64url');
  assert.equal(g.doPost({ action: 'whoami', token: `s1.${forged}.${sig}` }).code, 'signin', 'a changed token is refused');
  const old = Buffer.from(JSON.stringify({ r: 'hr', e: HR, c: '', x: 1000, v: 0 })).toString('base64url');
  assert.equal(g.doPost({ action: 'whoami', token: `s1.${old}.${g.ctx.sign_(old)}` }).code, 'signin', 'an expired token is refused');
  const w = g.doPost({ action: 'whoami', token: `s1.${body}.${sig}` });
  assert.equal(w.ok, true); assert.equal(w.hr, true);
});

test('only HR can use HR actions', () => {
  const g = fresh(3);
  assert.equal(g.call('hr.overview', 'p1@demo.test').code, 'forbidden');
  assert.equal(g.call('hr.draw', 'stranger@elsewhere.test').code, 'forbidden');
  assert.equal(g.call('hr.overview', DEV).code, 'forbidden', 'the developer has no dashboard login');
  // an employee session for an HR person's e-mail is still not an HR session
  assert.equal(g.doPost({ action: 'hr.overview', token: g.token('emp', HR, 'x') }).code, 'forbidden');
});

test('the list is checked before saving', () => {
  const g = fresh(0);
  const r = g.call('hr.saveEmployees', HR, { rows: [
    { name: '', email: 'a@demo.test', code: 'A1' }, { name: 'B', email: 'b@demo', code: 'B1' }, { name: 'C', email: 'c@demo.test', code: 'C1' },
    { name: 'C2', email: 'C@demo.test', code: 'C2' }, { name: 'Dev', email: DEV, code: 'D1' }, { name: 'E', email: 'e@demo.test' }, { name: 'F', email: 'f@demo.test', code: 'c1' }] });
  assert.equal(r.saved, false);
  assert.deepEqual(r.bad.map(b => b.row), [1, 2, 4, 7], 'a blank Employee code is fine; the developer may play');
  assert.match(r.bad[3].issues[0], /Same employee code/);
  assert.equal(g.tab('Employees').length, 0, 'nothing saved');
});

test('the draw needs 3 people and makes one closed loop', () => {
  const g = fresh(2);
  assert.equal(g.call('hr.draw', HR).code, 'invalid');
  for (const n of [3, 4, 5, 8, 13]) {
    for (let k = 0; k < 25; k++) {
      const h = fresh(n);
      assert.equal(h.call('hr.draw', HR).drawn, n);
      assertOneLoop(pairs(h), n);
    }
  }
});

test('nobody buys for someone in their own department', () => {
  for (const n of [3, 4, 5, 6, 8, 13]) {
    for (let k = 0; k < 40; k++) {
      const h = fresh(n);
      h.call('hr.draw', HR);
      const m = pairs(h);
      assertOneLoop(m, n);
      for (const g of Object.keys(m)) assert.notEqual(deptOf(g), deptOf(m[g]), `${g} and ${m[g]} share a department`);
    }
  }
  // tight case: two departments of equal size must alternate
  for (let k = 0; k < 40; k++) {
    const h = fresh(0);
    const rows = Array.from({ length: 6 }, (_, i) => ({ name: `Q ${i}`, email: `q${i}@demo.test`, dept: i < 3 ? 'Admin' : 'Sports', code: `Q${i}` }));
    h.call('hr.saveEmployees', HR, { rows });
    h.call('hr.draw', HR);
    const m = pairs(h), d = e => rows.find(r => r.email === e).dept;
    for (const g of Object.keys(m)) assert.notEqual(d(g), d(m[g]));
  }
  // blank department: those people count on their own, so the draw still works
  const b = fresh(0);
  b.call('hr.saveEmployees', HR, { rows: Array.from({ length: 4 }, (_, i) => ({ name: `B ${i}`, email: `b${i}@demo.test`, dept: '', code: `B${i}` })) });
  assert.equal(b.call('hr.draw', HR).drawn, 4);
});

test('a late joiner is placed between people from other departments', () => {
  for (let k = 0; k < 30; k++) {
    const g = fresh(6); g.call('hr.draw', HR);
    const l = g.call('hr.sendList', HR, {}); g.call('hr.markSent', HR, { sent: l.recipients.map(r => r.email) });
    assert.equal(g.call('hr.addLate', HR, { name: 'Late F', email: 'latef@demo.test', dept: 'Finance', code: 'LF1' }).email, 'latef@demo.test');
    const m = pairs(g), d = e => e === 'latef@demo.test' ? 'Finance' : deptOf(e);
    assertOneLoop(m, 7);
    assert.notEqual(d(m['latef@demo.test']), 'Finance');
    assert.notEqual(d(santaOf(m, 'latef@demo.test')), 'Finance');
  }
});

test('the draw refuses when one department is more than half', () => {
  const g = fresh(0);
  const rows = Array.from({ length: 5 }, (_, i) => ({ name: `R ${i}`, email: `r${i}@demo.test`, dept: i < 3 ? 'Academics' : 'IT', code: `R${i}` }));
  g.call('hr.saveEmployees', HR, { rows });
  const r = g.call('hr.draw', HR);
  assert.equal(r.code, 'invalid');
  assert.match(r.message, /Academics \(3 of 5\)/);
  assert.equal(g.tab('Draw').length, 0);
});

test('the sheet never shows a pair in plain text', () => {
  const g = fresh(6); g.call('hr.draw', HR);
  const raw = JSON.stringify(g.tab('Draw'));
  for (const p of people(6)) assert.ok(!raw.includes(p.email) && !raw.includes(p.name), 'no plain e-mails or names in Draw');
  assert.ok(!JSON.stringify(g.tab('Status')).match(/giftee/i));
});

test('tampered encrypted data is refused', () => {
  const g = fresh(3);
  const c = g.ctx.enc_('secret@demo.test');
  assert.equal(g.ctx.dec_(c), 'secret@demo.test');
  const b = Buffer.from(c.slice(3), 'base64'); b[20] ^= 1;
  assert.throws(() => g.ctx.dec_('v1.' + b.toString('base64')), /integrity/);
  assert.notEqual(g.ctx.enc_('x'), g.ctx.enc_('x'), 'fresh IV each time');
});

test('HR overview carries counts, never pairs', () => {
  const g = fresh(5); g.call('hr.draw', HR);
  const o = g.call('hr.overview', HR);
  assert.equal(o.drawn, 5);
  assert.equal(o.people.length, 5);
  const m = pairs(g), s = JSON.stringify(o);
  assert.ok(!/giftee|"santa"/i.test(s));
  for (const p of o.people) assert.deepEqual(Object.keys(p).sort(), ['active', 'bounced', 'code', 'dept', 'email', 'inDraw', 'issues', 'name', 'opened', 'reminders', 'revealed', 'sent', 'wish']);
  assert.ok(Object.keys(m).length === 5);
});

test('a link opens only for the account it was sent to', () => {
  const g = fresh(4); g.call('hr.draw', HR);
  const m = pairs(g), code = codeOf(g, 'p1@demo.test');
  wishNone(g, 'p1@demo.test');
  const ok = g.call('me.page', 'p1@demo.test', { code });
  assert.equal(ok.ok, true);
  assert.equal(ok.giftee.name, people(4).find(p => p.email === m['p1@demo.test']).name);
  assert.equal(ok.giftee.wish, null, 'wishes only after reveal');
  for (const who of [HR, 'p2@demo.test', DEV]) {
    const r = g.call('me.page', who, { code });
    assert.equal(r.code, 'not_for_you'); assert.ok(!JSON.stringify(r).includes('Person'));
  }
  assert.equal(g.call('hr.overview', HR).wrongOpens, 3);
  assert.equal(g.call('me.page', 'p1@demo.test', { code: 'nope' }).code, 'not_found');
});

test('reveal, wishes, gift stage and ideas', () => {
  const g = fresh(4); g.call('hr.draw', HR);
  const m = pairs(g), me = 'p1@demo.test', to = m[me];
  g.call('me.saveWishes', to, { code: codeOf(g, to), likes: ['Books', 'Hacking'], avoid: ['Sweets'], note: 'Reading more\nthis year' });
  wishNone(g, me);
  const r = g.call('me.reveal', me, { code: codeOf(g, me) });
  assert.equal(r.revealed, true);
  assert.deepEqual(r.giftee.wish, { likes: ['Books'], avoid: ['Sweets'], note: 'Reading more this year', done: true, nothing: false });
  assert.equal(g.call('me.setStage', me, { code: codeOf(g, me), stage: 3 }).stage, 3);
  assert.equal(g.call('me.setStage', me, { code: codeOf(g, me), stage: 9 }).code, 'invalid');
  g.call('me.saveIdeas', me, { code: codeOf(g, me), saved: ['Book light, clip-on'] });
  const p = g.call('me.page', me, { code: codeOf(g, me) });
  assert.equal(p.gift.stage, 3); assert.deepEqual(p.gift.saved, ['Book light, clip-on']);
  assert.deepEqual(g.call('hr.overview', HR).stages, [0, 0, 0, 1]);
  assert.ok(!JSON.stringify(g.tab('Gifts')).includes(me), 'giver hashed');
});

test('the wish list (or "Nothing special") comes before the reveal', () => {
  const g = fresh(4); g.call('hr.draw', HR);
  const m = pairs(g), me = 'p1@demo.test', code = codeOf(g, me), name = people(4).find(p => p.email === m[me]).name;
  const p = g.call('me.page', me, { code });
  assert.equal(p.wish.done, false); assert.equal(p.giftee, undefined);
  assert.ok(!JSON.stringify(p).includes(name), 'the name is not even sent to the browser yet');
  const no = g.call('me.reveal', me, { code });
  assert.equal(no.code, 'locked'); assert.match(no.message, /wish list/);
  assert.equal(g.call('me.saveWishes', me, { code, likes: [], avoid: [], note: '  ' }).code, 'invalid', 'an empty list is not an answer');
  assert.equal(g.call('me.saveWishes', me, { code, likes: ['Hacking'] }).code, 'invalid');
  const s = g.call('me.saveWishes', me, { code, nothing: true });
  assert.deepEqual(s.wish, { likes: [], avoid: [], note: '', done: true, nothing: true });
  assert.equal(s.giftee.name, name, 'unlocked in the same answer');
  assert.equal(g.call('me.reveal', me, { code }).revealed, true);
  assert.equal(g.call('hr.overview', HR).people.find(x => x.email === me).wish, true, 'counts as done for HR');
  // their own Santa is told "nothing special"
  const santa = santaOf(m, me); wishNone(g, santa);
  assert.equal(g.call('me.reveal', santa, { code: codeOf(g, santa) }).giftee.wish.nothing, true);
});

test('reveal waits for the "Reveal from" date', () => {
  const g = fresh(3); g.call('hr.draw', HR);
  wishNone(g, 'p1@demo.test');
  g.setSetting('Reveal from', '2999-01-01');
  const p = g.call('me.page', 'p1@demo.test', { code: codeOf(g, 'p1@demo.test') });
  assert.equal(p.revealOpen, false); assert.equal(p.giftee, undefined);
  assert.equal(g.call('me.reveal', 'p1@demo.test', { code: codeOf(g, 'p1@demo.test') }).code, 'locked');
});

test('anonymous chat both ways, report hides it and HR sees only the reported text', () => {
  const g = fresh(5); g.call('hr.draw', HR);
  const m = pairs(g), santa = 'p1@demo.test', person = m[santa];
  assert.equal(g.call('me.send', santa, { code: codeOf(g, santa), to: 'person', text: 'hi' }).code, 'locked', 'reveal first');
  wishNone(g, santa);
  g.call('me.reveal', santa, { code: codeOf(g, santa) });
  g.call('me.send', santa, { code: codeOf(g, santa), to: 'person', text: 'Tea or coffee?' });
  const pp = g.call('me.page', person, { code: codeOf(g, person) });
  assert.equal(pp.chat.santa.length, 1);
  assert.equal(pp.chat.santa[0].text, 'Tea or coffee?'); assert.equal(pp.chat.santa[0].mine, false);
  assert.ok(!JSON.stringify(pp).includes(santa), 'the person never learns who the santa is');
  g.call('me.send', person, { code: codeOf(g, person), to: 'santa', text: 'Coffee!' });
  const sp = g.call('me.page', santa, { code: codeOf(g, santa) });
  assert.deepEqual(sp.chat.person.map(x => [x.text, x.mine]), [['Tea or coffee?', true], ['Coffee!', false]]);
  assert.ok(!JSON.stringify(g.tab('Messages')).includes('Coffee'), 'stored encrypted');
  // report
  const id = sp.chat.person[1].id;
  assert.equal(g.call('me.report', santa, { code: codeOf(g, santa), id: sp.chat.person[0].id }).code, 'not_found', 'cannot report own message');
  const after = g.call('me.report', santa, { code: codeOf(g, santa), id });
  assert.equal(after.chat.person[1].hidden, true);
  const o = g.call('hr.overview', HR);
  assert.equal(o.reported.length, 1); assert.equal(o.reported[0].text, 'Coffee!'); assert.equal(o.reported[0].from, 'A giftee');
  assert.equal(g.call('me.send', santa, { code: codeOf(g, santa), to: 'person', text: 'x'.repeat(301) }).code, 'invalid');
});

test('sending: list, mark sent, reminders, bounce and fix', () => {
  const g = fresh(4); g.call('hr.draw', HR);
  const l = g.call('hr.sendList', HR, { which: 'unsent' });
  assert.equal(l.recipients.length, 4); assert.ok(l.recipients.every(r => r.code && r.name && r.email));
  g.call('hr.markSent', HR, { sent: l.recipients.map(r => r.email) });
  assert.equal(g.call('hr.sendList', HR, { which: 'unsent' }).recipients.length, 0);
  assert.equal(g.call('hr.sendList', HR, { which: 'remind' }).recipients.length, 4);
  g.call('hr.markSent', HR, { sent: ['p2@demo.test'], reminder: true });
  assert.equal(g.call('hr.overview', HR).people.find(p => p.email === 'p2@demo.test').reminders, 1);
  // after sending, the list and the draw are locked
  assert.equal(g.call('hr.draw', HR).code, 'locked');
  assert.equal(g.call('hr.saveEmployees', HR, { rows: people(5) }).code, 'locked');
  // bounce + fix keeps the pair and the link code
  const before = pairs(g), code = codeOf(g, 'p3@demo.test');
  g.call('hr.markBounced', HR, { email: 'p3@demo.test' });
  assert.ok(g.call('hr.overview', HR).people.find(p => p.email === 'p3@demo.test').bounced);
  const f = g.call('hr.fixEmail', HR, { from: 'p3@demo.test', to: 'p3.new@demo.test' });
  assert.equal(f.code, code);
  const after = pairs(g);
  assert.equal(after['p3.new@demo.test'], before['p3@demo.test']);
  assert.equal(after[santaOf(before, 'p3@demo.test')], 'p3.new@demo.test');
  assertOneLoop(after, 4);
  assert.equal(g.call('me.page', 'p3.new@demo.test', { code }).ok, true);
});

test('editing the list before sending clears the draw', () => {
  const g = fresh(4); g.call('hr.draw', HR);
  const r = g.call('hr.saveEmployees', HR, { rows: [{ name: 'New', email: 'new@demo.test', code: 'N1' }], mode: 'add' });
  assert.equal(r.drawCleared, true); assert.equal(g.tab('Draw').length, 0);
  assert.equal(g.call('hr.setActive', HR, { email: 'p1@demo.test', active: false }).drawCleared, false);
  g.call('hr.draw', HR);
  assert.equal(g.tab('Draw').length, 4, 'inactive person left out');
});

test('a late joiner slots into the loop; one santa is told by the script, not HR', () => {
  const g = fresh(5); g.call('hr.draw', HR);
  const l = g.call('hr.sendList', HR, {}); g.call('hr.markSent', HR, { sent: l.recipients.map(r => r.email) });
  const before = pairs(g);
  const r = g.call('hr.addLate', HR, { name: 'Late Comer', email: 'late@demo.test', dept: 'IT', code: 'L900' });
  assert.equal(r.ok, true); assert.ok(r.code);
  assert.ok(!JSON.stringify(r).match(/p\d@demo/), 'HR is not told whose person changed');
  const after = pairs(g);
  assertOneLoop(after, 6);
  const changed = Object.keys(before).filter(k => before[k] !== after[k]);
  assert.equal(changed.length, 1, 'exactly one existing santa changes');
  assert.equal(after[changed[0]], 'late@demo.test');
  assert.equal(g.outbox.length, 1); assert.equal(g.outbox[0].to, changed[0]); assert.equal(g.outbox[0].via, 'script');
  assert.match(g.outbox[0].body, /https:\/\/santa\.demo\.test\/s\//);
});

test('someone leaving closes the loop over the gap', () => {
  const g = fresh(5); g.call('hr.draw', HR);
  const l = g.call('hr.sendList', HR, {}); g.call('hr.markSent', HR, { sent: l.recipients.map(r => r.email) });
  const before = pairs(g), santa = santaOf(before, 'p2@demo.test');
  assert.equal(g.call('hr.leave', HR, { email: 'p2@demo.test' }).ok, true);
  const after = pairs(g);
  assertOneLoop(after, 4);
  assert.equal(after[santa], before['p2@demo.test']);
  assert.equal(g.outbox[0].to, santa);
  assert.equal(g.call('me.page', 'p2@demo.test', { code: 'x' }).code, 'not_found');
  g.call('hr.leave', HR, { email: 'p3@demo.test' });
  assert.equal(g.call('hr.leave', HR, { email: 'p4@demo.test' }).code, 'invalid', 'never below 3');
});

test('gift day: three guesses, then the santa is shown', () => {
  const g = fresh(5); g.call('hr.draw', HR);
  const m = pairs(g), me = 'p1@demo.test', code = codeOf(g, me);
  assert.equal(g.call('me.guess', me, { code, name: 'x' }).code, 'locked', 'not before gift day');
  g.setSetting('Gift day', '2000-01-01');
  const p = g.call('me.page', me, { code });
  assert.equal(p.giftDay, true); assert.equal(p.guess.santa, undefined);
  assert.ok(!p.guess.options.includes('Person 1'), 'own name not offered');
  const santaName = people(5).find(x => x.email === santaOf(m, me)).name;
  const wrong = p.guess.options.filter(n => n !== santaName);
  let r;
  for (let i = 0; i < 3; i++) r = g.call('me.guess', me, { code, name: wrong[i] });
  assert.equal(r.right, false); assert.equal(r.santa, santaName);
  assert.equal(g.call('me.guess', me, { code, name: santaName }).code, 'locked');
  const other = 'p2@demo.test', c2 = codeOf(g, other), s2 = people(5).find(x => x.email === santaOf(m, other)).name;
  const ok = g.call('me.guess', other, { code: c2, name: s2 });
  assert.equal(ok.right, true); assert.equal(ok.santa, s2);
  assert.equal(g.call('me.page', other, { code: c2 }).guess.right, true);
});

test('HR logs in with e-mail and password; wrong tries are limited', () => {
  const g = fresh(3);
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'x' } }).message, 'This HR account has no password yet. Ask the developer to run setHrPasswords in the script.');
  g.clearCache();
  g.ctx.setHrPasswords();
  const mail = g.outbox.find(m => m.to === HR);
  const pw = /Password: (\S+)/.exec(mail.body)[1];
  assert.equal(g.doPost({ action: 'login.hr', data: { email: 'p1@demo.test', password: pw } }).code, 'signin', 'not an HR account');
  const ok = g.doPost({ action: 'login.hr', data: { email: ' HR@demo.test ', password: pw } });
  assert.equal(ok.ok, true);
  assert.equal(g.doPost({ action: 'hr.overview', token: ok.token }).ok, true);
  assert.ok(!(g.props.get('HR_PASSWORDS') || '').includes(pw), 'stored hashed');
  // change it: the old session stops working
  assert.equal(g.doPost({ action: 'hr.changePassword', token: ok.token, data: { current: 'nope', next: 'longenough1' } }).code, 'invalid');
  assert.equal(g.doPost({ action: 'hr.changePassword', token: ok.token, data: { current: pw, next: 'short' } }).code, 'invalid');
  const ch = g.doPost({ action: 'hr.changePassword', token: ok.token, data: { current: pw, next: 'Santa-2026!' } });
  assert.equal(ch.ok, true);
  assert.equal(g.doPost({ action: 'hr.overview', token: ok.token }).code, 'signin');
  assert.equal(g.doPost({ action: 'hr.overview', token: ch.token }).ok, true);
  // five wrong tries lock the account for a while
  for (let i = 0; i < 5; i++) assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'wrong' + i } }).code, 'signin');
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'Santa-2026!' } }).code, 'limit');
  g.clearCache();
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'Santa-2026!' } }).ok, true);
  // removed from HR accounts: the session no longer opens the dashboard
  g.setSetting('HR accounts', 'other@demo.test');
  assert.equal(g.doPost({ action: 'hr.overview', token: ch.token }).code, 'forbidden');
});

test('an employee logs in with the link and their random password', () => {
  const g = fresh(4); g.call('hr.draw', HR); g.clearCache();
  const pwOf = em => g.tab('Employees').find(r => r[1] === em)[5];
  assert.match(pwOf('p2@demo.test'), /^[A-HJ-NP-Z2-9]{8}$/, 'a random password was made');
  assert.equal(new Set(g.tab('Employees').map(r => r[5])).size, 4, 'all different');
  const link = codeOf(g, 'p2@demo.test'), pw = pwOf('p2@demo.test');
  const bad = g.doPost({ action: 'login.emp', data: { code: link, password: pwOf('p1@demo.test') } });
  assert.equal(bad.code, 'signin', "someone else's password does not open it");
  assert.equal(g.doPost({ action: 'login.emp', data: { code: link, password: 'E1002' } }).code, 'signin', 'the Employee Code is not the password');
  assert.equal(g.doPost({ action: 'login.emp', data: { code: 'nope', password: pw } }).code, 'not_found');
  const ok = g.doPost({ action: 'login.emp', data: { code: link, password: ' ' + pw.toLowerCase().slice(0, 4) + '-' + pw.slice(4) + ' ' } });
  assert.equal(ok.ok, true, 'case, spaces and dashes do not matter');
  assert.equal(ok.email, 'p2@demo.test');
  assert.equal(g.doPost({ action: 'me.page', token: ok.token, data: { code: link } }).ok, true);
  assert.equal(g.doPost({ action: 'me.page', token: ok.token, data: { code: codeOf(g, 'p3@demo.test') } }).code, 'signin', 'one login opens one link');
  assert.equal(g.doPost({ action: 'hr.overview', token: ok.token }).code, 'forbidden');
  assert.equal(g.call('hr.overview', HR).wrongOpens, 2, 'wrong tries are counted for HR to see');
  assert.ok(!JSON.stringify(g.call('hr.overview', HR)).includes(pw), 'HR screens never show passwords');
  // saving the list again keeps everyone's password
  assert.equal(pwOf('p2@demo.test'), pw);
  for (let i = 0; i < 4; i++) g.doPost({ action: 'login.emp', data: { code: link, password: 'X' + i } });
  assert.equal(g.doPost({ action: 'login.emp', data: { code: link, password: pw } }).code, 'limit');
});

test('next year: a copy with the Draw tab cleared is open for a new draw', () => {
  const g = fresh(4); g.call('hr.draw', HR);
  const l = g.call('hr.sendList', HR, {}); g.call('hr.markSent', HR, { sent: l.recipients.map(r => r.email) });
  assert.equal(g.call('hr.draw', HR).code, 'locked');
  for (const t of ['Status', 'Wishes', 'Gifts', 'Messages', 'Draw']) g.setTab(t, []);
  assert.equal(g.call('hr.draw', HR).drawn, 4);
  assert.equal(g.call('hr.overview', HR).sentAt, '');
});

test('roster: HR picks who is in; blank Active means not picked', () => {
  const g = fresh(0);
  // a list typed straight into the sheet, Active left blank, one bad row that HR will not pick
  g.setTab('Employees', [...people(6).map(p => [p.name, p.email, p.dept, '', p.code]), ['Broken Row', 'broken@nowhere', 'IT', '', 'BR1']]);
  let o = g.call('hr.overview', HR);
  assert.equal(o.people.filter(p => p.active === 'Yes').length, 0, 'nobody in the roster yet');
  assert.equal(g.call('hr.draw', HR).code, 'invalid', 'fewer than 3 picked');
  const r = g.call('hr.setRoster', HR, { emails: ['p1@demo.test', 'P2@demo.test', 'p3@demo.test', 'p4@demo.test'], active: true });
  assert.equal(r.changed, 4); assert.equal(r.inRoster, 4);
  assert.equal(g.call('hr.draw', HR).drawn, 4, 'the unpicked broken row does not block the draw');
  assertOneLoop(pairs(g), 4);
  // changing the roster before sending clears the draw
  const r2 = g.call('hr.setRoster', HR, { emails: ['p4@demo.test'], active: false });
  assert.equal(r2.drawCleared, true); assert.equal(r2.inRoster, 3);
  assert.equal(g.call('hr.setRoster', HR, { emails: ['p4@demo.test'], active: false }).changed, 0, 'no-op');
  // picking the broken row blocks the draw until it is fixed
  g.call('hr.setRoster', HR, { emails: ['broken@nowhere'], active: true });
  assert.equal(g.call('hr.draw', HR).code, 'invalid');
  g.call('hr.setRoster', HR, { emails: ['broken@nowhere'], active: false });
  g.call('hr.draw', HR);
  const l = g.call('hr.sendList', HR, {}); g.call('hr.markSent', HR, { sent: l.recipients.map(x => x.email) });
  assert.equal(g.call('hr.setRoster', HR, { emails: ['p5@demo.test'], active: true }).code, 'locked');
  assert.equal(g.call('hr.setRoster', 'p1@demo.test', { emails: ['p5@demo.test'], active: true }).code, 'forbidden');
  // an import can leave people out of the roster
  const h = fresh(0);
  h.call('hr.saveEmployees', HR, { rows: people(5), inRoster: false });
  assert.equal(h.call('hr.overview', HR).people.filter(p => p.active === 'Yes').length, 0);
});

test('HR log-in forgives spaces around a copied password; checkHrAccounts reports and unlocks', () => {
  const g = fresh(0);
  g.ctx.setHrPassword_(HR, 'aK7pQ3xM9tRb');
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: ' aK7pQ3xM9tRb \n' } }).ok, true);
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'ak7pq3xm9trb' } }).code, 'signin', 'still case-sensitive');
  for (let i = 0; i < 5; i++) g.doPost({ action: 'login.hr', data: { email: HR, password: 'x' + i } });
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'aK7pQ3xM9tRb' } }).code, 'limit');
  const msg = g.ctx.checkHrAccounts();
  assert.match(msg, /password set/); assert.match(msg, /lock lifted/);
  assert.ok(!msg.includes('aK7pQ3xM9tRb'), 'never shows the password');
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'aK7pQ3xM9tRb' } }).ok, true);
});

test('HR passwords without e-mail: new accounts only, or everyone on reset', () => {
  const g = fresh(0);
  g.ctx.setHrPassword_(HR, 'old-password-1');
  g.setSetting('HR accounts', HR + ', ' + DEV);
  const before = g.outbox.length;
  const first = g.ctx.newHrPasswordNoEmail();
  assert.ok(first.includes(DEV) && !first.includes(HR + ' '), 'only the account without one');
  const devPw = first.match(/Password: (\S+)/)[1];
  assert.equal(g.doPost({ action: 'login.hr', data: { email: DEV, password: devPw } }).ok, true, 'the developer can be HR');
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'old-password-1' } }).ok, true, 'HR keeps theirs');
  assert.match(g.ctx.newHrPasswordNoEmail(), /already has a password/);
  g.setSetting('HR accounts', HR);
  const msg = g.ctx.resetHrPasswordsNoEmail();
  assert.equal(g.outbox.length, before, 'no e-mail');
  const pw = msg.match(/Password: (\S+)/)[1];
  assert.equal(pw.length, 12);
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: 'old-password-1' } }).code, 'signin', 'old one stops');
  assert.equal(g.doPost({ action: 'login.hr', data: { email: HR, password: pw } }).ok, true);
});
