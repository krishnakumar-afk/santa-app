// HR dashboard: roster, checks, draw, e-mails through HR's SMTP account, progress. HR never sees who buys for whom.
import { $, $$, esc, ic, ini, colorOf, fmtDate, ago, toast, confetti, busy, hrLogin, useSession, signOut, currentUser, api, sendMail, DEV } from './core.js';
useSession('hr');
import { parseList, checkList } from './validate.js';

const S = { user: null, ov: null, view: 'dash', filter: 'all', dept: '', q: '', importOpen: false, importText: '', importMode: 'replace', importIn: true, mail: null, prevKind: 'invite', draftSamples: null, pick: new Set(), pickQ: '' };
const STAGES = [['bulb', 'Thinking'], ['cart', 'Bought'], ['box', 'Wrapped'], ['gift', 'Ready']];
const app = $('#app');

/* ---------------------------------------------------------------- start */
async function start() {
  S.user = currentUser();
  if (!S.user) {
    app.innerHTML = '<div class="center" id="si"></div>';
    S.user = await hrLogin($('#si'));
  }
  app.innerHTML = '<div class="loading"><span class="spin"></span>Loading the dashboard…</div>';
  try {
    const who = await api('whoami');
    if (!who.hr) { signOut(); toast('This e-mail is no longer an HR account.', 'lock'); return start(); }
    await refresh();
  } catch (e) { fail(e); }
}
function fail(e) {
  if (e.code === 'signin') { toast(e.message, 'shield'); return start(); }
  app.innerHTML = `<div class="center"><div class="card signin"><div class="si-ic" style="background:var(--berry-soft);color:var(--berry)">${ic('alert', 'lg')}</div><h2>Something went wrong</h2><p class="muted">${esc(e.message)}</p><button class="btn b-berry" id="again">${ic('refresh')}Try again</button></div></div>`;
  $('#again').onclick = start;
}
async function refresh() {
  S.ov = await api('hr.overview');
  render();
}
/** Run an action, show its error as a toast, refresh afterwards. */
async function act(fn, btn, label) {
  busy(btn, true, label);
  try { const r = await fn(); await refresh(); return r; }
  catch (e) { if (e.code === 'signin') return fail(e); toast(e.message, 'alert'); }
  finally { busy(btn, false); }
}

/* ---------------------------------------------------------------- derived */
const inDrawList = () => S.ov.people.filter(p => p.active === 'Yes');
/** Only people in the roster can block the draw; a broken row nobody picked does not. */
const flagged = () => inDrawList().filter(p => p.issues.length);
const sentOut = () => !!S.ov.sentAt;
const drawn = () => S.ov.drawn > 0;
function statusOf(p) {
  if (p.active === 'Left') return ['c-out', 'Left'];
  if (p.active !== 'Yes') return ['c-out', 'Not picked'];
  if (p.issues.length) return ['c-bad', 'Needs fixing'];
  if (p.bounced) return ['c-bounced', 'Bounced'];
  if (p.revealed) return ['c-revealed', 'Revealed'];
  if (p.opened) return ['c-opened', 'Opened'];
  if (p.sent) return ['c-sent', 'Sent'];
  if (p.inDraw) return ['c-drawn', 'Has a Santa'];
  return ['c-none', 'Ready'];
}

/* ---------------------------------------------------------------- shell */
const VIEWS = [['dash', 'chart', 'Dashboard'], ['emps', 'users', 'Employees'], ['draw', 'shuffle', 'The draw'], ['mail', 'send', 'E-mails'], ['mailset', 'mail', 'E-mail setup'], ['set', 'key', 'Settings']];
function render() {
  const ov = S.ov, fl = flagged().length, bounced = ov.people.filter(p => p.bounced).length;
  const badge = { emps: fl, mail: bounced + (drawn() && !sentOut() ? 0 : 0), dash: ov.reported.length };
  app.innerHTML = `<div class="shell">
  <nav class="side" aria-label="Sections">
    <div class="wm"><img class="rg-logo" src="/brand/rail-mark.png" alt="Ramagya Group" width="28" height="28"><span>Secret Santa</span></div>
    ${VIEWS.map(([k, i, l]) => `<button class="nv ${S.view === k ? 'on' : ''}" data-view="${k}" ${S.view === k ? 'aria-current="page"' : ''}>${ic(i)}<span>${l}</span>${badge[k] ? `<em class="bd">${badge[k]}</em>` : ''}</button>`).join('')}
    <div class="me"><span class="av" style="background:var(--night)">${esc(ini(S.user.email))}</span><div style="min-width:0"><b>HR</b><br><span class="muted" style="font-size:11px;word-break:break-all">${esc(S.user.email)}</span></div><button class="lnk out" id="signout">Sign out</button></div>
  </nav>
  <main class="main" id="main"><div class="mtop"><img class="rg-logo" src="/brand/rail-mark.png" alt="Ramagya Group" width="28" height="28">Secret Santa<span class="who">${esc(S.user.email)}</span></div><div id="view"></div></main>
</div>`;
  $$('.nv').forEach(b => b.onclick = () => { S.view = b.dataset.view; render(); window.scrollTo(0, 0); });
  $('#signout').onclick = () => { signOut(); start(); };
  ({ dash: vDash, emps: vEmps, draw: vDraw, mail: vMail, mailset: vMailSet, set: vSet })[S.view]();
}
const head = (t, sub, right = '') => `<div class="ph"><div><h4>${t}</h4><small>${sub}</small></div><div style="display:flex;gap:8px;flex-wrap:wrap">${right}</div></div>`;

