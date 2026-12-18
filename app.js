// ═══════════════════════════════════════════════════════════════════
//  Bug Hunter HQ: how the page works
//  Settings (Sheet link, games, quests, labels) are in settings.js.
//
//  Safety rule for this file: text from testers is only ever added to
//  the page with el() below, which treats it as plain text. Never use
//  innerHTML with anything a tester wrote.
// ═══════════════════════════════════════════════════════════════════
'use strict';

// Where this browser remembers things
const SAVED = {
  code:     'iqb_code',       // the tester's code, so they stay logged in
  done:     'iqb_done',       // ticked quests
  seenHelp: 'iqb_seen_help',  // "How it works" has been shown once
};

const DEMO = !ENDPOINT.startsWith('https://script.google.com/');
const CLOSED = ['fixed', 'wontfix', 'duplicate'];     // not counted as "open"
const AT_THE_END = ['wontfix', 'duplicate'];          // dimmed, at the end of their group
const REFRESH_EVERY = 60 * 1000;                       // ms

const state = {
  code: '',
  nickname: '',
  admin: false,
  entries: [],
  editing: null,     // id of the report HQ is editing on the board
};


// ═══════════════════════════════════════════════════════════════════
//  Helpers
// ═══════════════════════════════════════════════════════════════════
const $ = id => document.getElementById(id);

// Makes an element. Strings in children become plain text, never HTML.
//   el('div', { class: 'title', onclick: fn }, 'Hello', otherElement)
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child != null && child !== false) node.append(child);
  }
  return node;
}

function showMsg(box, text, ok = false) {
  box.replaceChildren(el('div', { class: 'msg ' + (ok ? 'ok' : 'err') }, text));
}

// Reads something saved in this browser, or gives `fallback` if it's missing or broken.
function loadSaved(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch (err) { return fallback; }
}

const checkedValue = name => (document.querySelector(`input[name=${name}]:checked`) || {}).value || '';
const areaLabel = id => (AREAS.find(a => a.id === id) || {}).label || id;
const typeInfo  = id => TYPES.find(t => t.id === id);
const sevInfo   = id => SEVERITIES.find(s => s.id === String(id));
const statusOf  = e => STATUS[e.status] ? e.status : 'new';

function statusPill(e) {
  const key = statusOf(e);
  let label = STATUS[key].label;
  if (key === 'fixed' && e.fixedIn) label += ` (${e.fixedIn})`;
  return el('span', { class: 'status s-' + key }, label);
}

const NETWORK_ERROR = 'Can\'t reach HQ. Check your internet and try again.';


// ═══════════════════════════════════════════════════════════════════
//  Talking to the Google Sheet (or to demo.js in demo mode)
// ═══════════════════════════════════════════════════════════════════
async function api(request) {
  const body = { ...request, code: request.code || state.code };
  if (DEMO) return demoApi(body);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    // text/plain keeps this a "simple" request: Apps Script can't answer
    // the extra check browsers make for other content types.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('network');
  return res.json();
}


// ═══════════════════════════════════════════════════════════════════
//  Logging in and out
// ═══════════════════════════════════════════════════════════════════
async function login(code, quiet = false) {
  code = code.trim().toUpperCase();
  if (!code) return;
  try {
    const r = await api({ action: 'list', code });
    if (!r.ok) {
      if (!quiet) {
        showMsg($('loginMsg'), r.error === 'badcode'
          ? 'Hmm, that code doesn\'t work. Check it in your volunteer pack.'
          : 'Something went wrong. Try again in a minute.');
      }
      if (r.error === 'badcode') localStorage.removeItem(SAVED.code);
      showView('login');
      return;
    }
    state.code = code;
    state.nickname = r.nickname;
    state.admin = !!r.admin;
    state.entries = r.entries;
    localStorage.setItem(SAVED.code, code);
    $('whoName').textContent = r.nickname;
    setAdminUI();
    showView('main');
    renderBoard();
  } catch (err) {
    showMsg($('loginMsg'), NETWORK_ERROR);
    showView('login');
  }
}

function logout() {
  localStorage.removeItem(SAVED.code);
  Object.assign(state, { code: '', nickname: '', admin: false, entries: [], editing: null });
  setAdminUI();
  openTab('quests');
  $('codeInput').value = '';
  $('loginMsg').replaceChildren();
  showView('login');
}

