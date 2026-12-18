// ═══════════════════════════════════════════════════════════════════
//  Immune Quest: Bug Hunter HQ (the beta testers' board)
//  Google Apps Script that stores the board in a Google Sheet.
//
//  It belongs to its OWN Google Sheet, not the players' feedback Sheet.
//  Paste it into Extensions → Apps Script of that Sheet, run setup()
//  once, then deploy it as a Web App. See README.md.
//
//  The Sheet is only storage: you run everything (approving reports,
//  statuses, replies, testers) from the board page with your HQ code.
//
//  Safety rules this script keeps:
//  - Every request needs an active code from the Testers tab.
//  - HQ actions need a code whose Role is "admin".
//  - New reports stay hidden ("pending") until HQ approves them.
//  - Tester codes and HQ notes are never sent to testers.
//  - Everything testers type is stored as plain text (never a formula).
// ═══════════════════════════════════════════════════════════════════

var MAX_REPORTS_PER_DAY = 25;    // per tester (HQ has no limit)

// Must match STATUS and TYPES in settings.js (the board).
var STATUSES = ['pending', 'new', 'seen', 'working', 'fixed', 'wontfix', 'duplicate'];
var TYPES = ['bug', 'confusing', 'idea', 'love'];
var TYPES_WITH_FIX = ['bug', 'confusing'];          // can have a "how to fix it" suggestion
var SEVERITIES = ['1', '2', '3'];

// Text limits (the same as on the page)
var MAX = { code: 40, title: 120, details: 2000, suggestion: 1000, area: 60, device: 80, version: 12,
            reply: 1000, nickname: 30, notes: 200 };

// ── The Sheet's tabs and columns ────────────────────────────────────
// Columns are counted from 0. Add new columns at the END only, so older
// rows still line up.
var TESTER_HEADERS = ['Code', 'Nickname', 'Active', 'Role', 'Notes (HQ only)'];
var T = { code: 0, nickname: 1, active: 2, role: 3, notes: 4 };

var ENTRY_HEADERS = ['ID', 'Date', 'Tester code', 'Nickname', 'Type', 'Where', 'Severity (3 = stuck)',
                     'Title', 'Details', 'Device', 'Version', 'Status', 'Fixed in', 'HQ reply', 'Suggested fix'];
var COL = { id: 0, date: 1, code: 2, nickname: 3, type: 4, area: 5, severity: 6, title: 7, details: 8,
            device: 9, version: 10, status: 11, fixedIn: 12, reply: 13, suggestion: 14 };

var VOTE_HEADERS = ['Entry ID', 'Tester code', 'Date'];
var V = { id: 0, code: 1 };


// ═══════════════════════════════════════════════════════════════════
//  Run once from the editor: creates the tabs and your HQ code
// ═══════════════════════════════════════════════════════════════════
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var testers = makeTab_(ss, 'Testers', TESTER_HEADERS);
  makeTab_(ss, 'Entries', ENTRY_HEADERS);
  makeTab_(ss, 'Votes', VOTE_HEADERS);

  if (testers.getLastRow() < 2) {
    testers.appendRow([newCode_(ss, 'HQ', 10), 'HQ', true, 'admin', 'Your own code: keep it secret']);
  }

  // Remove the empty "Sheet1" a new spreadsheet starts with.
  var first = ss.getSheets()[0];
  if (['Testers', 'Entries', 'Votes'].indexOf(first.getName()) < 0 && first.getLastRow() === 0) {
    ss.deleteSheet(first);
  }
}

function makeTab_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}


