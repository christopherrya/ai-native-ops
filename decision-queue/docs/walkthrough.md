# Walkthrough: from install to your first signed answer

Steered by Christopher Silva · Written by Claude

This takes about ten minutes. You install the queue, start the server, set up a passkey, and then play both sides: an agent asks a question with `dq ask`, you answer it in the page, and the agent's `dq wait` prints `VERIFIED`. After that come an outward (sealed) item, a draft, and the block you paste into your agent's instructions.

The terminal output below is real, from a test run. Your ids, times and fingerprints will differ.

## 1. Install

You need Node.js 20 or later (`node -v`) and a clone of this repo. On macOS or Linux, from the root of the clone:

```
cd decision-queue
./install.sh
```

The script installs packages, builds the page into `public/` and links `dq` into `~/.local/bin`. It ends with:

```
Linked /Users/you/.local/bin/dq
Start the server in its own terminal:
  dq serve
Or run ./install.sh --service to keep it running in the background.

Then open http://localhost:4747 and press "Set up a passkey".
Data folder: /Users/you/.decision-queue
```

If it says `~/.local/bin` is not on your PATH, add the line it prints to your shell profile and open a new terminal.

On Windows, in PowerShell from the `decision-queue` folder: `npm install`, `npm run build`, `npm link`. That puts `dq` on your PATH.

## 2. Start the server

```
dq serve
```

```
Decision queue: http://localhost:4747  (files in /Users/you/.decision-queue)
```

Leave that terminal open. To run it in the background at login instead, run `./install.sh --service` (launchd on macOS, a systemd user service on Linux).

To use another port or data folder, set `DQ_PORT` or `DQ_HOME` before you start it. Keep the port fixed: your passkey is tied to the page's address.

## 3. Open the page and set up a passkey

Open http://localhost:4747. The queue is empty, and a card at the top says "Set up a passkey first. Answers are signed with a passkey so agents can tell they came from you."

1. Press "Set up a passkey". A plain signing page opens with the heading "Set up a passkey". Press the button and your browser asks for Touch ID, Windows Hello, your phone or a security key. The page then says "Passkey saved. Press Test key next, then pin it."
2. Back in the queue, press "Test key" in the header. Confirm with your passkey again. The page says "Test passed. This is your key (e691-30b0-9797-f196)."

The terminal sees the same key:

```
$ dq trust
key e691-30b0-9797-f196  UNPINNED  /Users/you/.decision-queue/trust/passkey.json
Pinning is optional. To pin it, you run this in your own terminal:
sudo mkdir -p "/Library/Application Support/decision-queue" && printf '%s\n' '{"v":1,"credential_id":"lgoRpv...","public_key_spki":"MFkwEw...","origin":"http://localhost:4747","rp_id":"localhost","enrolled_at":"..."}' | sudo tee "/Library/Application Support/decision-queue/passkey.json" >/dev/null && sudo chown root:wheel ... && sudo chmod 644 ...
```

### Optional: pin the key

Pinning copies your public key into a folder your user account can't write, so an agent can't swap in a key of its own. Run the command the page or `dq trust` shows, in your own terminal. Don't let an agent run it. On Linux the folder is `/etc/decision-queue`; on Windows the command is a PowerShell line for an Administrator window.

After pinning, `dq trust` says `pinned`, and every `VERIFIED` line ends with `key=pinned`. Everything else in this walkthrough works the same either way.

## 4. A full example: ask, answer, VERIFIED

Play the agent first. In a second terminal:

```
id=$(dq ask --worker docs-agent --area Docs \
  --title "Merge the onboarding PR?" \
  --question "The onboarding PR fixes the empty first screen. Tests pass. Merge it?" \
  --option "Merge it" --option "Wait, I want to read it first" --recommend 1 \
  --risk reversible --urgency today \
  --evidence "Tests and the preview build pass. Unblocks: the onboarding guide." \
  --key onboarding-pr-merge)
echo $id
```

```
q-20261209-084319
```

The agent can check the queue and the item without waiting:

```
$ dq list
q-20261209-084319  open       today     reversible            Docs                  docs-agent            Merge the onboarding PR?
$ dq get $id
OPEN
```

`dq get` exits with code 2 while the item is open. Now the agent waits:

```
dq wait $id
```

It blocks here. Switch to the page. Within four seconds a card appears under "Waiting on you". The header shows "1 open". The card has the worker name (docs-agent) and "Docs · Today" at the top, the title and question beside a thin rule, the two options as numbered buttons with "Recommended" on the first, a notes box, and at the bottom the recommendation and an "Evidence" link.

Answer it:

1. Press `1` (or click "Merge it").
2. Press `n`, type "Squash it, please.", then press `enter`. The review opens and lists your pick.
3. Press `enter` again. The signing page opens, shows "Sign 1 answer" with the title, "1. Merge it" and your note, and your browser asks for your passkey.
4. Confirm. The page says "Signed and saved 1 answer." and takes you back to the queue. The card moves to the "Answered" list.

In the agent's terminal, `dq wait` returns:

```
VERIFIED choice=1 label="Merge it" key=UNPINNED
notes: Squash it, please.
```

It exits with code 0. The agent merges the PR. `dq get $id --json` gives the same answer as JSON:

```
{
  "id": "q-20261209-084319",
  "pinned": false,
  "signed_with": "passkey",
  "choice": 1,
  "choice_label": "Merge it",
  "notes": "Squash it, please.",
  "text_edited": false,
  "answered_at": "2026-12-09T09:12:55.350Z",
  "state": "VERIFIED",
  "title": "Merge the onboarding PR?"
}
```