/* ---------------------------------------------------------------- dashboard */
function vDash() {
  const ov = S.ov, people = inDrawList(), n = people.length;
  const sent = people.filter(p => p.sent).length, opened = people.filter(p => p.opened).length, revealed = people.filter(p => p.revealed).length;
  const wish = people.filter(p => p.wish).length, ready = ov.stages[3];
  const step = !n || flagged().length ? 0 : !drawn() ? 1 : !sentOut() || people.some(p => !p.sent) ? 2 : 3;
  const steps = [['Pick the roster', `${n} picked`, 'emps'], ['Run the draw', drawn() ? `${ov.drawn} have a Santa` : 'Not yet', 'draw'], ['Send the e-mails', sentOut() ? `${sent} of ${n} sent` : 'Not yet', 'mail'], ['Track and remind', `${revealed} revealed`, 'dash']];
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const notOpened = people.filter(p => p.sent && !p.revealed && !p.bounced).length;
  $('#view').innerHTML = head(esc(ov.settings.event), `Gift day ${fmtDate(ov.settings.giftDay)} · Budget ${esc(ov.settings.currency)}${esc(ov.settings.budget)} · ${esc(ov.settings.where)}`, `<button class="btn b-line b-sm" id="reload">${ic('refresh')}Refresh</button>`) +
  (!ov.hrAccounts ? `<div class="msg m-bad" style="margin-bottom:12px">${ic('alert')}<span>No HR account yet, so only the developer can open this page. <button class="lnk" id="toHr">Add HR's e-mail in Settings</button></span></div>` : '') +
  `<div class="steps">${steps.map(([t, s, v], i) => `<button class="stp ${i < step ? 'done' : ''} ${i === step ? 'cur' : ''}" data-go="${v}"><span class="no">${i < step ? ic('check') : i + 1}</span><span>${t}<small>${s}</small></span></button>`).join('')}</div>
  <div class="kpis">
    ${[['In the roster', n, ''], ['E-mails sent', sent, pct(sent, n)], ['Opened their link', opened, pct(opened, n)], ['Revealed their person', revealed, pct(revealed, n)]].map(([l, v, p]) => `<div class="kpi"><span>${l}</span><b>${v}</b>${p !== '' ? `<div class="bar"><i style="width:${p}%;background:var(--pine)"></i></div>` : ''}</div>`).join('')}
  </div>
  <div class="g2">
    <div class="box"><div class="bh">${ic('gift')} Gifts</div>
      ${STAGES.map(([i, l], k) => `<div class="mini"><span>${ic(i)} ${l}</span><b>${ov.stages[k]}</b></div>`).join('')}
      <div class="bar" style="height:8px">${STAGES.map((_, k) => `<i style="width:${pct(ov.stages[k], n)}%;background:${['#e3dbcf', 'var(--gold)', 'var(--sky)', 'var(--pine)'][k]}"></i>`).join('')}</div>
      <div class="muted" style="font-size:12px;margin-top:8px">${ready} of ${n} gifts ready. Counts only: you never see whose gift is whose.</div></div>
    <div class="box"><div class="bh">${ic('heart')} Activity</div>
      <div class="mini"><span>Wish lists filled</span><b>${wish} of ${n}</b></div>
      <div class="mini"><span>Anonymous messages</span><b>${ov.messages}</b></div>
      <div class="mini"><span>Links opened by the wrong account (blocked)</span><b>${ov.wrongOpens}</b></div>
      <div class="mini"><span>Bounced e-mails</span><b>${people.filter(p => p.bounced).length}</b></div>
      ${notOpened ? `<button class="btn b-gold b-sm" id="remind" style="margin-top:8px">${ic('bell')}Remind ${notOpened} who have not revealed</button>` : ''}</div>
  </div>
  <div class="box" style="margin-top:12px"><div class="bh">${ic('flag')} Reported messages</div>
    ${ov.reported.length ? ov.reported.map(r => `<div class="fi"><span class="d">${ago(r.reportedAt)}</span><div><b>${esc(r.from)} wrote:</b> ${esc(r.text)}</div></div>`).join('') + '<div class="muted" style="font-size:12px;margin-top:6px">The sender is not shown. For a real complaint, the developer can look it up.</div>' : '<div class="muted" style="font-size:13px">Nothing reported.</div>'}
  </div>`;
  $$('[data-go]').forEach(b => b.onclick = () => { S.view = b.dataset.go; render(); });
  $('#reload').onclick = e => act(() => 0, e.currentTarget);
  const th = $('#toHr'); if (th) th.onclick = () => { S.view = 'set'; render(); setTimeout(() => $('#f_hr')?.focus(), 0); };
  const rm = $('#remind'); if (rm) rm.onclick = () => sendFlow({ which: 'remind', reminder: true });
}