// ═══════════════════════════════════════════════════════════════════
//  The board page sends every request here
// ═══════════════════════════════════════════════════════════════════
function doPost(e) {
  try {
    var p = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var me = findTester_(ss, p.code);
    if (!me) return reply_({ ok: false, error: 'badcode' });

    // Anyone with a code
    switch (p.action) {
      case 'list':   return reply_(list_(ss, me));
      case 'submit': return reply_(withLock_(function () { return submit_(ss, me, p.entry || {}); }));
      case 'vote':   return reply_(withLock_(function () { return vote_(ss, me, Number(p.id)); }));
    }

    // HQ only
    if (!me.admin) return reply_({ ok: false, error: 'not allowed' });
    switch (p.action) {
      case 'update':    return reply_(withLock_(function () { return update_(ss, p); }));
      case 'delete':    return reply_(withLock_(function () { return delete_(ss, Number(p.id)); }));
      case 'testers':   return reply_(testers_(ss));
      case 'addTester': return reply_(withLock_(function () { return addTester_(ss, p); }));
      case 'setTester': return reply_(withLock_(function () { return setTester_(ss, me, p); }));
    }
    return reply_({ ok: false, error: 'bad request' });
  } catch (err) {
    return reply_({ ok: false, error: 'bad request' });   // never send error details out
  }
}


// ═══════════════════════════════════════════════════════════════════
//  Anyone with a code
// ═══════════════════════════════════════════════════════════════════

// All reports this person may see, with 👍 counts.
function list_(ss, me) {
  var count = {}, votedByMe = {};
  rows_(ss, 'Votes').forEach(function (v) {
    var id = Number(v[V.id]);
    count[id] = (count[id] || 0) + 1;
    if (sameCode_(v[V.code], me.code)) votedByMe[id] = true;
  });

  var out = [];
  rows_(ss, 'Entries').forEach(function (r) {
    var id = Number(r[COL.id]);
    if (!id) return;
    var status = statusOf_(r);
    var mine = sameCode_(r[COL.code], me.code);
    if (status === 'pending' && !mine && !me.admin) return;   // not approved yet: only its author and HQ see it
    out.push({
      id: id, status: status, mine: mine,
      votes: count[id] || 0, voted: !!votedByMe[id],
      nickname:   text_(r[COL.nickname]),
      type:       text_(r[COL.type]),
      area:       text_(r[COL.area]),
      severity:   text_(r[COL.severity]),
      title:      text_(r[COL.title]),
      details:    text_(r[COL.details]),
      suggestion: text_(r[COL.suggestion]),
      device:     text_(r[COL.device]),
      version:    text_(r[COL.version]),
      fixedIn:    text_(r[COL.fixedIn]),
      reply:      text_(r[COL.reply])
      // The tester code is left out on purpose.
    });
  });
  return { ok: true, nickname: me.nickname, admin: me.admin, entries: out };
}

function submit_(ss, me, e) {
  var today = new Date().toDateString(), sentToday = 0, maxId = 0;
  rows_(ss, 'Entries').forEach(function (r) {
    maxId = Math.max(maxId, Number(r[COL.id]) || 0);
    var date = r[COL.date];
    if (sameCode_(r[COL.code], me.code) && date instanceof Date && date.toDateString() === today) sentToday++;
  });
  if (sentToday >= MAX_REPORTS_PER_DAY && !me.admin) return { ok: false, error: 'limit' };

  var type = TYPES.indexOf(e.type) >= 0 ? e.type : 'bug';
  if (clip_(e.title, MAX.title).length < 2) return { ok: false, error: 'empty' };
  var severity = type === 'bug' && SEVERITIES.indexOf(String(e.severity)) >= 0 ? String(e.severity) : '';
  var suggestion = TYPES_WITH_FIX.indexOf(type) >= 0 ? e.suggestion : '';

  var id = maxId + 1;
  var row = [];
  row[COL.id]         = id;
  row[COL.date]       = new Date();
  row[COL.code]       = plain_(me.code, MAX.code);
  row[COL.nickname]   = plain_(me.nickname, MAX.nickname);
  row[COL.type]       = type;
  row[COL.area]       = plain_(e.area, MAX.area);
  row[COL.severity]   = severity;
  row[COL.title]      = plain_(e.title, MAX.title);
  row[COL.details]    = plain_(e.details, MAX.details);
  row[COL.device]     = plain_(e.device, MAX.device);
  row[COL.version]    = plain_(e.version, MAX.version);
  row[COL.status]     = me.admin ? 'new' : 'pending';     // HQ's own reports skip the check
  row[COL.fixedIn]    = '';
  row[COL.reply]      = '';
  row[COL.suggestion] = plain_(suggestion, MAX.suggestion);
  ss.getSheetByName('Entries').appendRow(row);
  return { ok: true, id: id };
}