function showView(view) {
  $('loginView').hidden = view !== 'login';
  $('mainView').hidden = view !== 'main';
  $('who').hidden = view !== 'main';
}

$('loginForm').addEventListener('submit', ev => { ev.preventDefault(); login($('codeInput').value); });
$('logout').addEventListener('click', logout);


// ═══════════════════════════════════════════════════════════════════
//  Tabs
// ═══════════════════════════════════════════════════════════════════
const TABS = ['quests', 'board', 'report', 'hq'];

function openTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  TABS.forEach(n => { $('tab-' + n).hidden = n !== name; });
  if (name === 'board' || name === 'hq') refresh();
  if (name === 'hq') loadTesters();
  window.scrollTo({ top: 0 });
}

document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => openTab(t.dataset.tab)));
document.querySelectorAll('[data-go]').forEach(link => link.addEventListener('click', ev => {
  ev.preventDefault();
  openTab(link.dataset.go);
}));


// ═══════════════════════════════════════════════════════════════════
//  Tab: Test quests
// ═══════════════════════════════════════════════════════════════════
const done = new Set(loadSaved(SAVED.done, []));

function toggleQuest(id, isDone) {
  if (isDone) done.add(id); else done.delete(id);
  localStorage.setItem(SAVED.done, JSON.stringify([...done]));
  renderQuests();
}

function questRow(area, q) {
  return el('div', { class: 'quest' + (done.has(q.id) ? ' done' : '') },
    el('input', { type: 'checkbox', id: 'q-' + q.id, checked: done.has(q.id),
                  onchange: ev => toggleQuest(q.id, ev.target.checked) }),
    el('label', { for: 'q-' + q.id }, q.text, q.tip ? el('span', { class: 'tip' }, q.tip) : null),
    el('button', { class: 'btn ghost report', type: 'button', onclick: () => startReport(area, q.text) }, 'Report'));
}

function renderQuests() {
  let total = 0, ticked = 0;
  const groups = QUESTS.map(group => {
    const n = group.items.filter(q => done.has(q.id)).length;
    total += group.items.length;
    ticked += n;
    return el('div', { class: 'quest-group' },
      el('h3', { class: 'area-title' }, areaLabel(group.area),
        el('span', { class: 'count' }, `${n} / ${group.items.length}`)),
      group.items.map(q => questRow(group.area, q)));
  });
  $('questAreas').replaceChildren(...groups);
  $('progressBar').style.width = (total ? 100 * ticked / total : 0) + '%';
  $('progressText').textContent = ticked === total
    ? `All ${total} quests done. Legendary bug hunter!`
    : `${ticked} of ${total} quests done`;
}


// ═══════════════════════════════════════════════════════════════════
//  Tab: The board
// ═══════════════════════════════════════════════════════════════════
async function refresh() {
  if (!state.code) return;
  try {
    const r = await api({ action: 'list' });
    if (r.ok) { state.entries = r.entries; renderBoard(); }
  } catch (err) { /* keep showing what we have */ }
}

// Keep the board up to date while it's open, but never while HQ is
// typing in an editor (re-drawing would throw their changes away).
setInterval(() => {
  if (!$('tab-board').hidden && state.editing == null) refresh();
}, REFRESH_EVERY);

function voteButton(entry) {
  const canVote = !entry.mine && entry.status !== 'pending' && entry.status !== 'duplicate';
  return el('button', {
    class: 'vote' + (entry.voted ? ' on' : ''),
    type: 'button',
    disabled: !canVote,
    'aria-label': `Thumbs up, ${entry.votes}` + (entry.voted ? ', you gave one' : ''),
    title: entry.mine ? 'This is your own report'
         : entry.voted ? 'Tap again to take back your thumbs up'
         : 'Same for me, or I want this too',
    onclick: async ev => {
      ev.currentTarget.disabled = true;
      try {
        const r = await api({ action: 'vote', id: entry.id });
        if (r.ok) { entry.votes = r.votes; entry.voted = r.voted; }
      } catch (err) { /* button comes back as it was */ }
      renderBoard();
      updateSimilar();
    },
  }, `👍 ${entry.votes}`);
}

