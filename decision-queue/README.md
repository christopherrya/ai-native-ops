# Decision Queue

Steered by Christopher Silva · Written by Claude

Decision Queue is one local page where you answer the questions your coding agents need you for. An agent runs `dq ask` to add a question and `dq wait` to block until you answer, while you clear the queue in batches and sign each batch with a passkey. The agent acts only when `dq` prints `VERIFIED`, which it does only for an answer your passkey signed.

It runs on your computer: a Node server on `127.0.0.1`, a `dq` command, and plain JSON files. It works with any agent that can run a shell command (Claude Code, Codex, Cursor and others) on macOS, Linux and Windows with Node 20 or later. Nothing leaves your machine.

![The decision queue page with four open questions and the day's progress](../docs/images/dq-queue.png)

New here? Read [`docs/walkthrough.md`](docs/walkthrough.md) for a first run from install to your first signed answer.

## Quick start

macOS or Linux, from the root of your clone of this repo:

```
cd decision-queue
./install.sh
dq serve
open http://localhost:4747        # on Linux: xdg-open http://localhost:4747
```

`./install.sh` installs packages, builds the page and links `dq` into `~/.local/bin`. Add `--service` to keep the server running at login (launchd on macOS, a systemd user service on Linux).

`./uninstall.sh` reverses it: it stops the server, removes the `dq` link and the Mac app, and keeps your data folder. Add `--purge` to delete the data folder too. If you pinned your key, it prints the `sudo` command that removes it.

Windows (PowerShell), from the root of your clone:

```
cd decision-queue
npm install
npm run build
npm link
dq serve
```

Then open http://localhost:4747 and press "Set up a passkey". Any passkey with user verification works: Touch ID, Windows Hello, a phone, or a security key with a PIN.

## How agents use it

1. Ask: `id=$(dq ask ...)` adds the item and prints its id.
2. Wait: `dq wait $id` blocks until you answer, then prints the answer. `--timeout SECONDS` stops it early.
3. Check: `dq get $id` prints the answer state without waiting.

The contract: act only when the first line starts with `VERIFIED`. Every other state means you haven't approved it.

| State | Exit code | Means |
|---|---|---|
| `VERIFIED` | 0 | You answered and the signature checks out |
| `OPEN` | 2 | Not answered yet |
| `UNVERIFIED` | 3 | There is an answer, but the signature doesn't match it |
| `EXPIRED`, `USED`, `WITHDRAWN`, `NOT-APPROVABLE`, `MISSING` | 4 | Don't act |

If the answer has edited text, the agent uses that text exactly.

Every item holds:

| What | Flag |
|---|---|
| The decision, as a plain question | `--title`, `--question` |
| The options | `--option` (two to four) |
| The agent's recommendation | `--recommend N` |
| The evidence | `--evidence "two lines"`, `--file`, `--url`, `--image` |
| What it costs | `--cost` (required for outward items, put it in the evidence otherwise) |
| What it unblocks | say it in `--evidence`, for example "Unblocks: the release" |
| Who is asking | `--worker <name> --job <id>`, or set `DQ_WORKER` and `DQ_JOB` |
| Area, risk, urgency | `--area`, `--risk read-only\|reversible\|outward`, `--urgency now\|today\|week\|whenever` |
| A stable name | `--key`, reused when the agent asks the same thing again |
| Which progress bar it blocks (optional) | `--goal <goal id>` or `--objective N`; without one it is matched by area |

Outward items also need `--kind`, `--text` (the exact text), `--target` and `--undo`. After acting on an approved outward item, the agent runs `dq done $id`. An approval works once. If anything changed, the agent asks again. `dq withdraw $id --reason "..."` takes back a question that no longer matters.

Example:

```
id=$(dq ask --worker docs-agent --area Docs --title "Merge the onboarding PR?" \
  --question "The onboarding PR fixes the empty first screen. Tests pass. Merge it?" \
  --option "Merge it" --option "Wait, I want to read it first" --recommend 1 \
  --risk reversible --urgency today \
  --evidence "Tests and the preview build pass. Unblocks: the onboarding guide." \
  --key onboarding-pr-merge)
dq wait "$id"
```

The block to paste into an agent's instructions is in [`AGENT_BLOCK.md`](AGENT_BLOCK.md).

`dq` reads and writes the data folder directly. It doesn't call the server, so an agent needs file access to the data folder, not network access. A sandboxed agent needs write access to `~/.decision-queue` (or your `DQ_HOME`).

For an agent that coordinates other agents: `dq list` shows open items in rank order (overdue, then urgency, then risk with outward first, then age). `dq rank <id> --urgency now` moves one. `dq merge <keep> <dup>` folds duplicates (outward items can't be merged). `dq stats` counts answers and corrections per week. There is no command that answers.

## What the queue can approve

The defaults live in `lib/policy.js`. To change them, put a `policy.json` in the pinned folder, for example `{"outward": {"crm-write": "attach"}}`.

| Kind | Rule |
|---|---|
| `read-only`, `reversible` risk | Answered in the queue |
| `ticket`, `crm-write`, `import`, `tool`, `other` | Sealed: the item shows the exact text, target, cost and undo. The approval works once, for 24 hours. |
| `chat-draft`, `email-draft` | The agent saves a draft and asks with `--link` to where you send it. You send it yourself, then mark it sent or dropped. |
| `chat-send`, `email-send` | Refused. Agents never send as you. |
| `spend`, `launch`, and any kind the policy doesn't name | Listed so you see them, but approved in the agent's own session, not here. |

On a Mac with the optional app, you can also set a kind to `touchid`. Then only an answer signed with Touch ID inside the app counts for it, and a browser passkey answer doesn't.

## How an answer is trusted

Your agents run as your user, so a secret on disk would be readable by all of them. There is no secret. Your passkey signs a hash of each batch, and each answer covers the item exactly as the agent wrote it, plus your choice, notes and any edited text. `dq get` checks the signature against your public key and prints `VERIFIED` only when it holds.

| An agent tries to | Result |
|---|---|
| Write an answer into the item file | `UNVERIFIED` |
| Change the choice, notes or text after signing | `UNVERIFIED` |
| Change the item after it was answered | `UNVERIFIED` |
| Copy a real answer onto another item | `UNVERIFIED` |
| Post to the server without the passkey | Refused, nothing saved |
| Swap the public key | Blocked once the key is pinned |

Assume someone has a shell as your user, but no admin password and no finger on the sensor. They can't make a `VERIFIED` answer, change a signed answer or move it to another item. Once you pin your key, they can't get their own key trusted or change the policy either.

They can edit this code so the screen shows one answer while the passkey signs another, delete items, stop the server, or read the queue. A passkey prompt you didn't expect is the tell: cancel it.

### Pinning (optional)

Pinning copies your public key into a folder only root or an administrator can write. Until you pin, an agent could replace the enrolled key file with its own, and `dq` shows `key=UNPINNED`. The page and `dq trust` print the exact command to run in your own terminal.

| OS | Default pinned folder | Command needs |
|---|---|---|
| macOS | `/Library/Application Support/decision-queue` | `sudo` |
| Linux | `/etc/decision-queue` | `sudo` |
| Windows | `%ProgramData%\decision-queue` | PowerShell as Administrator |

Set `DQ_PINNED_DIR` to use another folder. Pinning helps only when the server and `dq` run with the same pinned folder and your user can't write to it.

## Keys

`j` `k` move, `1` to `4` pick, `enter` opens the review once anything is picked (also from the notes box), `shift+enter` the same, `s` skip, `v` open or close the evidence, `n` notes, `e` edit the text, `esc` leave a text box. In the review, `enter` signs.

| Key | Does |
|---|---|
| `a` | Takes the recommendation and moves to the next unpicked card. On the last one it opens the review. |
| `shift+a` | Takes the recommendation on every card you haven't picked and opens the review. One signature covers them all. |
| `u` | Picks what you chose the last times this same question was asked (same `--key`, at least twice in a row). The card says so when it applies. |
| `z` | Snooze: `1` for an hour, `2` until 9 AM tomorrow, `3` until progress changes. |
| `f` | Focus mode: one large card at a time. |
| `g` | Rank order, then by worker, then by area. Remembered. |
| `cmd+k` or `ctrl+k` | Command palette: jump to any decision, group, focus, show snoozed, test the key. |
| `ctrl+option+d` | Mac app only, from anywhere: brings the queue forward, or hides it. |

"Sample view" in the header swaps in a made-up queue for showing the page to people. Nothing in it is saved.

## Progress bars (optional)

The page can show how far along the work is: a day bar, one bar per goal, and one per objective. Under each bar it lists the open decisions holding it up, and decisions that block the most bars come first in the queue.

Something you run (a script, an agent or you by hand) saves the numbers with `dq progress set <file>`, which checks the file before it replaces the old one. The page reads it every 4 seconds and calls it stale after 12 hours. `dq progress` prints the same bars in the terminal.

```
{
  "day": { "pct": 60, "headline": "The pricing page is live. The release note waits on you." },
  "goals": [
    { "id": "pricing", "title": "Pricing page live", "pct": 100, "areas": ["Website"] },
    { "id": "release", "title": "Release 2.4 announced", "pct": 40, "note": "Note drafted", "areas": ["Docs"] }
  ],
  "objectives": [
    { "n": 1, "name": "Launch the self-serve plan", "pct": 42, "areas": ["Website", "Engineering"] },
    { "n": 2, "name": "Cut support tickets by a third", "pct": 18, "areas": ["Docs"] }
  ]
}
```

How an open item lands under a bar:

| The item has | It shows under |
|---|---|
| `--goal release` | that goal only |
| `--objective 2` | objective 2 only |
| no tag | every goal and objective whose `areas` list names the item's `--area` |

Areas are free text. There is no built-in mapping: the `areas` lists in `progress.json` are the only place areas meet bars. The tag is shown on the page only and isn't part of the signed hash.

## Files

```
~/.decision-queue/              the data folder (DQ_HOME)
  items/<id>.json               one item each, with its answer and signature
  trust/passkey.json            your enrolled passkey's public key (unpinned copy)
  trust/app-key.json            the Mac app's key, before you pin it
  receipts/<id>.json            when an agent first read a VERIFIED answer
  corrections.jsonl             a line each time you pick against the recommendation or edit the text
  progress.json                 the progress bars
<pinned folder>/                DQ_PINNED_DIR, optional
  passkey.json, app-key.json    pinned public keys
  policy.json                   policy changes
```

`dq where` prints both folders.

| Setting | Default | What it does |
|---|---|---|
| `DQ_HOME` | `~/.decision-queue` | Data folder, used by the server, `dq`, the app and the tests |
| `DQ_PORT` | `4747` | Server port |
| `DQ_PINNED_DIR` | per OS, see above | Pinned keys and `policy.json` |
| `DQ_WORKER`, `DQ_JOB` | none | Default `--worker` and `--job` for `dq ask` |
| `DQ_NO_AGENTS` | unset | Turns off the blocked-agent check below |

Your passkey is tied to the page's address, port included. If you change `DQ_PORT` after setup, enroll a new passkey on the new port.

`dq blocked` and the page's "blocked with nothing in the queue" line read `claude agents --json`, so they only find Claude Code background jobs. Without the `claude` command they find nothing.

## Developing

```
npm test              # server, signing and app checks, then the page tests
npm run build         # rebuild public/ after changing web/
npm run dev           # the page with hot reload
```

The server, `dq` and the checks use Node built-ins only. The page is React with shadcn/ui and Tailwind, built into `public/`. Signing happens only on `public/sign.html`, a plain page with no npm code. Colors are tokens in `web/src/index.css` under shadcn's names, with one accent (`--primary`) and dark values that follow the system setting.

## Mac app (optional, macOS only)

`app/` wraps the page in an Electron app: a Dock badge with the open count, a menu-bar count, notifications for urgent items, and signing with Touch ID inside the app. It sits beside the server and doesn't replace it.

```
./install.sh --service    # the app expects the launchd server
npm run app:install       # needs Xcode command line tools for swiftc
```

That builds the page and a Swift helper (`app/native/dq-signer.swift`), packages `Decision Queue.app` with an ad hoc signature and copies it to `~/Applications`. The helper makes a key in the Mac's Secure Enclave that needs a fresh Touch ID for every signature. In the app, press "Set up Touch ID in the app", then Test key, then run the pin command it shows. Until that key is pinned, the app sends signing to your browser and the passkey instead. `docs/spikes/touchid-electron.md` explains why the app can't use the browser passkey directly.

## License

MIT.