/* ---------------------------------------------------------------- employees and the roster */
function matches(p) {
  const q = S.q.toLowerCase();
  const f = S.filter;
  return (f === 'all' || (f === 'in' && p.active === 'Yes') || (f === 'out' && p.active === 'No') || (f === 'flag' && p.issues.length) || (f === 'bounce' && p.bounced)) &&
    (!S.dept || p.dept === S.dept) && (!q || (p.name + ' ' + p.email + ' ' + p.dept + ' ' + p.code).toLowerCase().includes(q));
}
function vEmps() {
  const ov = S.ov, locked = sentOut();
  const list = ov.people.filter(matches);
  const depts = [...new Set(ov.people.map(p => p.dept).filter(Boolean))].sort();
  const pickable = list.filter(p => p.active !== 'Left');
  const toAdd = pickable.filter(p => p.active !== 'Yes'), toRemove = pickable.filter(p => p.active === 'Yes');
  const n = inDrawList().length, total = ov.people.filter(p => p.active !== 'Left').length;
  const fixCount = ov.people.filter(p => p.issues.length && p.active !== 'Left').length;
  const right = locked ? `<button class="btn b-berry b-sm" id="late">${ic('userplus')}Add a late joiner</button>` : `<button class="btn b-berry b-sm" id="openImp">${ic('userplus')}Add people</button>`;
  const sub = locked ? `${n} in the roster · the e-mails are out, so the roster is locked` : `<b>${n} of ${total}</b> picked for the roster. Only the people you pick are in the draw and get an e-mail.`;
  const chips = [['all', `All (${total})`], ['in', `In the roster (${n})`], ['out', 'Not picked'], ['flag', `Needs fixing (${fixCount})`]];
  if (locked) chips.push(['bounce', 'Bounced']);
  const rows = list.map(p => {
    const [c, l] = statusOf(p);
    const pick = !locked && p.active !== 'Left';
    const box = pick ? `<input type="checkbox" class="rchk" data-pick="${esc(p.email)}" ${p.active === 'Yes' ? 'checked' : ''} aria-label="${esc(p.name || p.email)} is in the roster">` : '';
    const iss = p.issues.length && p.active !== 'Left'
      ? `<div class="iss ${p.active === 'Yes' ? '' : 'soft'}">${ic('alert')}${esc(p.issues.join(' · '))}${p.active === 'Yes' ? '' : ' · not picked, so it does not block the draw'}</div>` : '';
    return `<div class="erow ${p.active !== 'Yes' ? 'off' : ''}"><div class="nm0">${box}<span class="av" style="background:${colorOf(p.email)}">${esc(ini(p.name))}</span><span>${esc(p.name) || '<i class="muted">No name</i>'}</span></div><div class="em">${esc(p.email)}</div><div class="dp">${esc(p.dept)}${p.code ? `<span class="code">${esc(p.code)}</span>` : ''}</div><div class="stc"><span class="chip ${c}">${l}</span></div><div class="act">${rowActions(p, locked)}</div>${iss}</div>`;
  }).join('');
  const table = `<div class="tb"><input class="inp" id="q" placeholder="Search name, e-mail, department, code" value="${esc(S.q)}" style="flex:1;min-width:180px" aria-label="Search">
    ${depts.length > 1 ? `<select class="inp" id="dept" aria-label="Department"><option value="">All departments</option>${depts.map(d => `<option ${S.dept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>` : ''}</div>
  <div class="tb">${chips.map(([k, l]) => `<button class="fchip ${S.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
  ${!locked ? `<div class="rbar"><span>${list.length === ov.people.length ? 'Everyone shown' : `${list.length} shown`}</span><button class="btn b-pine b-sm" id="pickAll" ${toAdd.length ? '' : 'disabled'}>${ic('check')}Pick ${toAdd.length} shown</button><button class="btn b-line b-sm" id="dropAll" ${toRemove.length ? '' : 'disabled'}>${ic('x')}Remove ${toRemove.length} shown</button></div>` : ''}
  <div class="etable"><div class="erow h"><div>${locked ? '' : 'Roster · '}Name</div><div>E-mail</div><div>Department · code</div><div>Status</div><div></div></div>${rows || '<div class="empty-state">No one matches.</div>'}</div>`;
  const empty = `<div class="card empty-state">${ic('users', 'lg')}<p><b>No one on the list yet</b></p><p>Paste names and e-mails from a spreadsheet, or upload the CSV template.</p><button class="btn b-berry" id="openImp2">${ic('userplus')}Add people</button></div>`;
  $('#view').innerHTML = head(locked ? 'Employees' : 'Employees and roster', sub, right) +
    (S.importOpen && !locked ? importer() : '') + (ov.people.length ? table : (S.importOpen ? '' : empty));
  const oi = $('#openImp') || $('#openImp2'); if (oi) oi.onclick = () => { S.importOpen = true; render(); };
  const late = $('#late'); if (late) late.onclick = () => lateJoiner();
  const qi = $('#q'); if (qi) qi.oninput = () => { S.q = qi.value; const pos = qi.selectionStart; vEmps(); const nq = $('#q'); nq.focus(); nq.setSelectionRange(pos, pos); };
  const ds = $('#dept'); if (ds) ds.onchange = () => { S.dept = ds.value; vEmps(); };
  $$('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; vEmps(); });
  $$('[data-pick]').forEach(b => b.onchange = () => setRoster([b.dataset.pick], b.checked, () => { b.checked = !b.checked; }));
  const pa = $('#pickAll'); if (pa) pa.onclick = () => setRoster(toAdd.map(p => p.email), true, null, pa);
  const da = $('#dropAll'); if (da) da.onclick = () => setRoster(toRemove.map(p => p.email), false, null, da);
  $$('[data-fix]').forEach(b => b.onclick = () => fixEmail(b.dataset.fix));
  $$('[data-bounce]').forEach(b => b.onclick = () => act(() => api('hr.markBounced', { email: b.dataset.bounce }), b));
  $$('[data-leave]').forEach(b => b.onclick = () => leave(b.dataset.leave));
  $$('[data-late]').forEach(b => b.onclick = () => lateJoiner(b.dataset.late));
  if (S.importOpen && !locked) bindImporter();
}
function rowActions(p, locked) {
  if (!locked) return '';
  if (!p.inDraw) return p.active === 'Left' ? '' : `<button class="lnk" data-late="${esc(p.email)}">Add to the draw</button>`;
  return `${p.bounced ? '' : `<button class="lnk" data-bounce="${esc(p.email)}">Mark bounced</button>`}<button class="lnk" data-fix="${esc(p.email)}">Fix e-mail</button><button class="lnk" data-leave="${esc(p.email)}">Leaves</button>`;
}
/** Put people in or out of the roster (one or many). Before the e-mails go out this clears an existing draw. */
async function setRoster(emails, on, undo, btn) {
  if (!emails.length) return;
  if (drawn() && !await confirmDlg('Clear the draw?', 'The draw has been run but no e-mails are out yet. Changing the roster clears it, and you run it again.', 'Change and clear the draw')) { if (undo) undo(); return; }
  const r = await act(() => api('hr.setRoster', { emails, active: on }), btn);
  if (!r) { if (undo) undo(); return; }
  if (emails.length > 1) toast(`${r.changed} ${on ? 'picked' : 'removed'}. ${r.inRoster} in the roster.`, on ? 'check' : 'x');
  if (r.drawCleared) toast('The draw was cleared. Run it again when the roster is ready.', 'refresh');
}

/* importer */
function importer() {
  return `<div class="card importer" style="margin-bottom:14px"><div class="bh" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>${ic('userplus')} Add people</b><button class="lnk" id="impClose">Close</button></div>
  <div class="g2" style="gap:14px"><div>
    <label class="muted" for="impTa" style="font-size:12px;font-weight:700">Paste rows: Name, Email, Department, Employee Code (one person per line)</label>
    <textarea id="impTa" spellcheck="false" placeholder="Name,Email,Department,Employee Code&#10;Aarav Mehta,aarav.mehta@demo.test,Finance,E1001">${esc(S.importText)}</textarea>
    <div class="drop" id="drop" tabindex="0" role="button">${ic('sheet')} Or drop the CSV file here, or click to choose it<input type="file" id="file" accept=".csv,text/csv,.txt" hidden></div>
    <div style="font-size:12px;margin:6px 0 0"><a href="/Secret-Santa_Employee_List_Template.csv" download>${ic('sheet')} Download the template</a> (Name, Email, Department, Employee Code. Each person gets a random password, kept in the sheet's Password column)</div>
    <label style="display:flex;gap:8px;align-items:center;font-size:13px;margin:8px 0 0;cursor:pointer"><input type="checkbox" id="impIn" ${S.importIn ? 'checked' : ''}> Put them in the roster now (untick to pick later)</label>
    <div class="seg" role="radiogroup" aria-label="Import mode">${[['replace', 'Replace the list'], ['add', 'Add to the list']].map(([k, l]) => `<button role="radio" aria-checked="${S.importMode === k}" data-mode="${k}" class="${S.importMode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  </div><div><div class="chksum" id="impSum"></div><div class="chkl" id="impList"></div>
    <button class="btn b-berry" id="impSave" style="margin-top:10px;width:100%">${ic('check')}Save the list</button>
    <div class="muted" style="font-size:12px;margin-top:6px">Every row is checked here and again by the sheet's script before it is saved.</div></div></div></div>`;
}
function bindImporter() {
  const ta = $('#impTa');
  const check = () => {
    S.importText = ta.value;
    const { rows, headerSkipped } = parseList(ta.value);
    const existing = S.importMode === 'add' ? S.ov.people.map(p => p.email) : [];
    const existingCodes = S.importMode === 'add' ? S.ov.people.map(p => p.code).filter(Boolean) : [];
    const r = checkList(rows, { existing, existingCodes });
    $('#impSum').innerHTML = rows.length ? `<b>${rows.length}</b> row${rows.length === 1 ? '' : 's'} · <span class="chip c-ok">${ic('check')}${r.ready} ready</span> · <span class="chip ${r.bad ? 'c-bad' : 'c-none'}">${ic(r.bad ? 'alert' : 'check')}${r.bad} need${r.bad === 1 ? 's' : ''} fixing</span>${headerSkipped ? ' <span class="muted" style="font-size:12px">· header skipped</span>' : ''}` : '<span class="muted">Paste rows or drop a CSV to check them.</span>';
    const total = S.importMode === 'add' ? inDrawList().length + r.ready : r.ready;
    $('#impList').innerHTML = (rows.length && total < 3 ? `<div class="msg m-bad">${ic('alert')} The draw needs at least 3 people.</div>` : '') +
      r.rows.filter(x => x.issues.length).map(x => `<div class="ci"><span class="rn">Line ${x.line}</span><span class="n">${ic('x')}</span><span class="tx">${esc(x.issues.join(' · '))}<br><span class="muted">${esc(x.name || '(no name)')} · ${esc(x.email || '(no e-mail)')}</span></span></div>`).join('');
    $('#impSave').disabled = !rows.length || r.bad > 0;
    return { rows: r.rows, bad: r.bad };
  };
  ta.oninput = check; check();
  $('#impIn').onchange = e => { S.importIn = e.target.checked; };
  $('#impClose').onclick = () => { S.importOpen = false; render(); };
  $$('[data-mode]').forEach(b => b.onclick = () => { S.importMode = b.dataset.mode; vEmps(); });
  const drop = $('#drop'), file = $('#file');
  const read = f => { if (!f) return; if (f.size > 2e6) return toast('That file is too big for a staff list.', 'alert'); const rd = new FileReader(); rd.onload = () => { ta.value = String(rd.result); check(); toast(`Loaded ${f.name}`, 'sheet'); }; rd.readAsText(f, 'utf-8'); };
  drop.onclick = () => file.click(); drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
  file.onchange = () => read(file.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
  drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); read(e.dataTransfer.files[0]); };
  $('#impSave').onclick = async e => {
    const { rows, bad } = check(); if (bad) return;
    if (S.importMode === 'replace' && S.ov.people.length && !await confirmDlg('Replace the whole list?', `The current ${S.ov.people.length} people are replaced by these ${rows.length}.${drawn() ? ' The draw is cleared too.' : ''}`, 'Replace')) return;
    if (S.importMode === 'add' && drawn() && !await confirmDlg('Clear the draw?', 'Adding people before the e-mails go out clears the draw, and you run it again.', 'Add and clear the draw')) return;
    const r = await act(() => api('hr.saveEmployees', { rows: rows.map(({ name, email, dept, code }) => ({ name, email, dept, code })), mode: S.importMode, inRoster: S.importIn }), e.currentTarget, 'Saving…');
    if (!r) return;
    if (!r.saved) { toast('The script found problems. Check the flagged rows.', 'alert'); return; }
    S.importOpen = false; S.importText = '';
    render();
    toast(`Saved. ${r.total} on the list${r.skipped ? `, ${r.skipped} already there` : ''}.${r.drawCleared ? ' The draw was cleared.' : ''}`, 'check');
  };
}

/* ---------------------------------------------------------------- the draw */
function vDraw() {
  const n = inDrawList().length, fl = flagged().length, locked = sentOut();
  const can = n >= 3 && !fl && !locked;
  const why = locked ? 'The e-mails are out. Use "Add a late joiner" or "Leaves" on Employees for changes.' : fl ? `${fl} row${fl === 1 ? '' : 's'} need fixing on Employees first.` : n < 3 ? 'Pick at least 3 people for the roster on Employees.' : '';
  $('#view').innerHTML = head('The draw', 'One closed loop: each person buys for the next, the last for the first.') +
  `<div class="g21"><div class="box" style="text-align:center;padding:22px">
    <div class="avgrid" id="ring" style="margin-bottom:16px">${inDrawList().map(p => `<div class="avc ${drawn() ? 'got' : ''}"><span class="av" style="background:${colorOf(p.email)}">${esc(ini(p.name))}<span class="env" style="background:var(--pine)">${ic('lock')}</span></span>${esc(p.name.split(' ')[0])}</div>`).join('')}</div>
    ${drawn() ? `<div class="msg m-ok">${ic('check')} <b>${S.ov.drawn} people have a Secret Santa.</b> Drawn ${ago(S.ov.drawAt)}. The pairs are encrypted in the sheet; no screen shows them.</div>` : ''}
    ${why ? `<div class="msg m-info">${ic('alert')} ${esc(why)}</div>` : ''}
    <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
      ${!drawn() ? `<button class="btn b-berry" id="run" ${can ? '' : 'disabled'}>${ic('shuffle')}Run the draw</button>` : ''}
      ${drawn() && !locked ? `<button class="btn b-line" id="redo">${ic('refresh')}Clear and draw again</button><button class="btn b-pine" id="toMail">${ic('mail')}Next: send the e-mails</button>` : ''}
    </div></div>
    <div class="box"><div class="bh">${ic('shield')} What the script does</div>
      <div class="checks">${['Shuffles everyone with a secure random shuffle', 'Joins them into one closed loop', 'Checks: nobody gets themselves, nobody is left out, no two people just swap', 'Encrypts each pair before saving it', 'Gives every person a personal link code'].map(t => `<div>${ic('check')}<span>${t}</span></div>`).join('')}</div>
      <div class="muted" style="font-size:12.5px;margin-top:8px">You see how many have a Santa, never the pairs. Not even the sheet shows them.</div></div></div>`;
  const run = $('#run'); if (run) run.onclick = async () => {
    run.disabled = true;
    const avs = $$('#ring .avc'); const order = avs.map(a => a.innerHTML);
    let t = 0; const iv = setInterval(() => { avs.forEach(a => { a.innerHTML = order[Math.floor(Math.random() * order.length)]; }); if (++t > 14) clearInterval(iv); }, 90);
    const r = await act(() => api('hr.draw'));
    clearInterval(iv);
    if (r) { confetti(); toast(`Done. ${r.drawn} people have a Secret Santa.`, 'shuffle'); }
  };
  const redo = $('#redo'); if (redo) redo.onclick = async () => { if (await confirmDlg('Clear the draw?', 'Nobody has been told anything yet, so nothing is lost. Run it again afterwards.', 'Clear it')) act(() => api('hr.clearDraw'), redo); };
  const tm = $('#toMail'); if (tm) tm.onclick = () => { S.view = 'mail'; render(); };
}

/* ---------------------------------------------------------------- e-mails */
function vMail() {
  const ov = S.ov, m = S.mail, people = inDrawList().filter(p => p.inDraw), unsent = people.filter(p => !p.sent), bounced = people.filter(p => p.bounced);
  if (!m) { $('#view').innerHTML = head('E-mails', 'Loading…'); loadMail().then(() => S.view === 'mail' && vMail()); return; }
  const ready = m.smtp.ready, sample = m.samples.invite;
  const from = ready ? `${esc(m.smtp.fromName || ov.settings.event)} &lt;${esc(m.smtp.user)}&gt;` : '';
  $('#view').innerHTML = head('E-mails', ready ? `Sent from ${from}, one personal link per person.` : 'Set up the sending account first.', `<button class="btn b-line b-sm" id="toSetup">${ic('mail')}E-mail setup</button>`) +
  (!ready ? `<div class="card empty-state">${ic('mail', 'lg')}<p><b>No sending account yet</b></p><p>Enter the e-mail ID and password the e-mails go out from, then send yourself a test.</p><button class="btn b-berry" id="toSetup2">${ic('key')}Set up e-mail</button></div>` :
  !drawn() ? `<div class="card empty-state">${ic('shuffle', 'lg')}<p><b>Run the draw first</b></p><button class="btn b-berry" id="toDraw">Go to the draw</button></div>` :
  `<div class="g21"><div class="stack16">
    <div class="box"><div class="bh">${ic('send')} Send</div>
      <div class="mini"><span>Not sent yet</span><b>${unsent.length}</b></div>
      <div class="mini"><span>Sent</span><b>${people.length - unsent.length}</b></div>
      <div class="mini"><span>Bounced</span><b>${bounced.length}</b></div>
      ${unsent.length ? `<button class="btn b-berry" id="sendAll" style="width:100%;margin-top:10px">${ic('send')}Send ${unsent.length} e-mail${unsent.length === 1 ? '' : 's'}</button>` : `<div class="msg m-ok">${ic('check')} Everyone has their e-mail.</div>`}
      <div class="muted" style="font-size:12px;margin-top:8px">${m.smtp.testedAt ? `Test e-mail went through ${ago(m.smtp.testedAt)}.` : `<b>Tip:</b> send yourself a test from E-mail setup first.`} The links open only for the person they were sent to.</div>
    </div>
    ${bounced.length ? `<div class="box"><div class="bh">${ic('alert')} Bounced</div>${bounced.map(p => `<div class="mini"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(p.name)} · <span class="muted">${esc(p.email)}</span></span><button class="btn b-line b-xs" data-fix="${esc(p.email)}">Fix and resend</button></div>`).join('')}</div>` : ''}
    <div class="box"><div class="bh">${ic('bell')} Reminders</div><div class="muted" style="font-size:13px">For people who have the e-mail but have not revealed their person yet.</div>
      <button class="btn b-gold b-sm" id="remind" style="margin-top:8px" ${people.some(p => p.sent && !p.revealed && !p.bounced) ? '' : 'disabled'}>${ic('bell')}Send reminders</button></div>
    ${pickBox(people)}
  </div>
  ${mailPreview(sample, 'Preview. Each person gets their own name and link.')}</div>`);
  [['#toSetup', 'mailset'], ['#toSetup2', 'mailset'], ['#toDraw', 'draw']].forEach(([id, v]) => { const b = $(id); if (b) b.onclick = () => { S.view = v; render(); }; });
  const sa = $('#sendAll'); if (sa) sa.onclick = () => sendFlow({ which: 'unsent' });
  const rm = $('#remind'); if (rm) rm.onclick = () => sendFlow({ which: 'remind', reminder: true });
  $$('[data-fix]').forEach(b => b.onclick = () => fixEmail(b.dataset.fix));
  bindPick(people);
}

/* Send to the people HR ticks: a first e-mail for anyone not sent yet, or the same e-mail again for someone who already had it. */
function pickShown(people) {
  const q = S.pickQ.trim().toLowerCase();
  return q ? people.filter(p => (p.name + ' ' + p.email + ' ' + (p.dept || '')).toLowerCase().includes(q)) : people;
}
function pickRows(people) {
  const shown = pickShown(people);
  if (!shown.length) return '<div class="muted" style="font-size:12.5px;padding:8px 2px">Nobody matches.</div>';
  return shown.map(p => {
    const tag = p.bounced ? '<span class="pk-tag bad">Bounced</span>' : p.sent ? '<span class="pk-tag ok">Sent</span>' : '<span class="pk-tag">Not sent</span>';
    return `<label class="ci pk"><input type="checkbox" class="rchk" data-sel="${esc(p.email)}" ${S.pick.has(p.email) ? 'checked' : ''}><span class="tx"><b>${esc(p.name || p.email)}</b><br><span>${esc(p.email)}${p.dept ? ' · ' + esc(p.dept) : ''}</span></span>${tag}</label>`;
  }).join('');
}
function pickBox(people) {
  return `<div class="box"><div class="bh">${ic('users')} Choose who gets it</div>
    <div class="muted" style="font-size:12.5px;margin-bottom:8px">Tick people to send only to them. Someone who already has the e-mail gets it again.</div>
    <input type="search" id="pickQ" class="pk-q" placeholder="Search name, e-mail or department" value="${esc(S.pickQ)}" aria-label="Search people">
    <div class="rbar" style="margin:0 0 4px"><button type="button" class="btn b-line b-xs" id="pickShown">Tick all shown</button><button type="button" class="btn b-line b-xs" id="pickNone">Clear</button></div>
    <div class="chkl" id="pickList">${pickRows(people)}</div>
    <button class="btn b-berry" id="sendPicked" style="width:100%;margin-top:10px">${ic('send')}<span id="pickN"></span></button></div>`;
}
function bindPick(people) {
  const list = $('#pickList'); if (!list) return;
  const emails = new Set(people.map(p => p.email));
  [...S.pick].forEach(e => { if (!emails.has(e)) S.pick.delete(e); });
  const count = () => { const n = S.pick.size, b = $('#sendPicked'); $('#pickN').textContent = n ? `Send to ${n} selected` : 'Tick people to send'; b.disabled = !n; };
  const bindRows = () => $$('[data-sel]').forEach(c => c.onchange = () => { c.checked ? S.pick.add(c.dataset.sel) : S.pick.delete(c.dataset.sel); count(); });
  const rows = () => { list.innerHTML = pickRows(people); bindRows(); count(); };
  $('#pickQ').oninput = (e) => { S.pickQ = e.target.value; rows(); };
  $('#pickShown').onclick = () => { pickShown(people).forEach(p => S.pick.add(p.email)); rows(); };
  $('#pickNone').onclick = () => { S.pick.clear(); rows(); };
  $('#sendPicked').onclick = async () => {
    const chosen = people.filter(p => S.pick.has(p.email)), again = chosen.filter(p => p.sent).length;
    await sendFlow({ emails: chosen.map(p => p.email), title: `Send to ${chosen.length} selected?${again ? ` (${again} already had it and will get it again)` : ''}` });
    S.pick.clear();
    if (S.view === 'mail') vMail();
  };
  bindRows(); count();
}
function mailPreview(msg, note) {
  return `<div class="mailprev" id="mprev"><div class="mh"><b>To:</b> ${esc(msg?.to)}<br><b>Subject:</b> ${esc(msg?.subject)}<br><span>${note}</span></div><iframe title="E-mail preview" sandbox="" style="width:100%;height:520px;border:0;background:#fbf7f1" srcdoc="${esc('<body style="margin:0;padding:14px;background:#fbf7f1">' + (msg?.html || '') + '</body>')}"></iframe></div>`;
}
async function loadMail() {
  try { S.mail = await api('hr.mailInfo'); } catch (e) { toast(e.message, 'alert'); S.mail = null; }
}

/** Ask the sending service to send to the given people a few at a time, showing progress. */
async function sendFlow({ which, emails, reminder = false, title }) {
  if (!S.mail) await loadMail();
  if (!S.mail?.smtp.ready) { toast('Set up the e-mail account first.', 'mail'); S.view = 'mailset'; render(); return; }
  let list;
  try { list = await api('hr.sendList', { which, emails }); } catch (e) { return toast(e.message, 'alert'); }
  const rec = list.recipients;
  if (!rec.length) return toast('Nobody to send to.', 'mail');
  const go = await confirmDlg(title || (reminder ? 'Send reminders?' : 'Send the e-mails?'), `${rec.length} e-mail${rec.length === 1 ? '' : 's'} will go out from <b>${esc(S.mail.smtp.user)}</b>. Keep this tab open until it finishes.`, `Send ${rec.length}`);
  if (!go) return;
  openDlg(`<h3>${ic('send')} Sending…</h3><div class="sendbar"><i id="sbar"></i></div><div class="muted" id="scount" style="font-size:13px"></div><div class="mlog" id="slog"></div><div class="row"><button class="btn b-line" id="sdone" disabled>Close</button></div>`, { lock: true });
  const names = Object.fromEntries(rec.map(r => [r.email, r.name]));
  const log = (email, err) => $('#slog').insertAdjacentHTML('afterbegin', `<div>${err ? `<span class="n">${ic('x')}</span>` : `<span class="y">${ic('check')}</span>`}<span>${esc(names[email] || '')} · ${esc(email)}${err ? ` · ${esc(err)}` : ''}</span></div>`);
  let ok = 0, bad = 0, done = 0, stop = '';
  for (let i = 0; i < rec.length && !stop; i += 5) {
    const chunk = rec.slice(i, i + 5).map(r => r.email);
    try {
      const r = await sendMail(reminder ? 'remind' : 'invite', chunk);
      r.sent.forEach(e => { ok++; log(e); }); r.failed.forEach(f => { bad++; log(f.email, f.error); });
    } catch (e) {
      (e.partial?.sent || []).forEach(x => { ok++; log(x); });
      (e.partial?.failed || []).forEach(f => { bad++; log(f.email, f.error); });
      stop = e.message;
    }
    done = Math.min(rec.length, i + 5);
    $('#sbar').style.width = Math.round(done / rec.length * 100) + '%';
    $('#scount').textContent = `${done} of ${rec.length} · ${ok} sent${bad ? ` · ${bad} failed` : ''}`;
  }
  $('#scount').innerHTML = stop
    ? `<div class="msg m-bad">${ic('alert')} Stopped: ${esc(stop)}</div>${ok} sent before it stopped. Fix the account in E-mail setup, then send again: only the people still waiting get it.`
    : `<b>Done.</b> ${ok} sent${bad ? `, ${bad} failed (marked as bounced so you can fix them)` : ''}.`;
  const d = $('#sdone'); d.disabled = false; d.onclick = () => closeDlg();
  if (ok && !bad && !stop) confetti();
  await loadMail();
  await refresh();
}
/** Send any queued "your person changed" notices now. HR only learns how many went. */
async function flushNotices() {
  try { const r = await sendMail('flush'); return r.notices; }
  catch { toast('The change notice is queued. It goes out with the next e-mail you send.', 'bell'); return 0; }
}

/* ---------------------------------------------------------------- e-mail setup */
const PRESETS = [['google', 'Google Workspace / Gmail', 'smtp.gmail.com', 587, 'starttls'], ['m365', 'Microsoft 365 / Outlook', 'smtp.office365.com', 587, 'starttls'], ['other', 'Other', '', 587, 'starttls']];
function vMailSet() {
  const m = S.mail;
  if (!m) { $('#view').innerHTML = head('E-mail setup', 'Loading…'); loadMail().then(() => S.view === 'mailset' && vMailSet()); return; }
  const a = m.smtp, s = m.settings;
  const preset = a.host ? (PRESETS.find(p => p[2] === a.host) || PRESETS[2])[0] : 'google';
  const state = !a.ready ? `<span class="chip c-none">Not set up</span>`
    : a.testError ? `<span class="chip c-bad">Last try failed</span>`
    : a.testedAt ? `<span class="chip c-revealed">${ic('check')}Working · tested ${ago(a.testedAt)}</span>`
    : `<span class="chip c-sent">Saved · not tested yet</span>`;
  const fld = (name, label, val, extra = '', type = 'text') => `<label class="field">${label}<input class="inp" name="${name}" type="${type}" value="${esc(val)}" ${extra}></label>`;
  $('#view').innerHTML = head('E-mail setup', 'The account the e-mails go out from, and what they say.') +
  `<div class="g21"><div class="stack16">
    <form class="box" id="acctForm" autocomplete="off"><div class="bh">${ic('key')} 1. Sending account <span style="margin-left:auto">${state}</span></div>
      ${a.testError ? `<div class="msg m-bad" style="margin-bottom:10px">${ic('alert')} ${esc(a.testError)}</div>` : ''}
      <div class="seg" role="radiogroup" aria-label="Mail provider" style="margin-bottom:10px">${PRESETS.map(p => `<button type="button" class="${preset === p[0] ? 'on' : ''}" data-preset="${p[0]}" role="radio" aria-checked="${preset === p[0]}">${p[1]}</button>`).join('')}</div>
      <div class="g2" style="gap:4px 14px">
        ${fld('user', 'E-mail ID (sends the e-mails)', a.user || S.user.email, 'required autocomplete="off"', 'email')}
        <label class="field">Password<span class="pw"><input class="inp" name="pass" id="pass" type="password" autocomplete="new-password" placeholder="${a.passSet ? 'Saved. Leave empty to keep it' : '16-letter App Password'}"><button type="button" class="lnk" id="pwShow" aria-label="Show password">${ic('eyeoff')}</button></span></label>
        ${fld('fromName', 'Sender name people see', a.fromName || s.signOff || 'HR Team', 'maxlength="60"')}
        ${fld('replyTo', 'Replies go to (optional)', a.replyTo, 'placeholder="same as the e-mail ID"', 'email')}
      </div>
      <details class="adv" ${preset === 'other' ? 'open' : ''}><summary>Server details</summary><div class="g2" style="gap:4px 14px;margin-top:6px">
        ${fld('host', 'SMTP server', a.host || 'smtp.gmail.com', 'required id="host"')}
        ${fld('port', 'Port', a.port || 587, 'required id="port" inputmode="numeric"')}
        <label class="field">Security<select class="inp" name="security" id="sec">${[['starttls', 'STARTTLS (port 587)'], ['ssl', 'SSL/TLS (port 465)'], ['none', 'None (not recommended)']].map(([v, l]) => `<option value="${v}" ${(a.security || 'starttls') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div></details>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn b-berry" type="submit">${ic('check')}Save account</button><button class="btn b-line" type="button" id="testMail" ${a.ready ? '' : 'disabled'}>${ic('send')}Send me a test e-mail</button></div>
      <div class="muted" style="font-size:12px;margin-top:8px">${a.updatedAt ? `Saved by ${esc(a.updatedBy)} ${ago(a.updatedAt)}. ` : ''}The password is kept encrypted by the sheet's script, never in the sheet and never shown again.</div>
    </form>
    <div class="box" id="helpBox"><div class="bh">${ic('shield')} Google Workspace or Gmail: use an App Password</div>
      <ol class="steps-ol"><li>Sign in to the sending account and turn on <b>2-Step Verification</b> (Google Account › Security).</li><li>Open <b>myaccount.google.com/apppasswords</b>, type a name such as "Secret Santa" and click Create.</li><li>Copy the 16-letter code into <b>Password</b> above and save. The normal password will not work.</li><li>If App passwords is missing, the Workspace admin has to allow 2-Step Verification for the account.</li></ol></div>
    <form class="box" id="wordForm"><div class="bh">${ic('clip')} 2. What the e-mail says</div>
      ${fld('E-mail subject', 'Subject of the first e-mail', s.subject, 'maxlength="100" required')}
      ${fld('Reminder subject', 'Subject of the reminder', s.remindSubject, 'maxlength="100" required')}
      <label class="field">Your message (optional, shown under the opening line)<textarea class="inp" name="E-mail message" rows="4" maxlength="600" placeholder="For example: Gifts are opened together at the staff party. Please keep it small and thoughtful.">${esc(s.message)}</textarea></label>
      ${fld('E-mail sign-off', 'Signed by', s.signOff, 'maxlength="60" required')}
      <button class="btn b-berry" type="submit">${ic('check')}Save wording</button>
      <div class="muted" style="font-size:12px;margin-top:8px">Budget, gift day, place and the gift box date come from <button type="button" class="lnk" id="toSet">Settings</button>.</div>
    </form>
    <div class="box"><div class="bh">${ic('mail')} Every e-mail contains</div>
      <ul class="has">${['A greeting with the person\'s first name', 'The opening line, then your message (first e-mail only)', 'A button with <b>their own private link</b>', '<b>Their own password</b> (random, from the sheet\'s Password column; the link opens only with it)', 'A note not to forward the e-mail', `The details from Settings: budget ${esc(s.currency)}${esc(s.budget)}, gift day, place${s.revealFrom ? ', gift box date' : ''}`, `"Keep it a secret!" and your sign-off (${esc(s.signOff)})`].map(t => `<li>${ic('check')}<span>${t}</span></li>`).join('')}</ul>
      <div class="muted" style="font-size:12px">It never says who buys for whom. Three kinds go out: the first e-mail, a reminder for people who have not opened their page, and "your person has changed" when someone joins or leaves late.</div></div>
  </div>
  <div><div class="seg" role="tablist" aria-label="Which e-mail" style="margin-bottom:10px">${[['invite', 'First e-mail'], ['remind', 'Reminder'], ['change', 'Person changed']].map(([k, l]) => `<button type="button" class="${S.prevKind === k ? 'on' : ''}" data-pk="${k}" role="tab" aria-selected="${S.prevKind === k}">${l}</button>`).join('')}</div>
    <div id="prevHost">${mailPreview(m.samples[S.prevKind], 'Preview with one person from your list. Each person gets their own.')}</div></div></div>`;

  const af = $('#acctForm');
  $$('[data-preset]').forEach(b => b.onclick = () => {
    const p = PRESETS.find(x => x[0] === b.dataset.preset);
    $$('[data-preset]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    if (p[2]) { $('#host').value = p[2]; $('#port').value = p[3]; $('#sec').value = p[4]; }
    $('.adv').open = p[0] === 'other';
    $('#helpBox').style.display = p[0] === 'google' ? '' : 'none';
  });
  if (preset !== 'google') $('#helpBox').style.display = 'none';
  $('#pwShow').onclick = () => { const i = $('#pass'); i.type = i.type === 'password' ? 'text' : 'password'; };
  $('#sec').onchange = e => { const port = $('#port'); if (e.target.value === 'ssl' && port.value === '587') port.value = 465; if (e.target.value === 'starttls' && port.value === '465') port.value = 587; };
  af.onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(af).entries());
    const r = await act(() => api('hr.saveMail', v), e.submitter, 'Saving…');
    if (r) { S.mail.smtp = r.smtp; toast('Account saved. Now send yourself a test e-mail.', 'check'); vMailSet(); }
  };
  $('#testMail').onclick = async e => {
    const b = e.currentTarget; busy(b, true, 'Sending…');
    try { await sendMail('test'); toast(`Test e-mail sent to ${S.user.email}. Check the inbox.`, 'send'); }
    catch (x) { toast(x.message, 'alert'); }
    busy(b, false); await loadMail(); if (S.view === 'mailset') vMailSet();
  };
  const wf = $('#wordForm');
  wf.onsubmit = async e => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(wf).entries());
    const r = await act(() => api('hr.saveSettings', { values }), e.submitter, 'Saving…');
    if (r) { toast('Wording saved.', 'check'); await loadMail(); vMailSet(); }
  };
  let t = 0;
  wf.oninput = () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const values = Object.fromEntries(new FormData(wf).entries());
      try { const r = await api('hr.mailPreview', { values }); S.draftSamples = r.samples; $('#prevHost').innerHTML = mailPreview(r.samples[S.prevKind], 'Preview of your unsaved wording.'); } catch {}
    }, 500);
  };
  $('#toSet').onclick = () => { S.view = 'set'; render(); };
  $$('[data-pk]').forEach(b => b.onclick = () => {
    S.prevKind = b.dataset.pk;
    $$('[data-pk]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    $('#prevHost').innerHTML = mailPreview((S.draftSamples || m.samples)[S.prevKind], 'Preview with one person from your list. Each person gets their own.');
  });
}

/* ---------------------------------------------------------------- changes after sending */
async function fixEmail(email) {
  const p = S.ov.people.find(x => x.email === email);
  const v = await formDlg('Fix e-mail', `For <b>${esc(p.name)}</b>. Their person and link stay the same; the e-mail is sent again to the new address.`, [['to', 'New e-mail', 'email', email]], 'Save and resend');
  if (!v) return;
  const r = await act(() => api('hr.fixEmail', { from: email, to: v.to.trim() }));
  if (r && sentOut()) await sendFlow({ emails: [r.email], title: 'Resend the e-mail?' });
}
async function lateJoiner(email) {
  const known = typeof email === 'string' ? S.ov.people.find(x => x.email === email) : null;
  const v = known ? (await confirmDlg(`Add ${known.name} to the draw?`, 'They are slotted into the loop at a random point. Exactly one existing Santa gets a new person; they are told by e-mail without you seeing who.', 'Add to the loop') ? { name: known.name, email: known.email, dept: known.dept, code: known.code } : null)
    : await formDlg('Add a late joiner', 'They are slotted into the loop at a random point. Exactly one existing Santa gets a new person; they are told by e-mail without you seeing who.', [['name', 'Name', 'text', ''], ['email', 'E-mail', 'email', ''], ['code', 'Employee Code (optional)', 'text', ''], ['dept', 'Department (optional)', 'text', '']], 'Add to the loop');
  if (!v) return;
  const r = await act(() => api('hr.addLate', v));
  if (r) { await flushNotices(); toast(`${r.name} is in. One Santa was told about the change.`, 'userplus'); await sendFlow({ emails: [r.email], title: `Send ${r.name.split(' ')[0]} their e-mail?` }); }
}
async function leave(email) {
  const p = S.ov.people.find(x => x.email === email);
  if (!await confirmDlg(`${p.name} leaves?`, 'The loop closes over the gap: their Santa gets a new person and is told by e-mail (you do not see who). Nobody else changes. This cannot be undone.', 'They leave')) return;
  const r = await act(() => api('hr.leave', { email }));
  if (r) { if (r.santaNotified) await flushNotices(); toast(`${p.name} left the draw. Their Santa was told.`, 'x'); }
}

/* ---------------------------------------------------------------- settings */
function vSet() {
  const s = S.ov.settings;
  const f = (k, l, type, v, extra = '') => `<label class="field" for="f_${k}">${l}<input class="inp" id="f_${k}" name="${k}" type="${type}" value="${esc(v)}" ${extra}></label>`;
  $('#view').innerHTML = head('Settings', 'What everyone sees on their page and in the e-mail. The e-mail wording is under E-mail setup.') +
  `<form class="card" id="setForm" style="max-width:720px"><div class="g2" style="gap:4px 16px">
    ${f('Event name', 'Event name', 'text', s.event, 'maxlength="60" required')}
    ${f('Budget', 'Budget', 'number', s.budget, 'min="0" step="1" required')}
    ${f('Currency', 'Currency symbol', 'text', s.currency, 'maxlength="4"')}
    ${f('Gift day', 'Gift day', 'date', s.giftDay, 'required')}
    ${f('Where', 'Where', 'text', s.where, 'maxlength="80"')}
    ${f('Reveal from', 'Gift box opens on (empty = as soon as the e-mail arrives)', 'date', s.revealFrom)}
    ${f('App URL', 'App address used in the e-mails', 'url', s.appUrl || location.origin, 'placeholder="https://…"')}
    <label class="field">Show each person their Santa on gift day<select class="inp" name="Show Santa on gift day"><option ${s.showSanta ? 'selected' : ''}>Yes</option><option ${s.showSanta ? '' : 'selected'}>No</option></select></label>
    <label class="field">Anonymous chat<select class="inp" name="Chat"><option ${s.chat ? 'selected' : ''}>On</option><option ${s.chat ? '' : 'selected'}>Off</option></select></label>
  </div>
  <label class="field" for="f_hr">HR accounts: the e-mails that can log in to this dashboard (comma-separated)<input class="inp" id="f_hr" name="HR accounts" type="text" value="${esc(S.ov.hrAccounts)}" placeholder="hr.person@ramagyagroup.com" autocomplete="off"></label>
  <div class="muted" style="font-size:12.5px;margin:0 0 12px">A new HR account gets a first password by e-mail when you save. They then set up the sending e-mail and its App Password under E-mail setup.</div>
  <button class="btn b-berry" type="submit">${ic('check')}Save settings</button></form>
  <form class="card" id="pwForm" style="max-width:720px;margin-top:14px" autocomplete="on"><div class="bh">${ic('key')} Change my password <span class="muted" style="font-weight:400;font-size:12px;margin-left:6px">${esc(S.user.email)}</span></div>
    <input type="email" name="username" value="${esc(S.user.email)}" autocomplete="username" hidden>
    <div class="g2" style="gap:4px 16px">
      <label class="field">Current password<input class="inp" name="current" type="password" autocomplete="current-password" required></label><span></span>
      <label class="field">New password (8 or more characters)<input class="inp" name="next" type="password" autocomplete="new-password" minlength="8" required></label>
      <label class="field">New password again<input class="inp" name="again" type="password" autocomplete="new-password" minlength="8" required></label>
    </div><button class="btn b-line" type="submit">${ic('key')}Change password</button></form>`;
  $('#setForm').onsubmit = async e => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target).entries());
    const r = await act(() => api('hr.saveSettings', { values }), e.submitter);
    if (r) { toast(r.passwordsSent?.length ? `Settings saved. A first password was e-mailed to ${r.passwordsSent.join(', ')}.` : 'Settings saved.', 'check'); S.mail = null; }
  };
  $('#pwForm').onsubmit = async e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target).entries());
    if (v.next !== v.again) return toast('The two new passwords are not the same.', 'alert');
    busy(e.submitter, true, 'Saving…');
    try { const r = await api('hr.changePassword', { current: v.current, next: v.next }); sessionStorage.setItem('santa.hr', r.token); e.target.reset(); toast('Password changed.', 'check'); }
    catch (x) { toast(x.message, 'alert'); }
    busy(e.submitter, false);
  };
}

/* ---------------------------------------------------------------- dialogs */
// One dialog at a time. Each open gets its own resolver; Esc resolves it with `null`.
// (No 'close' listeners: a close event from the previous dialog arrives late and would cancel the next one.)
const dlg = $('#dlg');
let dlgLock = false, pending = null;
function openDlg(html, { lock = false, onEsc = null } = {}) { $('#dlgBody').innerHTML = html; dlgLock = lock; pending = onEsc; if (!dlg.open) dlg.showModal(); }
function closeDlg() { dlgLock = false; pending = null; dlg.close(); }
dlg.addEventListener('cancel', e => {
  e.preventDefault();
  if (dlgLock) return;
  const r = pending; closeDlg(); if (r) r();
});
function confirmDlg(title, text, yes) {
  return new Promise(res => {
    openDlg(`<h3>${esc(title)}</h3><p class="muted" style="margin:0">${text}</p><div class="row"><button class="btn b-line" id="dNo">Cancel</button><button class="btn b-berry" id="dYes">${esc(yes)}</button></div>`, { onEsc: () => res(false) });
    const done = v => { closeDlg(); res(v); };
    $('#dNo').onclick = () => done(false); $('#dYes').onclick = () => done(true);
    $('#dYes').focus();
  });
}
function formDlg(title, text, fields, yes) {
  return new Promise(res => {
    openDlg(`<form id="dForm"><h3>${esc(title)}</h3><p class="muted" style="margin:0 0 12px;font-size:13.5px">${text}</p>${fields.map(([k, l, t, v]) => `<label class="field" for="d_${k}">${esc(l)}<input class="inp" id="d_${k}" name="${k}" type="${t}" value="${esc(v)}" ${k === 'dept' ? '' : 'required'} maxlength="120"></label>`).join('')}<div class="row"><button type="button" class="btn b-line" id="dNo">Cancel</button><button class="btn b-berry" type="submit">${esc(yes)}</button></div></form>`, { onEsc: () => res(null) });
    $('#dNo').onclick = () => { closeDlg(); res(null); };
    $('#dForm').onsubmit = e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target).entries()); closeDlg(); res(v); };
    $('#dForm input').focus();
  });
}

if (DEV) console.info('Secret Santa: local test mode. Sign-in and the mail server are stand-ins; the guard script and sending logic are real.');
start();
