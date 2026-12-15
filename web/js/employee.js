// The employee's own page: log in with the Employee Code, reveal, flip card, ideas, anonymous chat, wish list, gift day.
import { $, $$, esc, ic, first, fmtDate, toast, confetti, busy, empLogin, useSession, signOut, currentUser, api } from './core.js';
import { ideasFor, IDEA_COLORS } from './ideas.js';

useSession('emp');
const page = $('#page');
const code = (location.pathname.match(/\/s\/([a-z0-9]+)/i) || [])[1] || new URLSearchParams(location.search).get('c') || '';
const LOGO = '<img class="rg-logo" src="/brand/rail-mark.png" alt="Ramagya Group" width="28" height="28">';
const STAGE_IC = ['bulb', 'cart', 'box', 'gift'];
const QUICK = ['Tea or coffee?', 'Favourite colour?', 'Any allergies?', 'Something you collect?', 'Indoor or outdoor person?'];
const REEL = ['Jingle', 'Snowflake', 'Reindeer', 'Mistletoe', 'Candy Cane', 'Gingerbread', 'Tinsel', 'Elf', 'Sleigh Bell', 'Holly'];
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem('santa.' + code + '.' + k); localStorage.setItem('santa.' + code + '.' + k, v); } catch { return null; } };
const S = { d: null, tab: 'person', chatTo: 'person', flipped: false, ideaSeed: 0, style: store('style') || 'box', wish: null, timer: null };

/* ---------------------------------------------------------------- start */
async function start() {
  if (!code) return shell('Secret Santa', `<div class="pc blocked">${ic('alert', 'lg')}<p><b>This link is incomplete</b></p><p class="muted">Open the link exactly as it is in your e-mail.</p></div>`);
  let u = currentUser();
  if (!u || u.code !== code) {
    page.innerHTML = '<div class="pbar">' + LOGO + 'Secret Santa</div><div class="pbody" id="si"></div>';
    u = await empLogin($('#si'), code);
  }
  page.innerHTML = '<div class="pbar">' + LOGO + 'Secret Santa</div><div class="loading"><span class="spin"></span>Checking that this link belongs to you…</div>';
  await load();
}
async function load(quiet) {
  try {
    S.d = await api('me.page', { code });
    S.wish = S.wish && quiet ? S.wish : JSON.parse(JSON.stringify(S.d.wish));
    render();
  } catch (e) { onError(e); }
}
function onError(e) {
  if (e.code === 'signin') return start();
  if (e.code === 'not_for_you') return shell('Secret Santa', `<div class="pc blocked"><span style="color:var(--berry)">${ic('eyeoff', 'lg')}</span><p><b>This link is not for you</b></p><p class="muted">This link was sent to someone else, so nothing is shown.</p><button class="btn b-line" id="other">${ic('refresh')}Log in again</button></div>`, () => { $('#other').onclick = () => { signOut(); start(); }; });
  if (e.code === 'not_found') return shell('Secret Santa', `<div class="pc blocked">${ic('alert', 'lg')}<p><b>This link is not active</b></p><p class="muted">${esc(e.message)} If you think this is a mistake, ask HR.</p></div>`);
  shell('Secret Santa', `<div class="pc blocked">${ic('alert', 'lg')}<p><b>Something went wrong</b></p><p class="muted">${esc(e.message)}</p><button class="btn b-berry" id="again">${ic('refresh')}Try again</button></div>`, () => { $('#again').onclick = () => load(); });
}
function shell(title, body, bind) {
  page.className = 'epage';
  page.innerHTML = `<div class="pbar">${LOGO}${esc(title)}</div><div class="pbody">${body}</div>`;
  if (bind) bind();
}

