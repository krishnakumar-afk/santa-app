// HR dashboard: list, checks, draw, e-mails from HR's Gmail, progress. HR never sees who buys for whom.
import { $, $$, esc, ic, ini, colorOf, fmtDate, ago, toast, confetti, busy, signIn, signOut, currentUser, api, gmailAccess, gmailSend, DEV } from './core.js';
import { parseList, checkList } from './validate.js';
import { inviteMail } from './mail.js';

const S = { user: null, ov: null, view: 'dash', filter: 'all', dept: '', q: '', importOpen: false, importText: '', importMode: 'replace', importIn: true };
const STAGES = [['bulb', 'Thinking'], ['cart', 'Bought'], ['box', 'Wrapped'], ['gift', 'Ready']];
const app = $('#app');

/* ---------------------------------------------------------------- start */
async function start() {
  S.user = currentUser();
  if (!S.user) {
    app.innerHTML = '<div class="center" id="si"></div>';
    S.user = await signIn($('#si'), { title: 'HR dashboard', text: 'Sign in with your HR Google account.', icon: 'gift' });
  }
  app.innerHTML = '<div class="loading"><span class="spin"></span>Loading the dashboard…</div>';
  try {
    const who = await api('whoami');
    if (!who.hr) return notHr(who.email);
    await refresh();
  } catch (e) { fail(e); }
}
function notHr(email) {
  app.innerHTML = `<div class="center"><div class="card signin"><div class="si-ic" style="background:var(--berry-soft);color:var(--berry)">${ic('lock', 'lg')}</div><h2>Not an HR account</h2><p class="muted">You are signed in as <b>${esc(email)}</b>. This dashboard is for the HR accounts set by the developer.</p><p class="muted" style="font-size:13px">Got a Secret Santa e-mail? Open the link in that e-mail instead.</p><button class="btn b-line" id="out">${ic('back')}Use another account</button></div></div>`;
  $('#out').onclick = () => { signOut(); start(); };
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
const VIEWS = [['dash', 'chart', 'Dashboard'], ['emps', 'users', 'Employees'], ['draw', 'shuffle', 'The draw'], ['mail', 'mail', 'E-mails'], ['set', 'key', 'Settings']];
function render() {
  const ov = S.ov, fl = flagged().length, bounced = ov.people.filter(p => p.bounced).length;
  const badge = { emps: fl, mail: bounced + (drawn() && !sentOut() ? 0 : 0), dash: ov.reported.length };
  app.innerHTML = `<div class="shell">
  <nav class="side" aria-label="Sections">
    <div class="wm"><span class="mk">${ic('gift')}</span><span>Secret Santa</span></div>
    ${VIEWS.map(([k, i, l]) => `<button class="nv ${S.view === k ? 'on' : ''}" data-view="${k}" ${S.view === k ? 'aria-current="page"' : ''}>${ic(i)}<span>${l}</span>${badge[k] ? `<em class="bd">${badge[k]}</em>` : ''}</button>`).join('')}
    <div class="me"><span class="av" style="background:var(--night)">${esc(ini(S.user.email))}</span><div style="min-width:0"><b>HR</b><br><span class="muted" style="font-size:11px;word-break:break-all">${esc(S.user.email)}</span></div><button class="lnk out" id="signout">Sign out</button></div>
  </nav>
  <main class="main" id="main"><div class="mtop"><span class="mk">${ic('gift')}</span>Secret Santa<span class="who">${esc(S.user.email)}</span></div><div id="view"></div></main>
</div>`;
  $$('.nv').forEach(b => b.onclick = () => { S.view = b.dataset.view; render(); window.scrollTo(0, 0); });
  $('#signout').onclick = () => { signOut(); start(); };
  ({ dash: vDash, emps: vEmps, draw: vDraw, mail: vMail, set: vSet })[S.view]();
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
  const rm = $('#remind'); if (rm) rm.onclick = () => sendFlow({ which: 'remind', reminder: true });
}

/* ---------------------------------------------------------------- employees and the roster */
function matches(p) {
  const q = S.q.toLowerCase();
  const f = S.filter;
  return (f === 'all' || (f === 'in' && p.active === 'Yes') || (f === 'out' && p.active === 'No') || (f === 'flag' && p.issues.length) || (f === 'bounce' && p.bounced)) &&
    (!S.dept || p.dept === S.dept) && (!q || (p.name + ' ' + p.email + ' ' + p.dept).toLowerCase().includes(q));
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
    return `<div class="erow ${p.active !== 'Yes' ? 'off' : ''}"><div class="nm0">${box}<span class="av" style="background:${colorOf(p.email)}">${esc(ini(p.name))}</span><span>${esc(p.name) || '<i class="muted">No name</i>'}</span></div><div class="em">${esc(p.email)}</div><div class="dp">${esc(p.dept)}</div><div class="stc"><span class="chip ${c}">${l}</span></div><div class="act">${rowActions(p, locked)}</div>${iss}</div>`;
  }).join('');
  const table = `<div class="tb"><input class="inp" id="q" placeholder="Search name, e-mail, department" value="${esc(S.q)}" style="flex:1;min-width:180px" aria-label="Search">
    ${depts.length > 1 ? `<select class="inp" id="dept" aria-label="Department"><option value="">All departments</option>${depts.map(d => `<option ${S.dept === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>` : ''}</div>
  <div class="tb">${chips.map(([k, l]) => `<button class="fchip ${S.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
  ${!locked ? `<div class="rbar"><span>${list.length === ov.people.length ? 'Everyone shown' : `${list.length} shown`}</span><button class="btn b-pine b-sm" id="pickAll" ${toAdd.length ? '' : 'disabled'}>${ic('check')}Pick ${toAdd.length} shown</button><button class="btn b-line b-sm" id="dropAll" ${toRemove.length ? '' : 'disabled'}>${ic('x')}Remove ${toRemove.length} shown</button></div>` : ''}
  <div class="etable"><div class="erow h"><div>${locked ? '' : 'Roster · '}Name</div><div>E-mail</div><div>Department</div><div>Status</div><div></div></div>${rows || '<div class="empty-state">No one matches.</div>'}</div>`;
  const empty = `<div class="card empty-state">${ic('users', 'lg')}<p><b>No one on the list yet</b></p><p>Paste names and e-mails from a spreadsheet, or upload the CSV template.</p><button class="btn b-berry" id="openImp2">${ic('userplus')}Add people</button></div>`;
  $('#view').innerHTML = head(locked ? 'Employees' : 'Employees and roster', sub, right) +
    (S.importOpen && !locked ? importer() : '') + (ov.people.length ? table : (S.importOpen ? '' : empty));
  const oi = $('#openImp') || $('#openImp2'); if (oi) oi.onclick = () => { S.importOpen = true; render(); };
  const late = $('#late'); if (late) late.onclick = lateJoiner;
  const qi = $('#q'); if (qi) qi.oninput = () => { S.q = qi.value; const pos = qi.selectionStart; vEmps(); const nq = $('#q'); nq.focus(); nq.setSelectionRange(pos, pos); };
  const ds = $('#dept'); if (ds) ds.onchange = () => { S.dept = ds.value; vEmps(); };
  $$('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; vEmps(); });
  $$('[data-pick]').forEach(b => b.onchange = () => setRoster([b.dataset.pick], b.checked, () => { b.checked = !b.checked; }));
  const pa = $('#pickAll'); if (pa) pa.onclick = () => setRoster(toAdd.map(p => p.email), true, null, pa);
  const da = $('#dropAll'); if (da) da.onclick = () => setRoster(toRemove.map(p => p.email), false, null, da);
  $$('[data-fix]').forEach(b => b.onclick = () => fixEmail(b.dataset.fix));
  $$('[data-bounce]').forEach(b => b.onclick = () => act(() => api('hr.markBounced', { email: b.dataset.bounce }), b));
  $$('[data-leave]').forEach(b => b.onclick = () => leave(b.dataset.leave));
  if (S.importOpen && !locked) bindImporter();
}
function rowActions(p, locked) {
  if (p.active === 'Left' || !locked || !p.inDraw) return '';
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
    <label class="muted" for="impTa" style="font-size:12px;font-weight:700">Paste rows: Name, Email, Department (one person per line)</label>
    <textarea id="impTa" spellcheck="false" placeholder="Name,Email,Department&#10;Aarav Mehta,aarav.mehta@school.org,Finance">${esc(S.importText)}</textarea>
    <div class="drop" id="drop" tabindex="0" role="button">${ic('sheet')} Or drop the CSV file here, or click to choose it<input type="file" id="file" accept=".csv,text/csv,.txt" hidden></div>
    <div style="font-size:12px;margin:6px 0 0"><a href="/Secret-Santa_Employee_List_Template.csv" download>${ic('sheet')} Download the template</a> (Name, Email, Department)</div>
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
    const r = checkList(rows, { existing });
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
    const r = await act(() => api('hr.saveEmployees', { rows: rows.map(({ name, email, dept }) => ({ name, email, dept })), mode: S.importMode, inRoster: S.importIn }), e.currentTarget, 'Saving…');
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
  const ov = S.ov, people = inDrawList().filter(p => p.inDraw), unsent = people.filter(p => !p.sent), bounced = people.filter(p => p.bounced);
  const sample = people[0] ? inviteMail(ov.settings, { name: people[0].name, email: people[0].email, code: 'xxxxxxxxxxxx' }) : null;
  $('#view').innerHTML = head('E-mails', `Sent from your own Gmail (${esc(S.user.email)}), one personal link per person.`) +
  (!drawn() ? `<div class="card empty-state">${ic('shuffle', 'lg')}<p><b>Run the draw first</b></p><button class="btn b-berry" id="toDraw">Go to the draw</button></div>` :
  `<div class="g21"><div class="stack16">
    <div class="box"><div class="bh">${ic('send')} Send</div>
      <div class="mini"><span>Not sent yet</span><b>${unsent.length}</b></div>
      <div class="mini"><span>Sent</span><b>${people.length - unsent.length}</b></div>
      <div class="mini"><span>Bounced</span><b>${bounced.length}</b></div>
      ${unsent.length ? `<button class="btn b-berry" id="sendAll" style="width:100%;margin-top:10px">${ic('send')}Send ${unsent.length} e-mail${unsent.length === 1 ? '' : 's'} from my Gmail</button>` : `<div class="msg m-ok">${ic('check')} Everyone has their e-mail.</div>`}
      <div class="muted" style="font-size:12px;margin-top:8px">Google asks you once to allow "send e-mail on your behalf". The e-mails appear in your Sent folder; the links in them open only for the person they were sent to.</div>
    </div>
    ${bounced.length ? `<div class="box"><div class="bh">${ic('alert')} Bounced</div>${bounced.map(p => `<div class="mini"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(p.name)} · <span class="muted">${esc(p.email)}</span></span><button class="btn b-line b-xs" data-fix="${esc(p.email)}">Fix and resend</button></div>`).join('')}</div>` : ''}
    <div class="box"><div class="bh">${ic('bell')} Reminders</div><div class="muted" style="font-size:13px">For people who have the e-mail but have not revealed their person yet.</div>
      <button class="btn b-gold b-sm" id="remind" style="margin-top:8px" ${people.some(p => p.sent && !p.revealed && !p.bounced) ? '' : 'disabled'}>${ic('bell')}Send reminders</button></div>
  </div>
  <div class="mailprev"><div class="mh"><b>To:</b> ${esc(sample?.to)}<br><b>Subject:</b> ${esc(sample?.subject)}<br><span>Preview. Each person gets their own link.</span></div><iframe title="E-mail preview" sandbox="" style="width:100%;height:480px;border:0;background:#fbf7f1" srcdoc="${esc('<body style="margin:0;padding:14px;background:#fbf7f1">' + (sample?.html || '') + '</body>')}"></iframe></div></div>`);
  const td = $('#toDraw'); if (td) td.onclick = () => { S.view = 'draw'; render(); };
  const sa = $('#sendAll'); if (sa) sa.onclick = () => sendFlow({ which: 'unsent' });
  const rm = $('#remind'); if (rm) rm.onclick = () => sendFlow({ which: 'remind', reminder: true });
  $$('[data-fix]').forEach(b => b.onclick = () => fixEmail(b.dataset.fix));
}

/** Get the recipients from the script, then send each e-mail from HR's Gmail, saving progress as it goes. */
async function sendFlow({ which, emails, reminder = false, title }) {
  let list;
  try { list = await api('hr.sendList', { which, emails }); } catch (e) { return toast(e.message, 'alert'); }
  const rec = list.recipients;
  if (!rec.length) return toast('Nobody to send to.', 'mail');
  const go = await confirmDlg(title || (reminder ? 'Send reminders?' : 'Send the e-mails?'), `${rec.length} e-mail${rec.length === 1 ? '' : 's'} will go out from ${esc(S.user.email)}. Keep this tab open until it finishes.`, `Send ${rec.length}`);
  if (!go) return;
  let tok;
  try { tok = await gmailAccess(S.user.email); } catch (e) { return toast(e.message, 'alert'); }
  openDlg(`<h3>${ic('send')} Sending…</h3><div class="sendbar"><i id="sbar"></i></div><div class="muted" id="scount" style="font-size:13px"></div><div class="mlog" id="slog"></div><div class="row"><button class="btn b-line" id="sdone" disabled>Close</button></div>`, { lock: true });
  const ok = [], bad = [], pending = [];
  const flush = async () => { if (!pending.length) return; const chunk = pending.splice(0); try { await api('hr.markSent', { sent: chunk, reminder }); } catch (e) { toast(e.message, 'alert'); } };
  for (let i = 0; i < rec.length; i++) {
    const r = rec[i], msg = inviteMail(list.settings, r, { reminder });
    let err = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { await gmailSend(tok, msg); err = null; break; }
      catch (e) { err = e; if (e.message === 'expired') { try { tok = await gmailAccess(S.user.email); } catch (x) { err = x; break; } } else break; }
    }
    if (err) bad.push([r, err.message]); else { ok.push(r.email); pending.push(r.email); }
    $('#sbar').style.width = Math.round((i + 1) / rec.length * 100) + '%';
    $('#scount').textContent = `${i + 1} of ${rec.length} · ${ok.length} sent${bad.length ? ` · ${bad.length} failed` : ''}`;
    $('#slog').insertAdjacentHTML('afterbegin', `<div>${err ? `<span class="n">${ic('x')}</span>` : `<span class="y">${ic('check')}</span>`}<span>${esc(r.name)} · ${esc(r.email)}${err ? ` · ${esc(err.message)}` : ''}</span></div>`);
    if (pending.length >= 10) await flush();
    await new Promise(res => setTimeout(res, 150));
  }
  await flush();
  for (const [r] of bad) { try { await api('hr.markBounced', { email: r.email }); } catch {} }
  $('#scount').innerHTML = `<b>Done.</b> ${ok.length} sent${bad.length ? `, ${bad.length} failed (marked as bounced so you can fix them)` : ''}.`;
  const d = $('#sdone'); d.disabled = false; d.onclick = () => closeDlg();
  if (ok.length && !bad.length) confetti();
  await refresh();
}

/* ---------------------------------------------------------------- changes after sending */
async function fixEmail(email) {
  const p = S.ov.people.find(x => x.email === email);
  const v = await formDlg('Fix e-mail', `For <b>${esc(p.name)}</b>. Their person and link stay the same; the e-mail is sent again to the new address.`, [['to', 'New e-mail', 'email', email]], 'Save and resend');
  if (!v) return;
  const r = await act(() => api('hr.fixEmail', { from: email, to: v.to.trim() }));
  if (r && sentOut()) await sendFlow({ emails: [r.email], title: 'Resend the e-mail?' });
}
async function lateJoiner() {
  const v = await formDlg('Add a late joiner', 'They are slotted into the loop at a random point. Exactly one existing Santa gets a new person; the sheet\'s script tells them by e-mail, so you never learn who.', [['name', 'Name', 'text', ''], ['email', 'E-mail they sign in to Google with', 'email', ''], ['dept', 'Department (optional)', 'text', '']], 'Add to the loop');
  if (!v) return;
  const r = await act(() => api('hr.addLate', v));
  if (r) { toast(`${r.name} is in. One Santa was told about the change.`, 'userplus'); await sendFlow({ emails: [r.email], title: `Send ${r.name.split(' ')[0]} their e-mail?` }); }
}
async function leave(email) {
  const p = S.ov.people.find(x => x.email === email);
  if (!await confirmDlg(`${p.name} leaves?`, 'The loop closes over the gap: their Santa gets a new person and is told by e-mail from the script. Nobody else changes. This cannot be undone.', 'They leave')) return;
  const r = await act(() => api('hr.leave', { email }));
  if (r) toast(`${p.name} left the draw. Their Santa was told.`, 'x');
}

/* ---------------------------------------------------------------- settings */
function vSet() {
  const s = S.ov.settings;
  const f = (k, l, type, v, extra = '') => `<label class="field" for="f_${k}">${l}<input class="inp" id="f_${k}" name="${k}" type="${type}" value="${esc(v)}" ${extra}></label>`;
  $('#view').innerHTML = head('Settings', 'What everyone sees on their page and in the e-mail.') +
  `<form class="card" id="setForm" style="max-width:720px"><div class="g2" style="gap:4px 16px">
    ${f('Event name', 'Event name', 'text', s.event, 'maxlength="60" required')}
    ${f('E-mail subject', 'E-mail subject', 'text', s.subject, 'maxlength="100" required')}
    ${f('Budget', 'Budget', 'number', s.budget, 'min="0" step="1" required')}
    ${f('Currency', 'Currency symbol', 'text', s.currency, 'maxlength="4"')}
    ${f('Gift day', 'Gift day', 'date', s.giftDay, 'required')}
    ${f('Where', 'Where', 'text', s.where, 'maxlength="80"')}
    ${f('Reveal from', 'Gift box opens on (empty = as soon as the e-mail arrives)', 'date', s.revealFrom)}
    ${f('App URL', 'App address used in the e-mails', 'url', s.appUrl || location.origin, 'placeholder="https://…"')}
    <label class="field">Show each person their Santa on gift day<select class="inp" name="Show Santa on gift day"><option ${s.showSanta ? 'selected' : ''}>Yes</option><option ${s.showSanta ? '' : 'selected'}>No</option></select></label>
    <label class="field">Anonymous chat<select class="inp" name="Chat"><option ${s.chat ? 'selected' : ''}>On</option><option ${s.chat ? '' : 'selected'}>Off</option></select></label>
  </div>
  <div class="muted" style="font-size:12.5px;margin:6px 0 12px">HR accounts: <b>${esc(S.ov.hrAccounts || '–')}</b> (set by the developer in the sheet).</div>
  <button class="btn b-berry" type="submit">${ic('check')}Save settings</button></form>`;
  $('#setForm').onsubmit = async e => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target).entries());
    const r = await act(() => api('hr.saveSettings', { values }), e.submitter);
    if (r) toast('Settings saved.', 'check');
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

if (DEV) console.info('Secret Santa: local test mode. Sign-in and Gmail are stand-ins; the guard script is real.');
start();