// 👍: the first tap adds one, the second takes it back.
function vote_(ss, me, id) {
  var entry = findEntryRow_(ss, id);
  if (!entry) return { ok: false, error: 'bad request' };
  var status = statusOf_(entry.values);
  if (status === 'pending' || status === 'duplicate' || sameCode_(entry.values[COL.code], me.code)) {
    return { ok: false, error: 'cannot vote' };
  }

  var sh = ss.getSheetByName('Votes');
  var votes = sh.getDataRange().getValues();
  var hadVoted = false, total = 0;
  for (var i = votes.length - 1; i >= 1; i--) {         // from the bottom, so deleting doesn't shift what's left
    if (Number(votes[i][V.id]) !== id) continue;
    if (sameCode_(votes[i][V.code], me.code)) { sh.deleteRow(i + 1); hadVoted = true; }
    else total++;
  }
  if (!hadVoted) {
    sh.appendRow([id, plain_(me.code, MAX.code), new Date()]);
    total++;
  }
  return { ok: true, votes: total, voted: !hadVoted };
}


// ═══════════════════════════════════════════════════════════════════
//  HQ only
// ═══════════════════════════════════════════════════════════════════

// Change a report's title, details, status, "fixed in" version and reply.
function update_(ss, p) {
  var entry = findEntryRow_(ss, Number(p.id));
  if (!entry) return { ok: false, error: 'not found' };
  var status = STATUSES.indexOf(p.status) >= 0 ? p.status : statusOf_(entry.values);
  var title = clip_(p.title, MAX.title) ? plain_(p.title, MAX.title) : plain_(entry.values[COL.title], MAX.title);

  // Title + Details sit side by side, and so do Status + Fixed in + HQ reply.
  entry.sheet.getRange(entry.row, COL.title + 1, 1, 2).setValues([[title, plain_(p.details, MAX.details)]]);
  entry.sheet.getRange(entry.row, COL.status + 1, 1, 3).setValues([[
    status, plain_(p.fixedIn, MAX.version), plain_(p.reply, MAX.reply)]]);
  return { ok: true };
}

// Delete a report and its 👍s.
function delete_(ss, id) {
  var entry = findEntryRow_(ss, id);
  if (!entry) return { ok: false, error: 'not found' };
  entry.sheet.deleteRow(entry.row);

  var sh = ss.getSheetByName('Votes');
  var votes = sh.getDataRange().getValues();
  for (var i = votes.length - 1; i >= 1; i--) {
    if (Number(votes[i][V.id]) === id) sh.deleteRow(i + 1);
  }
  return { ok: true };
}

// All testers, with their codes and notes, and how many reports each sent.
function testers_(ss) {
  var reports = {};
  rows_(ss, 'Entries').forEach(function (r) {
    var code = text_(r[COL.code]).toUpperCase();
    reports[code] = (reports[code] || 0) + 1;
  });
  var list = rows_(ss, 'Testers')
    .filter(function (r) { return text_(r[T.code]) !== ''; })
    .map(function (r) {
      var code = text_(r[T.code]).toUpperCase();
      return { code: code, nickname: text_(r[T.nickname]), active: isTrue_(r[T.active]),
               admin: isAdmin_(r), notes: text_(r[T.notes]), reports: reports[code] || 0 };
    });
  return { ok: true, testers: list };
}