/* ---------------------------------------------------------------- render */
function unread() {
  const c = S.d.chat; if (!c) return 0;
  const seen = store('seen') || '';
  return [...(c.person || []), ...(c.santa || [])].filter(m => !m.mine && !m.hidden && m.at > seen).length;
}
function render() {
  const d = S.d;
  let body = '', foot = '';
  if (S.tab === 'person') body = tabPerson();
  if (S.tab === 'ideas') body = tabIdeas();
  if (S.tab === 'chat') [body, foot] = tabChat();
  if (S.tab === 'wish') body = tabWish();
  if (S.tab === 'event') body = tabEvent();
  const nb = S.tab === 'chat' ? 0 : unread();
  const tabs = [['person', 'gift', 'Person'], ['ideas', 'bulb', 'Ideas'], ...(d.chat ? [['chat', 'chat', 'Chat']] : []), ['wish', 'heart', 'My wishes'], ['event', 'cal', 'Gift day']];
  page.className = 'epage' + (S.tab === 'chat' ? ' chatting' : '');
  page.innerHTML = `<div class="pbar">${LOGO}${esc(d.settings.event)}<span class="who">${esc(d.me.email)}</span></div>
  <div class="pbody" id="pbody">${body}</div>${foot}
  <nav class="ptabs" aria-label="Sections">${tabs.map(([k, i, l]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}" ${S.tab === k ? 'aria-current="page"' : ''}>${ic(i)}${l}${k === 'chat' && nb ? `<span class="nb">${nb}</span>` : ''}</button>`).join('')}</nav>`;
  bind();
  clearInterval(S.timer);
  if (S.tab === 'chat') {
    const all = [...(d.chat.person || []), ...(d.chat.santa || [])].map(m => m.at).sort();
    if (all.length) store('seen', all[all.length - 1]);
    window.scrollTo(0, document.body.scrollHeight);
    S.timer = setInterval(() => { if (!document.hidden && !($('#chatIn')?.value)) load(true); }, 20000);
  }
  if (S.tab === 'event' || (S.tab === 'person' && !d.revealOpen)) S.timer = setInterval(tickCountdown, 30000);
}
const go = t => { S.tab = t; render(); window.scrollTo(0, 0); };
const money = v => `${esc(S.d.settings.currency)}${esc(v)}`;
function tags(list, cls) { return list && list.length ? `<div class="tags">${list.map(t => `<span class="tag ${cls}">${esc(t)}</span>`).join('')}</div>` : '<div class="muted" style="font-size:12.5px;margin-bottom:8px">Nothing yet</div>'; }
function countdown(to, label) {
  const ms = Math.max(0, new Date(to + 'T00:00:00') - new Date()), s = ms / 1000;
  return `<div class="cd" data-to="${esc(to)}" aria-label="${esc(label)}"><div><b>${Math.floor(s / 86400)}</b><small>days</small></div><div><b>${Math.floor(s % 86400 / 3600)}</b><small>hours</small></div><div><b>${Math.floor(s % 3600 / 60)}</b><small>min</small></div></div>`;
}
function tickCountdown() { $$('.cd[data-to]').forEach(el => { el.outerHTML = countdown(el.dataset.to, el.getAttribute('aria-label')); }); }

/* the wish list comes first: until it is answered (or "Nothing special"), the reveal stays locked */
const needWish = () => !S.d.revealed && S.d.wish.done === false;

/* person */
function hero() {
  const d = S.d, s = d.settings;
  const line = !d.revealOpen ? `Your Secret Santa adventure starts soon.` : d.revealed ? `Your person is counting on a lovely surprise.` : needWish() ? `First tell your own Santa what you would like.` : `Your gift box is ready. Who will it be?`;
  return `<div class="ehero"><svg class="eh-flakes" viewBox="0 0 300 120" aria-hidden="true"><g fill="#fff">${[[20, 18, 2], [62, 70, 1.4], [110, 24, 1.8], [160, 92, 1.2], [205, 30, 2.2], [250, 78, 1.5], [282, 20, 1.3], [140, 52, 1], [40, 100, 1.6], [230, 108, 1.1]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g></svg>
    <div class="eh-k">${esc(s.event)}</div><h2>Hi ${esc(first(d.me.name))}!</h2><p>${line}</p>
    <div class="eh-facts"><span>${ic('gift')}Budget ${money(s.budget)}</span>${s.giftDay ? `<span>${ic('cal')}${fmtDate(s.giftDay)}</span>` : ''}${s.where ? `<span>${ic('users')}${esc(s.where)}</span>` : ''}</div></div>`;
}
function steps() {
  const d = S.d, w = d.wish || {}, wished = w.done ?? !!((w.likes || []).length || (w.avoid || []).length || w.note);
  const list = [['wish', 'heart', 'Fill my wish list', wished], ['person', 'gift', d.revealOpen ? 'See my person' : 'See my person on ' + fmtDate(d.settings.revealFrom), d.revealed], ['person', 'box', 'Get the gift ready', d.gift.stage >= 3]];
  const n = list.filter(x => x[3]).length;
  return `<div class="pc esteps"><div class="es-h"><b>My Secret Santa checklist</b><span>${n} of 3 done</span></div><div class="es-bar"><i style="width:${n / 3 * 100}%"></i></div>
    ${list.map(([to, i, l, ok]) => `<button class="es-row ${ok ? 'ok' : ''}" data-go="${to}"><span class="es-ic">${ic(ok ? 'check' : i)}</span><span>${esc(l)}</span>${ok ? '<em>Done</em>' : '<em class="go">›</em>'}</button>`).join('')}</div>`;
}
function tiles() {
  const d = S.d, nb = unread();
  const t = [['wish', 'heart', 'My wishes', 'What I would like', 't-berry'], ['ideas', 'bulb', 'Gift ideas', d.revealed ? 'Picked for my person' : 'After the reveal', 't-gold'], ...(d.chat ? [['chat', 'chat', 'Chat', nb ? nb + ' new message' + (nb > 1 ? 's' : '') : 'Ask anonymously', 't-sky']] : []), ['event', 'cal', 'Gift day', fmtDate(d.settings.giftDay), 't-pine']];
  return `<div class="etiles">${t.map(([to, i, l, sub, c]) => `<button class="etile ${c}" data-go="${to}"><span class="et-ic">${ic(i)}</span><b>${esc(l)}</b><small>${esc(sub)}</small>${to === 'chat' && nb ? `<span class="nb">${nb}</span>` : ''}</button>`).join('')}</div>`;
}
function lockedGift() {
  return `<div class="glowbox" aria-hidden="true"><div class="gb-glow"></div><div class="giftbox still"><div class="base"></div><div class="rib"></div><div class="lid"></div><svg class="bow" viewBox="0 0 50 28"><path d="M25 24C15 4 2 4 4 15s16 9 21 9c5 0 19 2 21-9S35 4 25 24z" fill="#f4b740"/></svg></div><span class="gb-lock">${ic('lock')}</span></div>`;
}
function boxHTML() { return `<button class="giftbox" id="gbx" aria-label="Open the gift box" style="border:0;background:none;padding:0;display:block"><div class="base"></div><div class="rib"></div><div class="lid"></div><svg class="bow" viewBox="0 0 50 28"><path d="M25 24C15 4 2 4 4 15s16 9 21 9c5 0 19 2 21-9S35 4 25 24z" fill="#f4b740"/></svg></button>`; }
function tabPerson() {
  const d = S.d;
  if (!d.revealOpen) return hero() + `<div class="pc lockcard">${lockedGift()}<p class="lk-t">Your gift box opens on <b>${fmtDate(d.settings.revealFrom)}</b></p>${countdown(d.settings.revealFrom, 'Time until your gift box opens')}<p class="muted" style="font-size:12.5px;margin:0">Then you will find out who you are buying a gift for.</p></div>` + steps() + tiles();
  if (needWish()) return hero() + `<div class="wfirst"><b>Step 1 of 2</b><span>Fill this in, or choose "Nothing special". Then your gift box, scratch card and spin open.</span></div>` + wishForm() +
    `<div class="pc lockcard">${lockedGift()}<p class="lk-t"><b>Step 2: see who you are Secret Santa for</b></p><p class="muted" style="font-size:12.5px;margin:0">Opens as soon as you save your wish list.</p></div>`;
  if (!d.revealed) {
    let b = hero();
    b += `<div class="seg" role="radiogroup" aria-label="How to reveal" style="margin:10px 0 0">${[['box', 'Gift box'], ['scratch', 'Scratch'], ['spin', 'Spin']].map(([k, l]) => `<button role="radio" aria-checked="${S.style === k}" data-style="${k}" class="${S.style === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    if (S.style === 'box') b += `<p class="muted" style="text-align:center;margin:10px 0 0">Tap the box to see who you are Secret Santa for.</p>${boxHTML()}`;
    if (S.style === 'scratch') b += `<p class="muted" style="text-align:center;margin:10px 0 0">Scratch the card to see who you are Secret Santa for.</p><div class="scratch" id="scr"><div><div class="muted" style="font-size:12px">You are Secret Santa for</div><div class="nm">${esc(d.giftee?.name)}</div></div><canvas id="scv" aria-label="Scratch card"></canvas></div><p class="muted" style="text-align:center;font-size:12px">Use your finger or mouse. <button class="lnk" id="skip">Just show me</button></p>`;
    if (S.style === 'spin') b += `<p class="muted" style="text-align:center;margin:10px 0 0">Spin the reel. It always lands on the right name.</p><div class="slot"><div class="slotwin" id="slotWin"><span id="slotName">?</span></div></div><button class="btn b-berry" id="spinBtn" style="width:100%">${ic('dice')}Spin</button>`;
    b += steps() + tiles();
    return b;
  }
  const g = d.giftee, w = g.wish || { likes: [], avoid: [], note: '' };
  return hero() + `<div class="flip ${S.flipped ? 'on' : ''}" id="flip" role="button" tabindex="0" aria-label="Flip the card"><div class="in">
    <div class="face front"><span class="tag-hole" aria-hidden="true"></span><div style="font-size:12.5px;opacity:.75">You are Secret Santa for</div><div class="nm">${esc(g.name)}</div><div><span class="chip" style="background:rgba(255,255,255,.14);color:#fff">${esc(g.dept || 'Staff')}</span></div><div class="hint">Tap to flip for their wishes</div></div>
    <div class="face back"><b style="font-size:12.5px;color:var(--pine-d)">${ic('heart')} Likes</b>${tags(w.likes, 'like')}<b style="font-size:12.5px;color:var(--berry-d)">${ic('x')} Please avoid</b>${tags(w.avoid, 'avoid')}${w.note ? `<div style="font-size:12.5px;margin-top:4px"><b>Note:</b> ${esc(w.note)}</div>` : ''}${w.nothing ? `<div style="font-size:12.5px"><b>Nothing special.</b> ${esc(first(g.name))} is happy with any surprise.</div>` : !w.likes.length && !w.avoid.length && !w.note ? `<div class="muted" style="font-size:12px">${esc(first(g.name))} has not filled a wish list yet.${d.chat ? ' Ask them in the chat!' : ''}</div>` : ''}<div class="hint" style="color:var(--muted)">Tap to flip back</div></div></div></div>
  <div class="pc"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:13.5px">My gift</b><span class="muted" style="font-size:12px">Budget ${money(d.settings.budget)}</span></div>
    <div class="track" id="track">${d.stages.map((l, k) => `<button data-st="${k}" class="${d.gift.stage >= k ? 'on' : ''}" aria-pressed="${d.gift.stage >= k}">${ic(STAGE_IC[k])}${esc(l)}</button>`).join('')}</div>
    <div class="muted" style="font-size:11.5px;margin-top:4px">HR sees only how many gifts are ready, never whose.</div></div>
  ` + steps() + tiles();
}

/* ideas */
function tabIdeas() {
  const d = S.d;
  if (!d.revealed) return `<div class="empty">${ic('lock', 'lg')}<p><b>Reveal your person first</b></p><p style="font-size:12.5px">Ideas are picked from their wish list.</p><button class="btn b-berry b-sm" data-go="person">Go to reveal</button></div>`;
  const g = d.giftee, pool = ideasFor(g.wish, d.settings.budget), list = [];
  for (let i = 0; i < Math.min(3, pool.length); i++) list.push(pool[(S.ideaSeed * 3 + i) % pool.length]);
  const saved = d.gift.saved;
  return `<div class="pc" style="background:linear-gradient(150deg,var(--night),var(--night2));color:#fff"><b>Ideas for ${esc(first(g.name))}</b><div style="font-size:12.5px;opacity:.8">From their likes, within ${money(d.settings.budget)}${g.wish?.avoid?.length ? ', skipping what they avoid' : ''}.</div></div>` +
    (list.length ? list.map((x, i) => `<div class="idea"><span class="ib" style="background:${IDEA_COLORS[(i + S.ideaSeed) % 5]}">${ic('gift')}</span><div><b>${esc(x.name)}</b><small>about ${money(x.price)} · ${esc(x.tag)}</small></div><button class="heart ${saved.includes(x.name) ? 'on' : ''}" data-save="${esc(x.name)}" aria-label="Save ${esc(x.name)}" aria-pressed="${saved.includes(x.name)}">${ic('heart', '')}</button></div>`).join('') : '<div class="muted">No ideas within this budget.</div>') +
    `<button class="btn b-gold b-sm" id="moreIdeas" style="width:100%" ${pool.length <= 3 ? 'disabled' : ''}>${ic('shuffle')}Show other ideas</button>` +
    (saved.length ? `<div class="pc" style="margin-top:10px"><b style="font-size:13px">${ic('heart')} Saved</b>${saved.map(s => `<div style="font-size:13px;padding:3px 0;display:flex;justify-content:space-between;gap:8px"><span>${esc(s)}</span><button class="lnk" data-save="${esc(s)}">Remove</button></div>`).join('')}</div>` : '');
}

/* chat */
function tabChat() {
  const d = S.d, g = d.giftee, mode = S.chatTo;
  const seg = `<div class="seg" style="margin:0 0 10px" role="tablist"><button role="tab" data-chat="person" aria-selected="${mode === 'person'}" class="${mode === 'person' ? 'on' : ''}">${d.revealed ? esc(first(g?.name)) : 'My person'}</button><button role="tab" data-chat="santa" aria-selected="${mode === 'santa'}" class="${mode === 'santa' ? 'on' : ''}">My Secret Santa</button></div>`;
  if (mode === 'person' && !d.revealed) return [seg + `<div class="empty">${ic('lock', 'lg')}<p><b>Reveal your person first</b></p><button class="btn b-berry b-sm" data-go="person">Go to reveal</button></div>`, ''];
  const list = (mode === 'person' ? d.chat.person : d.chat.santa) || [];
  const head = mode === 'person' ? `<div class="anon">${ic('mask')}<span>${esc(first(g.name))} sees you as "Your Secret Santa". Your name is never shown.</span></div>` : `<div class="anon">${ic('mask')}<span>Your Santa knows who you are. You only see "Your Secret Santa".</span></div>`;
  const when = at => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const bubs = list.map(m => m.hidden ? `<div class="bub them" style="opacity:.6"><i>Message reported and hidden</i></div>` :
    `<div class="bub ${m.mine ? 'me' : 'them'}">${esc(m.text)}<small>${m.mine ? 'You' : mode === 'person' ? esc(first(g.name)) : 'Your Secret Santa'} · ${when(m.at)}${!m.mine ? `<button class="rep" data-rep="${esc(m.id)}">Report</button>` : ''}</small></div>`).join('');
  const quick = mode === 'person' ? `<div class="qchips">${QUICK.map(q => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : '';
  const body = seg + head + `<div class="chat" id="chatBox" aria-live="polite">${bubs || `<div class="empty" style="padding:20px">${ic('chat', 'lg')}<p style="font-size:13px">${mode === 'person' ? 'Ask a question to pick the perfect gift.' : 'No messages from your Santa yet.'}</p></div>`}</div>${quick}`;
  const foot = `<form class="compose" id="compose"><input class="inp" id="chatIn" autocomplete="off" aria-label="Message" placeholder="${mode === 'person' ? 'Message ' + esc(first(g.name)) + ' anonymously' : 'Reply to your Secret Santa'}" maxlength="300"><button class="btn b-berry b-sm" id="chatSend" aria-label="Send">${ic('send')}</button></form>`;
  return [body, foot];
}

/* wish list */
function tabWish() { return wishForm(); }
function wishForm() {
  const w = S.wish, c = S.d.catalogue;
  return `<div class="pc"><b>My wish list</b><p class="muted" style="font-size:12.5px;margin:3px 0 8px">Only your own Secret Santa sees this. HR does not.</p>
  <b style="font-size:12.5px;color:var(--pine-d)">I like</b><div class="tags">${c.likes.map(l => `<button class="tag like ${w.likes.includes(l) ? 'on' : ''}" data-like="${esc(l)}" aria-pressed="${w.likes.includes(l)}">${esc(l)}</button>`).join('')}</div>
  <b style="font-size:12.5px;color:var(--berry-d)">Please avoid</b><div class="tags">${c.avoid.map(l => `<button class="tag avoid ${w.avoid.includes(l) ? 'on' : ''}" data-avoid="${esc(l)}" aria-pressed="${w.avoid.includes(l)}">${esc(l)}</button>`).join('')}</div>
  <label for="noteTa" style="font-size:12.5px;font-weight:700">A note for my Santa</label><textarea class="inp" id="noteTa" style="width:100%;height:70px;margin-top:4px" maxlength="160" placeholder="e.g. I'm trying to read more this year">${esc(w.note)}</textarea>
  <button class="btn b-berry" id="wishSave" style="width:100%;margin-top:8px">${ic('check')}Save my wish list</button>
  <div class="wor"><span>or</span></div>
  <button class="btn b-line ${S.d.wish.nothing ? 'on' : ''}" id="wishNone" style="width:100%" aria-pressed="${!!S.d.wish.nothing}">${ic(S.d.wish.nothing ? 'check' : 'gift')}Nothing special, surprise me</button></div>`;
}

/* gift day */
function tabEvent() {
  const d = S.d, s = d.settings;
  let b = `<div class="pc" style="text-align:center"><b style="font-family:Georgia,serif;font-size:18px">${esc(s.event)}</b>${d.giftDay ? `<div class="nm" style="font-size:22px;margin:10px 0">It's gift day!</div>` : countdown(s.giftDay, 'Time until gift day')}<div class="facts" style="justify-content:center"><span><b>Budget</b> ${money(s.budget)}</span><span><b>When</b> ${fmtDate(s.giftDay)}</span>${s.where ? `<span><b>Where</b> ${esc(s.where)}</span>` : ''}</div></div>`;
  if (!s.showSanta) return b;
  if (!d.giftDay) return b + `<div class="pc" style="text-align:center"><span style="color:var(--grape)">${ic('mask', 'lg')}</span><p style="margin:6px 0 2px"><b>Guess your Santa</b></p><p class="muted" style="font-size:12.5px;margin:0">Unlocks on gift day. Until then, your Santa is a secret.</p></div>`;
  const gs = d.guess;
  if (gs.santa) return b + `<div class="pc reveal" style="text-align:center"><div class="muted" style="font-size:12.5px">Your Secret Santa was</div><div class="nm">${esc(gs.santa)}</div><span class="chip ${gs.right ? 'c-ok' : 'c-grape'}">${gs.right ? 'You guessed right!' : 'Better luck next year!'}</span></div>`;
  return b + `<div class="pc"><b>${ic('mask')} Guess your Santa</b><p class="muted" style="font-size:12.5px;margin:4px 0 8px">Who do you think was buying for you? ${gs.max - gs.used} guess${gs.max - gs.used === 1 ? '' : 'es'} left.</p><label for="guessSel" class="muted" style="font-size:12px">Your guess</label><select class="inp" id="guessSel" style="width:100%">${gs.options.map(n => `<option>${esc(n)}</option>`).join('')}</select><button class="btn b-berry b-sm" id="guessBtn" style="width:100%;margin-top:8px">${ic('star')}Lock my guess</button></div>`;
}

/* ---------------------------------------------------------------- actions */
async function call(action, data, btn) {
  busy(btn, true);
  try { return await api(action, { code, ...data }); }
  catch (e) { if (['signin', 'not_for_you', 'not_found'].includes(e.code)) onError(e); else toast(e.message, 'alert'); return null; }
  finally { busy(btn, false); }
}
async function doReveal() {
  const r = await call('me.reveal', {});
  if (!r) return;
  S.d = r; S.flipped = false; render(); confetti();
}
function bind() {
  const d = S.d;
  $$('[data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
  $$('[data-go]').forEach(b => b.onclick = () => { if (b.dataset.chatto) S.chatTo = b.dataset.chatto; go(b.dataset.go); });
  $$('[data-style]').forEach(b => b.onclick = () => { S.style = b.dataset.style; store('style', S.style); render(); });
  const gb = $('#gbx'); if (gb) gb.onclick = () => { gb.classList.add('open'); gb.disabled = true; setTimeout(doReveal, 650); };
  if ($('#scv')) initScratch();
  const sk = $('#skip'); if (sk) sk.onclick = doReveal;
  const sp = $('#spinBtn'); if (sp) sp.onclick = () => spin(sp);
  const fl = $('#flip'); if (fl) { const f = () => { S.flipped = !S.flipped; fl.classList.toggle('on', S.flipped); }; fl.onclick = f; fl.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }; }
  $$('#track [data-st]').forEach(b => b.onclick = async () => {
    const v = +b.dataset.st; if (d.gift.stage === v) return;
    const r = await call('me.setStage', { stage: v }); if (!r) return;
    d.gift.stage = r.stage; render();
    if (r.stage === 3) { confetti(); toast('Gift ready! See you on gift day.', 'gift'); }
  });
  $$('[data-save]').forEach(b => b.onclick = async () => {
    const t = b.dataset.save, next = d.gift.saved.includes(t) ? d.gift.saved.filter(x => x !== t) : [...d.gift.saved, t];
    if (await call('me.saveIdeas', { saved: next })) { d.gift.saved = next; render(); }
  });
  const mi = $('#moreIdeas'); if (mi) mi.onclick = () => { S.ideaSeed++; render(); };
  $$('[data-chat]').forEach(b => b.onclick = () => { S.chatTo = b.dataset.chat; render(); });
  $$('[data-q]').forEach(b => b.onclick = () => { const ci = $('#chatIn'); ci.value = b.dataset.q; ci.focus(); });
  const cf = $('#compose'); if (cf) cf.onsubmit = async e => {
    e.preventDefault();
    const t = $('#chatIn').value.trim(); if (!t) return;
    const r = await call('me.send', { to: S.chatTo, text: t }, $('#chatSend'));
    if (r) { d.chat = r.chat; render(); $('#chatIn')?.focus(); }
  };
  $$('[data-rep]').forEach(b => b.onclick = async () => {
    if (!confirm('Report this message? It will be hidden and sent to HR, without your name.')) return;
    const r = await call('me.report', { id: b.dataset.rep });
    if (r) { d.chat = r.chat; render(); toast('Reported to HR. The message is hidden.', 'flag'); }
  });
  $$('[data-like]').forEach(b => b.onclick = () => { const t = b.dataset.like, w = S.wish; w.likes = w.likes.includes(t) ? w.likes.filter(x => x !== t) : [...w.likes, t]; keepNote(); render(); });
  $$('[data-avoid]').forEach(b => b.onclick = () => { const t = b.dataset.avoid, w = S.wish; w.avoid = w.avoid.includes(t) ? w.avoid.filter(x => x !== t) : [...w.avoid, t]; keepNote(); render(); });
  const saveWish = async (btn, nothing) => {
    keepNote();
    const { likes, avoid, note } = S.wish, first = needWish();
    if (!nothing && !likes.length && !avoid.length && !note.trim()) return toast('Pick at least one wish, or choose "Nothing special".', 'alert');
    const r = await call('me.saveWishes', nothing ? { likes: [], avoid: [], note: '', nothing: true } : { likes, avoid, note }, btn);
    if (!r) return;
    if (r.me) S.d = r; else d.wish = r.wish;
    S.wish = JSON.parse(JSON.stringify(r.wish));
    const open = first && S.d.revealOpen;
    toast(open ? 'Saved. Now open your gift box!' : 'Saved. Only your Secret Santa will see it.', open ? 'gift' : 'heart');
    if (open) go('person'); else render();
  };
  const ws = $('#wishSave'); if (ws) ws.onclick = () => saveWish(ws, false);
  const wn = $('#wishNone'); if (wn) wn.onclick = () => {
    keepNote();
    const w = S.wish;
    if ((w.likes.length || w.avoid.length || w.note.trim()) && !confirm('Clear your wishes and tell your Santa "Nothing special"?')) return;
    saveWish(wn, true);
  };
  const gbn = $('#guessBtn'); if (gbn) gbn.onclick = async () => {
    const r = await call('me.guess', { name: $('#guessSel').value }, gbn); if (!r) return;
    d.guess.used = r.used;
    if (r.santa) { d.guess.santa = r.santa; d.guess.right = r.right; }
    render();
    if (r.right) confetti(); else if (!r.santa) toast('Not quite. Try again!', 'mask');
  };
}
function keepNote() { const n = $('#noteTa'); if (n) S.wish.note = n.value; }

/* ---------------------------------------------------------------- reveal styles */
function spin(btn) {
  btn.disabled = true;
  const win = $('#slotWin'), el = $('#slotName'), name = S.d.giftee?.name || '?';
  win.classList.add('spin'); let delay = 45, i = 0;
  (function tick() {
    el.textContent = REEL[i++ % REEL.length]; delay *= 1.16;
    if (delay < 380) setTimeout(tick, delay);
    else { win.classList.remove('spin'); el.textContent = name; win.classList.add('hit'); setTimeout(doReveal, 900); }
  })();
}
function initScratch() {
  const cv = $('#scv'), box = $('#scr'), r = box.getBoundingClientRect();
  if (!r.width) return;
  const dpr = devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr;
  const c = cv.getContext('2d', { willReadFrequently: true }); c.scale(dpr, dpr);
  const gr = c.createLinearGradient(0, 0, r.width, r.height); gr.addColorStop(0, '#f4b740'); gr.addColorStop(0.5, '#ffd98a'); gr.addColorStop(1, '#d9962a');
  c.fillStyle = gr; c.fillRect(0, 0, r.width, r.height);
  c.fillStyle = 'rgba(90,60,0,.55)'; c.font = '700 15px Segoe UI, sans-serif'; c.textAlign = 'center'; c.fillText('Scratch here', r.width / 2, r.height / 2 + 5);
  c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000';
  let down = false, moves = 0, done = false;
  const at = ev => { const b = cv.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };
  const scratch = ev => { if (!down || done) return; const [x, y] = at(ev); c.beginPath(); c.arc(x, y, 18, 0, 7); c.fill(); if (++moves % 8 === 0) check(); };
  function check() {
    const px = c.getImageData(0, 0, cv.width, cv.height).data; let cl = 0, t = 0;
    for (let i = 3; i < px.length; i += 64) { t++; if (px[i] === 0) cl++; }
    if (cl / t > 0.5) { done = true; cv.style.opacity = 0; setTimeout(doReveal, 450); }
  }
  cv.onpointerdown = e => { down = true; try { cv.setPointerCapture(e.pointerId); } catch {} scratch(e); };
  cv.onpointermove = scratch; cv.onpointerup = () => { down = false; check(); };
}

start();