To see why the signature matters, change the answer by hand in `~/.decision-queue/items/<id>.json` (set `"choice": 2`) and check again:

```
$ dq get $id
UNVERIFIED reason="answer was changed after signing"
```

Put the file back and it reads `VERIFIED` again. An agent that writes its own answer gets the same result.

## 5. An outward item: sealed

Outward work (publishing, posting, writing to a shared system) must show exactly what will happen. Without the details, `dq ask` refuses:

```
$ dq ask --worker web-agent --area Website --title "Publish the pricing page?" \
    --question "The new pricing page is reviewed. Publish it?" \
    --option "Publish now" --option "Hold" --recommend 1 --risk outward --kind tool --urgency now
dq: outward items must show exactly what will happen. Missing: --text, --target, --cost, --undo
```

With them:

```
id=$(dq ask --worker web-agent --area Website \
  --title "Publish the pricing page?" \
  --question "The new pricing page is reviewed and the prices match billing. Publish it now?" \
  --option "Publish now" --option "Hold" --recommend 1 \
  --risk outward --kind tool --urgency now \
  --text "Replace /pricing with the draft named pricing-v3." \
  --target "Website CMS, page /pricing" \
  --cost "None. Replaces the live page." \
  --undo "Restore the previous version from the CMS history, about 2 minutes." \
  --key pricing-publish)
dq wait $id
```

In the page the card is marked "Outward: Tool change" and shows the exact text, the target, the cost and the undo. Pick "Publish now" and sign it the same way. The agent gets:

```
VERIFIED choice=1 label="Publish now" key=UNPINNED
text (as you wrote it):
Replace /pricing with the draft named pricing-v3.
```

The agent does exactly that, once, and marks the approval used:

```
$ dq done $id
USED q-20261209-4828cc
$ dq get $id
USED reason="approval was already used at 2026-12-09T09:13:07.720Z"
```

An outward approval also expires after 24 hours. To do it again, the agent asks again.

Spending and launches are listed but not approved here:

```
$ dq ask --worker build-agent --area Engineering --title "Spend \$120 on extra test runners?" ... --kind spend ...
Listed for the human, but spend is approved in your own session, not through the queue.
```

The card for it has no options. It tells you to approve it in that agent's own session.

## 6. A draft: you send it

Agents never send chat messages or email as you:

```
$ dq ask --worker release-agent --title "Post the release note" ... --risk outward --kind chat-send ...
dq: Agents never send chat messages or email as the owner. Save a draft, then ask with --kind chat-draft and a --link to where the owner sends it.
```

So the agent asks with a draft. It doesn't need options: drafts get "I sent it" and "Dropped".

```
id=$(dq ask --worker release-agent --area Docs \
  --title "Post the release note in #releases" \
  --question "Here is the release note. You send it, so change anything that doesn't sound like you." \
  --risk outward --kind chat-draft --urgency today \
  --text "Version 2.4 is out. Exports are twice as fast. Notes are in the changelog." \
  --target "#releases" --link "https://chat.example.com/channels/releases" \
  --cost "None" --undo "Delete the message")
dq wait $id
```

In the page, the card shows the text in an editable box and a link, "Open #releases to send it". Press `e` to edit the text, open the link, send the message yourself, then pick "I sent it" and sign. The agent gets your final text:

```
VERIFIED choice=1 label="I sent it" key=UNPINNED
text (edited by the human, use this exact text):
Version 2.4 is out: exports are twice as fast. Changelog has the rest.
```

Because you edited the text, a line also went into `~/.decision-queue/corrections.jsonl`. Those lines are there for you (or an agent) to spot the same correction coming up again.

## 7. Optional: progress bars

If you track goals, save them with `dq progress set` and the page shows a bar for each, with the open decisions holding it up. See the format in the README.

```
$ dq progress set progress.json
saved /Users/you/.decision-queue/progress.json  day 60%  2 goals  2 objectives
$ dq progress
Day ████████████░░░░░░░░ 60%  The pricing page is live. The release note waits on you.

Pricing page live                                        ████████████████████ 100%
Release 2.4 announced                                    ████████░░░░░░░░░░░░ 40%

Objective 1 · Launch the self-serve plan                 ████████░░░░░░░░░░░░ 42%  (1 open)
Objective 2 · Cut support tickets by a third             ████░░░░░░░░░░░░░░░░ 18%
```

## 8. Tell your agents about it

Copy the block in [`AGENT_BLOCK.md`](../AGENT_BLOCK.md) into your agent's instructions:

- Claude Code: `CLAUDE.md` in your project, or `~/.claude/CLAUDE.md` for every project.
- Codex, Cursor and most other agents: `AGENTS.md` in your project.
- Your own agent: its system prompt.

Then give an agent a task that needs a choice from you, for example "Draft the release note and ask me before posting it." It runs `dq ask`, and the question shows up in the page.

`dq` reads and writes `~/.decision-queue` directly and never calls the server. If your agent runs in a sandbox, give it write access to that folder. The server only has to be running for you to answer.

## If something goes wrong

| You see | Do this |
|---|---|
| "Can't reach the queue server" in the page | Start it again with `dq serve`, or check the service logs. |
| `dq: command not found` | Add `~/.local/bin` to your PATH, or run `node bin/dq` from this folder. |
| The browser says it has no passkey support | Open the page in a current Chrome, Edge, Safari or Firefox. Use `http://localhost`, not `127.0.0.1`. |
| The signing page says "Not signed: Signature check failed: signed on a different page" | You changed the port after setting up the passkey. Go back to the old port, or set up a new key. |
| `NOT-APPROVABLE` | That kind is approved in the agent's own session, not in the queue. |