// One report. In the HQ list (alwaysEdit) its editor is always open.
function entryCard(e, alwaysEdit = false) {
  const editing = state.admin && (alwaysEdit || state.editing === e.id);
  const sev = sevInfo(e.severity);
  const kind = e.type === 'bug' && sev ? sev.label
             : e.type === 'confusing' ? 'Confusing'
             : e.type === 'idea' ? 'Idea' : '';
  const meta = [areaLabel(e.area), kind, e.mine ? 'you' : e.nickname, e.device,
                e.version ? 'v' + e.version : '', '#' + e.id].filter(Boolean).join(' · ');

  let cls = 'entry';
  if (e.status === 'pending' && !alwaysEdit) cls += ' pending';
  if (AT_THE_END.includes(e.status)) cls += ' closed';

  const editButton = state.admin && !alwaysEdit
    ? el('button', { class: 'btn editbtn', type: 'button',
                     onclick: () => { state.editing = editing ? null : e.id; renderBoard(); } },
         editing ? 'Close' : 'Edit')
    : null;

  return el('div', { class: cls },
    voteButton(e),
    el('div', { class: 'body' },
      el('div', { class: 'top' }, el('div', { class: 'title' }, e.title || '(no title)'), statusPill(e)),
      e.details ? el('div', { class: 'details' }, e.details) : null,
      e.suggestion ? el('div', { class: 'details' }, el('b', {}, 'How to fix it: '), e.suggestion) : null,
      el('div', { class: 'meta' }, meta, editButton),
      e.reply ? el('div', { class: 'reply' }, el('b', {}, 'HQ: '), e.reply) : null,
      editing ? editor(e, alwaysEdit) : null));
}

function matchesFilters(e) {
  const area = $('fArea').value, status = $('fStatus').value;
  const search = $('search').value.trim().toLowerCase();
  if (area && e.area !== area) return false;
  if (status === 'open' && CLOSED.includes(e.status)) return false;
  if (status === 'mine' && !e.mine) return false;
  if (status && !['open', 'mine'].includes(status) && e.status !== status) return false;
  if (search && !`${e.title} ${e.details} #${e.id}`.toLowerCase().includes(search)) return false;
  return true;
}

function sortOrder() {
  const newest  = (a, b) => b.id - a.id;
  const votes   = (a, b) => b.votes - a.votes || newest(a, b);
  const serious = (a, b) => (+b.severity || 0) - (+a.severity || 0) || votes(a, b);
  const chosen = { new: newest, votes, severity: serious }[$('fSort').value] || newest;
  const atEnd = e => (AT_THE_END.includes(e.status) ? 1 : 0);
  return (a, b) => atEnd(a) - atEnd(b) || chosen(a, b);
}

function renderBoard() {
  const open = state.entries.filter(e => !CLOSED.includes(e.status)).length;
  $('boardCount').textContent = open;
  $('boardCount').hidden = !open;
  if (state.admin) renderPending();

  const list = state.entries.filter(matchesFilters);
  if (!list.length) {
    $('entries').replaceChildren(el('div', { class: 'empty panel' }, state.entries.length
      ? 'Nothing matches. Try another filter.'
      : 'The board is empty so far. Be the first to report something!'));
    return;
  }
  const order = sortOrder();
  $('entries').replaceChildren(...GROUPS.flatMap(group => {
    const items = list.filter(e => group.types.includes(e.type)).sort(order);
    if (!items.length) return [];
    return [el('h3', { class: 'group' }, group.label, el('span', {}, String(items.length))),
            ...items.map(e => entryCard(e))];
  }));
}

['search', 'fArea', 'fStatus', 'fSort'].forEach(id => $(id).addEventListener('input', renderBoard));


// ═══════════════════════════════════════════════════════════════════
//  Tab: Report something
// ═══════════════════════════════════════════════════════════════════
function makeChoices(boxId, name, options) {
  $(boxId).replaceChildren(...options.map(o => el('label', { class: 'choice' },
    el('input', { type: 'radio', name, value: o.id }),
    el('span', { title: o.sub }, o.label))));
}

// Shows or hides the parts of the form that depend on "What is it?".
function updateTypeBits() {
  const type = checkedValue('type'), sev = checkedValue('severity');
  $('severityField').hidden = !!type && type !== 'bug';
  $('fixField').hidden = !!type && type !== 'bug' && type !== 'confusing';
  $('detailsHint').textContent = type ? `(${typeInfo(type).hint})` : '';
  $('typeSub').textContent = type ? typeInfo(type).sub : '';
  $('sevSub').textContent = sev ? sevInfo(sev).sub : '';
}

