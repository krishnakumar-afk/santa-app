// Tests for the dashboard's list check (web/js/validate.js).  Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseList, checkList, splitRow } from '../web/js/validate.js';

test('header row skipped, tabs and quoted CSV understood', () => {
  const { rows, headerSkipped } = parseList('\ufeffName,Email,Department,Employee Code\r\nA,a@demo.test,X,E1\n\nB\tb@demo.test\tY\tE2\n"Rao, C",C@Demo.test,Ops,E3');
  assert.equal(headerSkipped, true);
  assert.deepEqual(rows.map(r => [r.line, r.name, r.email, r.dept, r.code]), [[2, 'A', 'a@demo.test', 'X', 'E1'], [4, 'B', 'b@demo.test', 'Y', 'E2'], [5, 'Rao, C', 'c@demo.test', 'Ops', 'E3']]);
  assert.deepEqual(splitRow('"say ""hi""",x'), ['say "hi"', 'x']);
});

test('flags blank names, bad e-mails, duplicates and the organiser', () => {
  const { rows } = parseList('A,a@demo.test,,E1\n,b@demo.test,,E2\nC,c@demo,,E3\nD,A@DEMO.test,,E4\nE,,,E5\nK,dev@demo.test,,E6\nL,l@demo.test\nM,m@demo.test,,e1');
  const r = checkList(rows, { organiser: 'dev@demo.test' });
  assert.equal(r.ready, 1); assert.equal(r.bad, 7);
  assert.deepEqual(r.rows.map(x => x.issues[0] || ''), ['', 'Name is blank', 'Not a valid e-mail', 'Same e-mail as line 1', 'E-mail is blank', 'The developer is organiser only, not in the draw', 'Employee Code is blank (it is their password)', 'Same Employee Code as line 1']);
});

test('adding to the list flags people already on it', () => {
  const r = checkList(parseList('A,a@demo.test,,E1\nB,b@demo.test,,E9').rows, { existing: ['A@demo.test'], existingCodes: ['e9'] });
  assert.deepEqual(r.rows[0].issues, ['Already on the list']);
  assert.deepEqual(r.rows[1].issues, ['Employee Code already on the list']);
});

test('the template file has a BOM and the header only', async () => {
  const fs = await import('node:fs');
  const p = new URL('../web/Secret-Santa_Employee_List_Template.csv', import.meta.url);
  const b = fs.readFileSync(p);
  assert.deepEqual([...b.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(b.subarray(3).toString('utf8'), 'Name,Email,Department,Employee Code\r\n');
});
