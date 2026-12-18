// ═══════════════════════════════════════════════════════════════════
//  Bug Hunter HQ: SETTINGS
//  This is the file to edit. The rest (app.js, demo.js) rarely changes.
// ═══════════════════════════════════════════════════════════════════

// The Web app URL of the beta-testing Apps Script (see README.md).
// While it still says PASTE…, the board runs in demo mode: everything is
// saved only in that browser.
const ENDPOINT = 'https://script.google.com/macros/s/AKfycbw_qYWOEeLvOh9THsk9f7ZIowlk2SvRBKpojW53UXq4yekq4zJh6SAY8uA2g5Jqje1sLw/exec';

// Where the game lives. The board reads the version number from it to fill
// in the "Game version" box. If you change this, also change the
// connect-src line at the top of index.html.
const GAME_URL = 'https://afa34-cam.github.io/immune-quest/';


// ── Games and pages testers can report on ──────────────────────────
// To add a new game: add it here, and add a block of quests to QUESTS.
// Never change an id once testers have used it (old reports keep it).
const AREAS = [
  { id: 'platform', label: 'Main page' },
  { id: 'stealth',  label: 'Stealth mission' },
  { id: 'tutorial', label: 'Stealth tutorial (Spike)' },
  { id: 'other',    label: 'Everything / not sure' },
];


// ── Test quests, grouped by area ───────────────────────────────────
// id:   short and unique; testers' ticks are saved under it.
// text: the quest.
// tip:  optional extra line in grey.
const QUESTS = [
  { area: 'platform', items: [
    { id: 'p-tour',    text: 'Follow the tour when you first open Immune Quest.' },
    { id: 'p-patient', text: 'Explore the patient: tap or hover over the dots on the body.' },
    { id: 'p-menu',    text: 'Open the Menu and try every tab: About, Settings, Share, Feedback.' },
    { id: 'p-lang',    text: 'Only if you speak Dutch: switch the language to Nederlands and read through the text.',
                       tip:  'Any English left over, or words that don\'t fit?' },
    { id: 'p-sound',   text: 'Turn Sound effects and Tap sound off and on again.' },
    { id: 'p-unlock',  text: 'Win The Infection Game to unlock Stealth mission.',
                       tip:  'Stuck? The "Play Stealth Mission" button at the top skips this.' },
    { id: 'p-home',    text: 'On a tablet: add Immune Quest to your Home Screen and play from there.' },
    { id: 'p-reset',   text: 'Last: Menu → Settings → Reset your progress. Does everything go back to the start, tour included?' },
  ]},
  { area: 'tutorial', items: [
    { id: 't-play',    text: 'Play the tutorial with Spike all the way to "Tutorial Complete".' },
    { id: 't-wrong',   text: 'In the tutorial, try doing the wrong thing on purpose. What happens?' },
    { id: 't-leave',   text: 'Leave the tutorial half-way with Spike\'s ✕, then start it again.' },
  ]},
  { area: 'stealth', items: [
    { id: 's-noro',    text: 'Play a mission as Norovirus.' },
    { id: 's-flu',     text: 'Play a mission as Influenza virus.' },
    { id: 's-hep',     text: 'Play a mission as Hepatitis virus.' },
    { id: 's-design',  text: 'Design your own virus and play a mission with it.' },
    { id: 's-buttons', text: 'Use every button: Pick Cards, Trade 3▸1, End Turn, the ⓘ on a card and the Mission Log.' },
    { id: 's-biology', text: 'Read a few "The Biology" notes (ⓘ on a card). Was anything confusing?' },
    { id: 's-win',     text: 'Win a mission, then check the main page shows Stealth as completed with your score.' },
    { id: 's-lose',    text: 'Lose a mission (on purpose is fine!).' },
    { id: 's-restart', text: 'Mid-mission, try ↺ Restart and ← Back. Do they ask before throwing your game away?' },
    { id: 's-verdict', text: 'After a few missions, tell us what you think of Stealth: Was it fun? Did it keep you hooked? '
                           + 'Was a mission too short or too long? Too easy or too hard?',
                       tip:  'Use "I loved this" for what you liked and "I have an idea" for what you\'d change.' },
  ]},
  { area: 'other', items: [
    { id: 'o-device',  text: 'Try a second device or browser (laptop or tablet).' },
    { id: 'o-break',   text: 'Try to break it! Tap really fast, rotate the screen, make the window tiny…' },
    { id: 'o-verdict', text: 'Anything else about Immune Quest as a whole? Use "I loved this" or "I have an idea".' },
  ]},
];


// ── Kinds of report ("What is it?") ────────────────────────────────
// The ids must match TYPES in Code.gs.
// sub:  shown under the pills when chosen.  hint: shown next to "Tell us more".
const TYPES = [
  { id: 'bug',       label: '🐛 Something\'s broken',    sub: 'It crashed, froze, or did the wrong thing',
                     hint: 'What did you do? What happened? What did you expect?' },
  { id: 'confusing', label: '🤔 Something\'s confusing', sub: 'I didn\'t get what to do, or a word or rule',
                     hint: 'What were you trying to do, and what was confusing?' },
  { id: 'idea',      label: '💡 I have an idea',         sub: 'Something to add or change',
                     hint: 'What\'s your idea, and why would it be better?' },
  { id: 'love',      label: '⭐ I loved this',            sub: 'Tell us what to keep!',
                     hint: 'What did you like?' },
];

// The board shows reports in these groups, in this order.
const GROUPS = [
  { label: 'Broken',            types: ['bug'] },
  { label: 'Could be better',   types: ['confusing', 'idea'] },
  { label: 'Positive feedback', types: ['love'] },
];

// ── "How bad is it?" (only for broken things). 3 is the worst. ───
const SEVERITIES = [
  { id: '3', label: 'I\'m stuck', sub: 'It crashed or I can\'t carry on' },
  { id: '2', label: 'Annoying',   sub: 'It\'s broken but I can keep playing' },
  { id: '1', label: 'Tiny',       sub: 'Looks a bit off' },
];

// ── Statuses, in the order HQ sees them ────────────────────────────
// The keys must match STATUSES in Code.gs. "means" is shown under
// "What do the labels mean?" on the board.
const STATUS = {
  pending:   { label: 'Waiting to be checked', means: 'Only you can see it until we\'ve read it.' },
  new:       { label: 'New',                   means: 'On the board, not looked at yet.' },
  seen:      { label: 'Seen',                  means: 'We know about it.' },
  working:   { label: 'Working on it',         means: 'We\'re working on it.' },
  fixed:     { label: 'Fixed: please retest',  means: 'Fixed in a new version: try it again and tell us if it works.' },
  wontfix:   { label: 'Not changing this',     means: 'We\'re keeping it as it is. The reply says why.' },
  duplicate: { label: 'Duplicate',             means: 'Someone reported the same thing: give that one a 👍.' },
};