// Opens the form from a quest's "Report" button.
function startReport(area, questText) {
  openTab('report');
  $('rArea').value = area;
  $('rAreaOther').hidden = true;
  if (questText && !$('rDetails').value) $('rDetails').value = `While doing the quest "${questText}": `;
  $('rTitle').focus();
}

// "Is it one of these?": reports that share words with what's being typed,
// so testers give a 👍 instead of posting the same thing again.
const IGNORE = new Set(('the a an and or of to in on it is i my me when with for at this that was not ' +
                        'does doesnt dont cant can be de het een en').split(' '));
const wordsOf = text => (text.toLowerCase().match(/[a-z0-9à-ÿ]+/g) || [])
  .filter(w => w.length > 2 && !IGNORE.has(w));

function updateSimilar() {
  const typed = new Set(wordsOf($('rTitle').value + ' ' + $('rDetails').value));
  if (!typed.size) { $('similar').hidden = true; return; }
  const area = $('rArea').value;
  const scored = state.entries
    .filter(e => e.status !== 'pending' && e.status !== 'duplicate' && !e.mine)
    .map(e => {
      const theirs = new Set(wordsOf(e.title + ' ' + e.details));
      let score = [...typed].filter(w => theirs.has(w)).length;
      if (area && e.area === area) score += 0.5;
      return { e, score };
    })
    .filter(x => x.score >= 1.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  $('similar').hidden = !scored.length;
  $('similarList').replaceChildren(...scored.map(({ e }) => el('div', { class: 'row' },
    el('span', {}, `#${e.id} ${e.title} `, statusPill(e)),
    voteButton(e))));
}

function readReportForm() {
  const type = checkedValue('type');
  const details = $('rDetails').value.trim();
  return {
    type,
    area: $('rArea').value === '_other' ? $('rAreaOther').value.trim() : $('rArea').value,
    severity: type === 'bug' ? checkedValue('severity') : '',
    title: $('rTitle').value.trim(),
    // Drop the "While doing the quest…" starter if nothing was added after it.
    details: /^While doing the quest "[^"]*":$/.test(details) ? '' : details,
    suggestion: type === 'bug' || type === 'confusing' ? $('rFix').value.trim() : '',
    device: $('rDevice').value.trim(),
    version: $('rVersion').value.trim(),
  };
}

function whatIsMissing(entry) {
  if (!entry.type) return 'Choose what it is (broken, confusing, idea or loved it).';
  if (!entry.area) return $('rArea').value === '_other' ? 'Type where it happened.' : 'Choose where it happened.';
  if (entry.type === 'bug' && !entry.severity) return 'Choose how bad it is.';
  if (entry.title.length < 4) return 'Write a short one-line summary.';
  return '';
}

function clearReportForm() {
  $('rTitle').value = '';
  $('rDetails').value = '';
  $('rFix').value = '';
  document.querySelectorAll('#reportForm input[type=radio]').forEach(x => { x.checked = false; });
  updateTypeBits();
  $('similar').hidden = true;
}

async function sendReport(ev) {
  ev.preventDefault();
  const entry = readReportForm();
  const missing = whatIsMissing(entry);
  if (missing) return showMsg($('reportMsg'), missing);

  $('submitBtn').disabled = true;
  try {
    const r = await api({ action: 'submit', entry });
    if (r.ok) {
      showMsg($('reportMsg'), `Thanks, agent! Report #${r.id} is in. It appears on the board for everyone once HQ has checked it.`, true);
      clearReportForm();
      refresh();
    } else {
      showMsg($('reportMsg'), r.error === 'limit'
        ? 'Wow, that\'s a lot of reports today! Take a break and send the rest tomorrow.'
        : 'That didn\'t send. Try again in a minute.');
    }
  } catch (err) {
    showMsg($('reportMsg'), NETWORK_ERROR);
  }
  $('submitBtn').disabled = false;
}

// Set up the form
makeChoices('typeChoices', 'type', TYPES);
makeChoices('sevChoices', 'severity', SEVERITIES);
document.querySelectorAll('input[name=type], input[name=severity]')
  .forEach(r => r.addEventListener('change', updateTypeBits));

