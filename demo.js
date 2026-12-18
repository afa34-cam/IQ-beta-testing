// ═══════════════════════════════════════════════════════════════════
//  Bug Hunter HQ: DEMO MODE
//  A pretend version of apps-script/Code.gs that keeps everything in
//  this browser (localStorage), so the board can be tried before the
//  Google Sheet exists. Only used while ENDPOINT in settings.js isn't set.
//  It answers the same requests, with the same rules, as Code.gs.
// ═══════════════════════════════════════════════════════════════════

const DEMO_KEY = 'iqb_demo_db';

function demoLoad() {
  try {
    const saved = JSON.parse(localStorage.getItem(DEMO_KEY));
    if (saved && Array.isArray(saved.entries)) return saved;
  } catch (err) { /* broken save: start again */ }
  return {
    entries: [],
    votes: [],                                   // { id, code }
    testers: [
      { code: 'DEMO-HQ', nickname: 'HQ',         active: true, admin: true,  notes: 'You' },
      { code: 'DEMO-1',  nickname: 'Neutrophil', active: true, admin: false, notes: '' },
      { code: 'DEMO-2',  nickname: 'Macrophage', active: true, admin: false, notes: '' },
    ],
  };
}

// Same limits as Code.gs.
function demoText(value, max) {
  return String(value == null ? '' : value).slice(0, max).trim();
}

function demoApi(request) {
  const db = demoLoad();
  const save = () => localStorage.setItem(DEMO_KEY, JSON.stringify(db));
  const code = demoText(request.code, 40).toUpperCase();
  const me = db.testers.find(t => t.code === code && t.active);
  if (!me) return { ok: false, error: 'badcode' };

  const findEntry = id => db.entries.find(e => e.id === Number(id));
  const voteCount = id => db.votes.filter(v => v.id === id).length;

  // ── Anyone with a code ──
  switch (request.action) {
    case 'list': {
      const visible = db.entries.filter(e => e.status !== 'pending' || e.code === code || me.admin);
      return {
        ok: true, nickname: me.nickname, admin: me.admin,
        entries: visible.map(e => {
          const { code: author, ...shown } = e;            // tester codes never leave the "server"
          return { ...shown, votes: voteCount(e.id), mine: author === code,
                   voted: db.votes.some(v => v.id === e.id && v.code === code) };
        }),
      };
    }

    case 'submit': {
      const e = request.entry || {};
      const type = Object.keys(DEMO_TYPES).includes(e.type) ? e.type : 'bug';
      const title = demoText(e.title, 120);
      if (title.length < 2) return { ok: false, error: 'empty' };
      const id = db.entries.reduce((max, x) => Math.max(max, x.id), 0) + 1;
      db.entries.push({
        id, code, nickname: me.nickname, type,
        area:       demoText(e.area, 60),
        severity:   type === 'bug' && ['1', '2', '3'].includes(String(e.severity)) ? String(e.severity) : '',
        title,
        details:    demoText(e.details, 2000),
        suggestion: DEMO_TYPES[type] ? demoText(e.suggestion, 1000) : '',
        device:     demoText(e.device, 80),
        version:    demoText(e.version, 12),
        status:     me.admin ? 'new' : 'pending',
        fixedIn: '', reply: '',
      });
      save();
      return { ok: true, id };
    }

    case 'vote': {
      const e = findEntry(request.id);
      if (!e || e.code === code || e.status === 'pending' || e.status === 'duplicate') {
        return { ok: false, error: 'cannot vote' };
      }
      const i = db.votes.findIndex(v => v.id === e.id && v.code === code);
      if (i >= 0) db.votes.splice(i, 1);                 // second tap takes it back
      else db.votes.push({ id: e.id, code });
      save();
      return { ok: true, votes: voteCount(e.id), voted: i < 0 };
    }
  }

  // ── HQ only ──
  if (!me.admin) return { ok: false, error: 'not allowed' };
  switch (request.action) {
    case 'update': {
      const e = findEntry(request.id);
      if (!e) return { ok: false, error: 'not found' };
      if (STATUS[request.status]) e.status = request.status;
      e.title   = demoText(request.title, 120) || e.title;
      e.details = demoText(request.details, 2000);
      e.fixedIn = demoText(request.fixedIn, 12);
      e.reply   = demoText(request.reply, 1000);
      save();
      return { ok: true };
    }

    case 'delete': {
      const id = Number(request.id);
      db.entries = db.entries.filter(e => e.id !== id);
      db.votes = db.votes.filter(v => v.id !== id);
      save();
      return { ok: true };
    }

    case 'testers':
      return { ok: true, testers: db.testers.map(t => ({
        ...t, reports: db.entries.filter(e => e.code === t.code).length })) };

    case 'addTester': {
      const nickname = demoText(request.nickname, 30);
      if (!nickname) return { ok: false, error: 'empty' };
      const newCode = 'AGENT-' + Math.random().toString(36).slice(2, 8).toUpperCase();
      db.testers.push({ code: newCode, nickname, active: true, admin: false, notes: demoText(request.notes, 200) });
      save();
      return { ok: true, code: newCode };
    }

    case 'setTester': {
      const t = db.testers.find(x => x.code === request.target);
      if (!t || t.code === code) return { ok: false, error: 'not yourself' };
      t.active = !!request.active;
      save();
      return { ok: true };
    }
  }
  return { ok: false, error: 'bad request' };
}

// Which kinds of report can have a "how to fix it" suggestion.
const DEMO_TYPES = { bug: true, confusing: true, idea: false, love: false };
