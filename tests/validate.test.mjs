// Tests for the dashboard's list check (web/js/validate.js).  Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseList, checkList, splitRow } from '../web/js/validate.js';

test('header row skipped, tabs and quoted CSV understood', () => {
  const { rows, headerSkipped } = parseList('\ufeffName,Email,Department\r\nA,a@demo.test,X\n\nB\tb@demo.test\tY\n"Rao, C",C@Demo.test,Ops');
  assert.equal(headerSkipped, true);
  assert.deepEqual(rows.map(r => [r.line, r.name, r.email, r.dept]), [[2, 'A', 'a@demo.test', 'X'], [4, 'B', 'b@demo.test', 'Y'], [5, 'Rao, C', 'c@demo.test', 'Ops']]);
  assert.deepEqual(splitRow('"say ""hi""",x'), ['say "hi"', 'x']);
});

test('flags blank names, bad e-mails, duplicates and the organiser', () => {
  const { rows } = parseList('A,a@demo.test\n,b@demo.test\nC,c@demo\nD,A@DEMO.test\nE,\nK,dev@demo.test');
  const r = checkList(rows, { organiser: 'dev@demo.test' });
  assert.equal(r.ready, 1); assert.equal(r.bad, 5);
  assert.deepEqual(r.rows.map(x => x.issues[0] || ''), ['', 'Name is blank', 'Not a valid e-mail', 'Same e-mail as line 1', 'E-mail is blank', 'The developer is organiser only, not in the draw']);
});

test('adding to the list flags people already on it', () => {
  const r = checkList(parseList('A,a@demo.test').rows, { existing: ['A@demo.test'] });
  assert.deepEqual(r.rows[0].issues, ['Already on the list']);
});

test('the template file has a BOM and the header only', async () => {
  const fs = await import('node:fs');
  const p = new URL('../web/Secret-Santa_Employee_List_Template.csv', import.meta.url);
  const b = fs.readFileSync(p);
  assert.deepEqual([...b.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(b.subarray(3).toString('utf8'), 'Name,Email,Department\r\n');
});
