// The employee-list check, run in the dashboard before anything is sent to the script.
// The script runs the same checks again (checkRows_ in apps-script/Code.gs); it has the final say.

export const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;

/** Split one line: tab-separated (pasted from a spreadsheet) or CSV with optional "quoted, fields". */
export function splitRow(line) {
  if (line.includes('\t')) return line.split('\t').map(s => s.trim());
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Parse pasted text or a CSV file: Name, Email, Department, Employee Code. Blank lines are ignored; a first row of "Name, Email…" is skipped. */
export function parseList(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/);
  const rows = []; let headerSkipped = false;
  lines.forEach((l, i) => {
    if (!l.trim()) return;
    const c = splitRow(l);
    if (!rows.length && !headerSkipped && /^name$/i.test(c[0] || '') && /^e-?mail/i.test(c[1] || '')) { headerSkipped = true; return; }
    rows.push({ line: i + 1, name: c[0] || '', email: (c[1] || '').trim().toLowerCase(), dept: c[2] || '', code: (c[3] || '').trim() });
  });
  return { rows, headerSkipped };
}

/**
 * Flag blank names, bad e-mails, duplicate e-mails (also against `existing`), and the organiser.
 * Returns rows with an `issues` array, plus counts.
 */
export function checkList(rows, { existing = [], existingCodes = [], organiser = '' } = {}) {
  const seen = new Map(existing.map(e => [String(e).toLowerCase(), 'already on the list']));
  const codes = new Map(existingCodes.map(c => [String(c).toLowerCase(), 'already on the list']));
  const out = rows.map(r => {
    const issues = [];
    if (!r.name.trim()) issues.push('Name is blank');
    if (!r.email) issues.push('E-mail is blank');
    else if (!EMAIL_RE.test(r.email)) issues.push('Not a valid e-mail');
    else if (seen.has(r.email)) issues.push(seen.get(r.email) === 'already on the list' ? 'Already on the list' : 'Same e-mail as line ' + seen.get(r.email));
    else seen.set(r.email, r.line);
    if (organiser && r.email === organiser.toLowerCase()) issues.push('The developer is organiser only, not in the draw');
    const code = String(r.code || '').trim().toLowerCase();
    if (!code) issues.push('Employee Code is blank (it is their password)');
    else if (codes.has(code)) issues.push(codes.get(code) === 'already on the list' ? 'Employee Code already on the list' : 'Same Employee Code as line ' + codes.get(code));
    else codes.set(code, r.line);
    return { ...r, issues };
  });
  const bad = out.filter(r => r.issues.length).length;
  return { rows: out, ready: out.length - bad, bad };
}