$('rArea').replaceChildren(
  el('option', { value: '' }, 'Choose…'),
  ...AREAS.map(a => el('option', { value: a.id }, a.label)),
  el('option', { value: '_other' }, 'Other (type it)'));
$('rArea').addEventListener('change', () => {
  $('rAreaOther').hidden = $('rArea').value !== '_other';
  if (!$('rAreaOther').hidden) $('rAreaOther').focus();
});

let similarTimer;
['rTitle', 'rDetails', 'rArea'].forEach(id => $(id).addEventListener('input', () => {
  clearTimeout(similarTimer);
  similarTimer = setTimeout(updateSimilar, 250);
}));
$('reportForm').addEventListener('submit', sendReport);


// ═══════════════════════════════════════════════════════════════════
//  Tab: HQ (only for a code with Role "admin" in the Sheet)
//  The Sheet script checks the code again for every HQ action, so
//  hiding this tab is only for tidiness, not for safety.
// ═══════════════════════════════════════════════════════════════════
function setAdminUI() {
  $('hqTab').hidden = !state.admin;

  // Extra board filter for HQ
  const pendingOption = $('fStatus').querySelector('option[value=pending]');
  if (state.admin && !pendingOption) $('fStatus').append(el('option', { value: 'pending' }, STATUS.pending.label));
  if (!state.admin && pendingOption) pendingOption.remove();

  // "How it works" starts open the first time a tester logs in
  $('help').open = !state.admin && !localStorage.getItem(SAVED.seenHelp);
  localStorage.setItem(SAVED.seenHelp, '1');
}

function editor(e, approveMode) {
  const field = {
    status:  el('select', {}, Object.entries(STATUS).map(([key, s]) =>
               el('option', { value: key, selected: key === e.status }, s.label))),
    fixedIn: el('input', { type: 'text', maxlength: 12, value: e.fixedIn || '', placeholder: 'e.g. 1.10' }),
    title:   el('input', { type: 'text', maxlength: 120, value: e.title || '' }),
    details: el('textarea', { maxlength: 2000 }, e.details || ''),
    reply:   el('textarea', { maxlength: 1000, placeholder: 'Shown under the report as "HQ: …"' }, e.reply || ''),
  };
  const msg = el('div');

  async function save(changes = {}) {
    try {
      const r = await api({
        action: 'update', id: e.id,
        status: field.status.value, fixedIn: field.fixedIn.value, title: field.title.value,
        details: field.details.value, reply: field.reply.value, ...changes,
      });
      if (!r.ok) return showMsg(msg, 'Not saved: ' + r.error);
      state.editing = null;
      await refresh();
    } catch (err) { showMsg(msg, NETWORK_ERROR); }
  }

  async function remove() {
    if (!confirm(`Delete report #${e.id} for good? This can't be undone.`)) return;
    try {
      const r = await api({ action: 'delete', id: e.id });
      if (!r.ok) return showMsg(msg, 'Not deleted: ' + r.error);
      state.editing = null;
      refresh();
    } catch (err) { showMsg(msg, NETWORK_ERROR); }
  }

  return el('div', { class: 'editor' },
    el('div', { class: 'row2' },
      el('div', {}, el('label', {}, 'Status'), field.status),
      el('div', {}, el('label', {}, 'Fixed in version'), field.fixedIn)),
    el('div', {}, el('label', {}, 'Title (tidy it if needed)'), field.title),
    el('div', {}, el('label', {}, 'Details'), field.details),
    el('div', {}, el('label', {}, 'Reply from HQ'), field.reply),
    el('div', { class: 'actions' },
      approveMode ? el('button', { class: 'btn ok', type: 'button', onclick: () => save({ status: 'new' }) }, '✓ Approve') : null,
      el('button', { class: 'btn solid', type: 'button', onclick: () => save() }, approveMode ? 'Save with this status' : 'Save'),
      el('button', { class: 'btn danger', type: 'button', onclick: remove }, 'Delete')),
    msg);
}

function renderPending() {
  const pending = state.entries.filter(e => e.status === 'pending').sort((a, b) => a.id - b.id);
  $('pendingBadge').hidden = !pending.length;
  $('pendingBadge').textContent = pending.length;
  $('pendingList').replaceChildren(...(pending.length
    ? pending.map(e => entryCard(e, true))
    : [el('div', { class: 'empty' }, 'All caught up!')]));
}