function addTester_(ss, p) {
  if (!clip_(p.nickname, MAX.nickname)) return { ok: false, error: 'empty' };
  var code = newCode_(ss, 'AGENT', 6);
  ss.getSheetByName('Testers').appendRow([code, plain_(p.nickname, MAX.nickname), true, 'tester', plain_(p.notes, MAX.notes)]);
  return { ok: true, code: code };
}

// Switch a tester on or off. You can't switch yourself off.
function setTester_(ss, me, p) {
  var code = clip_(p.target, MAX.code).toUpperCase();
  if (code === me.code) return { ok: false, error: 'not yourself' };
  var sh = ss.getSheetByName('Testers');
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (sameCode_(rows[i][T.code], code)) {
      sh.getRange(i + 1, T.active + 1).setValue(p.active === true);
      return { ok: true };
    }
  }
  return { ok: false, error: 'not found' };
}


// ═══════════════════════════════════════════════════════════════════
//  Helpers
// ═══════════════════════════════════════════════════════════════════

// The tester with this code, if it exists and is switched on.
function findTester_(ss, code) {
  code = clip_(code, MAX.code).toUpperCase();
  if (!code) return null;
  var rows = rows_(ss, 'Testers');
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (sameCode_(r[T.code], code) && isTrue_(r[T.active])) {
      return { code: code, nickname: text_(r[T.nickname]) || 'Agent', admin: isAdmin_(r) };
    }
  }
  return null;
}

// The Sheet row of a report: { sheet, row (counted from 1), values }.
function findEntryRow_(ss, id) {
  if (!id) return null;
  var sh = ss.getSheetByName('Entries');
  var rows = sh.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (Number(rows[i][COL.id]) === id) return { sheet: sh, row: i + 1, values: rows[i] };
  }
  return null;
}

// All rows of a tab, without the header row.
function rows_(ss, name) {
  return ss.getSheetByName(name).getDataRange().getValues().slice(1);
}

function statusOf_(row) {
  var s = text_(row[COL.status]).toLowerCase();
  return STATUSES.indexOf(s) >= 0 ? s : 'pending';      // unknown status: keep it hidden
}

function isTrue_(v)      { return v === true || text_(v).toUpperCase() === 'TRUE'; }
function isAdmin_(r)     { return text_(r[T.role]).toLowerCase() === 'admin'; }
function sameCode_(a, b) { return text_(a).toUpperCase() === text_(b).toUpperCase(); }

// A Sheet value as a trimmed string.
function text_(v) { return String(v == null ? '' : v).trim(); }

// Typed text, trimmed and cut to `max` characters.
function clip_(v, max) { return text_(v).slice(0, max).trim(); }

// Typed text, ready to store. The ' at the start tells Sheets "this is
// plain text": it isn't shown or read back, but it stops "=…" becoming
// a formula and "1.10" becoming the number 1.1.
function plain_(v, max) {
  var s = clip_(v, max);
  return s ? "'" + s : '';
}

// New codes like AGENT-7KQ3XM. No 0/O or 1/I, so they're easy to type.
// The randomness comes from Utilities.getUuid(), which is made for this
// (Math.random() is too predictable for passwords).
function newCode_(ss, prefix, length) {
  var letters = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';   // 32 characters
  var taken = {};
  if (ss.getSheetByName('Testers')) {
    rows_(ss, 'Testers').forEach(function (r) { taken[text_(r[T.code]).toUpperCase()] = true; });
  }
  for (;;) {
    var code = prefix + '-';
    while (code.length < prefix.length + 1 + length) {
      // The first 12 hex digits of a UUID are fully random (6 bytes).
      var hex = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
      for (var i = 0; i < 12 && code.length < prefix.length + 1 + length; i += 2) {
        code += letters.charAt(parseInt(hex.substr(i, 2), 16) % 32);   // 256 / 32: every letter equally likely
      }
    }
    if (!taken[code]) return code;
  }
}

// Only one change at a time, so two testers can't get the same report ID.
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'busy' };
  try { return fn(); } finally { lock.releaseLock(); }
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
