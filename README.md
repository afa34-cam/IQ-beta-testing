# Bug Hunter HQ: the beta testers' board

A one-page site for beta testers. It explains how testing works, lists the test quests to tick off, and lets testers report bugs, confusing bits, ideas and things they loved, and give each other's reports a 👍.

You run everything from the same page with your **HQ code**: approve reports, set their status, reply, and add or lock out testers. Behind it, a Google Sheet stores the data. You set it up once and never need to open it.

It's separate from the players' feedback, with its own GitHub repository (`IQ-beta-testing`) and its own Sheet.

```
IQ-beta-testing/
├── settings.js           ← the file you edit: Sheet link, games, quests, labels
├── index.html            the page's text and layout
├── style.css             colours and layout
├── app.js                how the page works
├── demo.js               pretend storage, used until the Sheet is connected
└── apps-script/          not part of the page: pasted into the Sheet
    ├── Code.gs
    └── appsscript.json
```

Until the Sheet is connected, the board runs in **demo mode**: everything is saved only in that browser. Tester codes `DEMO-1` and `DEMO-2` and the HQ code `DEMO-HQ` work, so you can try both sides.

## 1. Set up the storage (about 10 minutes, once)

1. Create a **new** Google Sheet, e.g. "Immune Quest Beta Board". Don't reuse the players' feedback Sheet.
2. **Extensions → Apps Script.** Replace the placeholder code with `apps-script/Code.gs`.
3. Gear icon (**Project Settings**) → tick **Show "appsscript.json" manifest file in editor**. Back in the editor, replace that file's contents with `apps-script/appsscript.json`. This limits the script to this one Sheet.
4. Save. In the function menu at the top choose **setup** and click **Run**. Authorise it (Advanced → Go to …, as with the feedback script).
5. Open the Sheet's **Testers** tab and copy your code (`HQ-…`). That's your HQ code: keep it secret.
6. **Deploy → New deployment →** type **Web app**. Execute as **Me**, Who has access **Anyone**. Deploy and copy the Web app URL (`https://script.google.com/macros/s/…/exec`).
7. In `settings.js`, paste the URL into `const ENDPOINT = '…'`.

If Code.gs ever changes: **Deploy → Manage deployments → ✏️ → New version**, so the URL stays the same.

## 2. Put the board online

1. The files live in the GitHub repository `IQ-beta-testing`.
2. On GitHub: **Settings → Pages →** Deploy from branch `main`, folder `/ (root)`.
3. After a minute the board is at `https://afa34-cam.github.io/IQ-beta-testing/`.

Every push to `main` updates the live board within a minute or two.

The page asks search engines not to list it. Anyone with the link can see the explanation and the quests, but the board itself needs a code.

## 3. Day to day: all on the board, with your HQ code

**HQ tab**
- **Waiting for you:** new reports, hidden from other testers until you act. Tidy the title or details if needed (e.g. remove anything personal), add a reply, then press **✓ Approve**. Or pick another status and save, or delete the report.
- **Testers:** type a nickname (an immune cell works well: T-cell, Neutrophil…) and optional private notes (e.g. who it is), then **+ Add tester**. The page shows their new code (like `AGENT-7KQ3XM`) to send them. Untick **Active** to lock someone out.

**The board:** press **Edit** on any report to change its status, add the version it was fixed in, or reply:

| Status | What testers see |
|---|---|
| Waiting to be checked | Only the author and you |
| New / Seen | Approved and read |
| Working on it | In progress |
| Fixed: please retest | Fill in **Fixed in version** (e.g. `1.10`) |
| Not changing this | Say why in the reply |
| Duplicate | Reply "Same as #12"; voting closes |

Your own reports skip the waiting step.

## 4. Adding a new game later

In `settings.js`:
- add the game to `AREAS`, e.g. `{ id:'bacteria', label:'Bacteria game' }`
- add a block of quests to `QUESTS` with `area:'bacteria'`

Push, and the board has a new quest section and a new choice under "Where?". Old reports stay as they are.

## What to put in your volunteer pack

The page explains itself, so the pack only needs:
- the board's link
- the tester's own code
- one line: "Open the link, type your code, and read *How it works* at the top."

## Privacy and safety

- The Sheet stores the tester code, nickname, report, a device guess (e.g. "iPad, Safari") and the game version. No names, emails or IP addresses.
- New reports stay hidden until you've checked them, and the page asks testers not to write anything personal.
- Tester codes and your private notes are only ever shown to the HQ code.
- Quest ticks are saved only in the tester's own browser.
- Codes are long and random (6 letters for testers, 10 for HQ), so they can't be guessed. Anyone with a code can see the board, so lock out a tester whose code has leaked and give them a new one.
- The page can only run its own files and only talks to the Sheet script and the game. Text testers type is always shown as plain text, never run as code.
- The Sheet stores typed text as plain text, so nothing a tester types can become a formula.
- Your HQ code stays logged in on the device you use it on: press **Log out** on shared computers.