async function setTesterActive(tester, active) {
  const r = await api({ action: 'setTester', target: tester.code, active }).catch(() => ({}));
  if (!r.ok) showMsg($('testerMsg'), 'Not changed. Try again.');
  loadTesters();
}

function testerRow(t) {
  const activeBox = t.admin ? '—' : el('input', {
    type: 'checkbox', checked: t.active, 'aria-label': 'Active: ' + t.nickname,
    onchange: ev => setTesterActive(t, ev.target.checked),
  });
  return el('tr', { class: t.active ? '' : 'off' },
    el('td', {}, el('code', {}, t.code)),
    el('td', {}, t.nickname + (t.admin ? ' (HQ)' : '')),
    el('td', {}, String(t.reports)),
    el('td', { class: 'muted' }, t.notes),
    el('td', {}, activeBox));
}

async function loadTesters() {
  try {
    const r = await api({ action: 'testers' });
    if (!r.ok) return showMsg($('testerMsg'), 'Couldn\'t load testers: ' + r.error);
    $('testerList').replaceChildren(el('table', { class: 'testers' },
      el('tr', {}, ['Code', 'Nickname', 'Reports', 'Notes', 'Active'].map(h => el('th', {}, h))),
      r.testers.map(testerRow)));
  } catch (err) { showMsg($('testerMsg'), NETWORK_ERROR); }
}

$('addTesterForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const nickname = $('newNick').value.trim();
  if (!nickname) return showMsg($('testerMsg'), 'Give the tester a nickname first.');
  try {
    const r = await api({ action: 'addTester', nickname, notes: $('newNotes').value.trim() });
    if (!r.ok) return showMsg($('testerMsg'), 'Not added: ' + r.error);
    showMsg($('testerMsg'), `Added ${nickname}. Their code is ${r.code}`, true);
    $('newNick').value = '';
    $('newNotes').value = '';
    loadTesters();
  } catch (err) { showMsg($('testerMsg'), NETWORK_ERROR); }
});


// ═══════════════════════════════════════════════════════════════════
//  Guessing the device and game version (testers can change both)
// ═══════════════════════════════════════════════════════════════════
function guessDevice() {
  const ua = navigator.userAgent;
  const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;   // iPads say they're Macs
  const system =
      /iPad/.test(ua) || touchMac ? 'iPad'
    : /iPhone/.test(ua)           ? 'iPhone'
    : /Android/.test(ua)          ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /Macintosh/.test(ua)        ? 'Mac'
    : /Windows/.test(ua)          ? 'Windows'
    : /CrOS/.test(ua)             ? 'Chromebook'
    : /Linux/.test(ua)            ? 'Linux'
    : 'Other';
  const browser =
      /Edg\//.test(ua)            ? 'Edge'
    : /Firefox|FxiOS/.test(ua)    ? 'Firefox'
    : /Chrome|CriOS/.test(ua)     ? 'Chrome'
    : /Safari/.test(ua)           ? 'Safari'
    : 'browser';
  return `${system}, ${browser}`;
}

// Reads "Version 1.09" from the game's page.
async function guessVersion() {
  try {
    const html = await (await fetch(GAME_URL, { cache: 'no-store' })).text();
    const found = html.match(/Version (\d+\.\d+)/);
    if (found && !$('rVersion').value) $('rVersion').value = found[1];
  } catch (err) { /* testers type it themselves */ }
}


// ═══════════════════════════════════════════════════════════════════
//  Start
// ═══════════════════════════════════════════════════════════════════
$('demoBanner').hidden = !DEMO;
$('gameLink').href = GAME_URL;
$('stealthLink').href = GAME_URL + 'games/stealth/';
$('fArea').append(...AREAS.map(a => el('option', { value: a.id }, a.label)));
$('legend').replaceChildren(...Object.entries(STATUS).flatMap(([key, s]) => [
  el('dt', {}, el('span', { class: 'status s-' + key }, s.label)),
  el('dd', {}, s.means),
]));
$('rDevice').value = guessDevice();
guessVersion();
renderQuests();
openTab('quests');

const savedCode = localStorage.getItem(SAVED.code);
if (savedCode) login(savedCode, true);
else showView('login');
