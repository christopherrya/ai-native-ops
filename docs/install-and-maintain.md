# Install, update, clean up and uninstall

Steered by Christopher Silva · Written by Claude

This is the runbook for the agent that sets up this kit for someone: Claude Code, Codex, Cursor, or any agent that can run shell commands. Claude Cowork and ChatGPT can't run these commands, so their steps are in [`setup-by-tool.md`](setup-by-tool.md).

In this file, `<repo>` is where this repo was cloned, and "the owner" is the person you're setting it up for.

## Rules

- Run the commands yourself. The owner does four things only: answers your questions, sets up the passkey or Touch ID, runs anything with `sudo`, and says yes before anything gets deleted.
- Never overwrite or delete the owner's notes or decision queue data without a yes in this conversation. Before any `rm -rf`, show the exact path.
- Don't install into this repo. The knowledge base lives in its own folder, so `git pull` here never touches the owner's notes.
- Keep a record of what you installed and scheduled in `<knowledge base>/routines/_schedule.md` (step 5). Updates and uninstalls start from that file.

## Install

### 1. Check the machine

```
git --version
python3 --version     # 3.9 or later, for the session scripts
node --version        # 20 or later, only for the decision queue
```

If something is missing, tell the owner what to install and where to get it, then wait.

Ask the owner three things, one at a time:

1. Where should the knowledge base go? Suggest `~/knowledge-base`.
2. Which AI tools do you use? Claude Code, Codex, Cursor, Claude Cowork, ChatGPT or something else.
3. Do you want the decision queue? Should it run in the background at login?

### 2. The knowledge base

```
test -e ~/knowledge-base && echo "already there"
cp -R <repo>/knowledge-base ~/knowledge-base
```

If the folder already exists, stop and ask. Don't copy over it.

Then run `routines/setup.md` from inside the new folder. It asks about the owner's role, projects, people and meetings, and writes their first notes.

### 3. Skills

| Tool | What to do |
|---|---|
| Claude Code | `ls ~/.claude/skills/` first. If `knowledge-base`, `decision-queue` or `plain-writing` is already there, ask before replacing it. Then `mkdir -p ~/.claude/skills && cp -R <repo>/skills/* ~/.claude/skills/` |
| Codex | If its version loads skills, copy `skills/` where it looks for them. If not, skip this step: `AGENTS.md` covers the same rules. |
| Cursor and others | Skip this step. They read `AGENTS.md`. |
| Claude Cowork | The owner uploads each folder in `skills/` as a zip under Settings, Skills. |

### 4. The decision queue (optional)

```
cd <repo>/decision-queue
./install.sh --service     # or ./install.sh, then `dq serve` in its own terminal
```

Then:

1. The owner opens http://localhost:4747 and presses "Set up a passkey".
2. Paste the block from [`decision-queue/AGENT_BLOCK.md`](../decision-queue/AGENT_BLOCK.md) into the agent's instructions file: `CLAUDE.md` for Claude Code, `AGENTS.md` for Codex and Cursor. Paste it into the knowledge base's file, plus any project folders where the owner wants agents to ask.
3. Optional: `dq trust` prints a `sudo` command that pins the key. The owner runs it in their own terminal.
4. Optional, Mac only: `app/install.sh` builds the menu bar app with Touch ID. Details are in [`decision-queue/docs/walkthrough.md`](../decision-queue/docs/walkthrough.md).

### 5. Routines

Schedule the routines the owner picked during setup. The prompts and the scheduler for each tool are in [`knowledge-base/docs/routines.md`](../knowledge-base/docs/routines.md). Start with `daily-brief`, `librarian`, `curator` and the monthly `cleanup`, and add `session-sweeper` if the owner uses Claude Code or Codex.

Record everything you installed in `<knowledge base>/routines/_schedule.md`, one line each:

```
- daily-brief | Claude Code /schedule | weekdays 7:00 | turn off: /schedule, then delete "daily-brief"
- session-sweeper | crontab | every 2 hours | turn off: crontab -e, delete the line with session-sweeper
- decision-queue server | launchd com.decisionqueue.server | at login | turn off: decision-queue/uninstall.sh
- skills | ~/.claude/skills/knowledge-base, decision-queue, plain-writing | | remove: rm -rf those three folders
- agent block | ~/knowledge-base/CLAUDE.md | | remove: delete the decision queue block
```

### 6. Check it works

```
cd ~/knowledge-base
python3 -m unittest discover -s scripts/tests     # session scripts
dq where                                           # data folder and pinned folder
id=$(dq ask --worker setup --title "Install check" --question "Does the queue work?" \
       --option "Yes" --option "No" --recommend 1 --key install-check)
dq wait $id --timeout 600
```

The owner answers on the page. `dq wait` should print a line that starts with `VERIFIED`. If it prints `UNVERIFIED`, the passkey wasn't set up. Go back to step 4.

## Update

```
cd <repo> && git pull
```

- **Decision queue:** `cd decision-queue && ./install.sh`, with `--service` if it was installed that way. That restarts the server with the new code. Data and the passkey stay as they are, as long as the port doesn't change.
- **Skills:** copy them again as in step 3.
- **Knowledge base:** never copy the folder over the owner's. Run `diff -rq <repo>/knowledge-base ~/knowledge-base` and look only at `AGENTS.md`, `docs/`, `routines/`, `scripts/` and `tasks.base`. Show the owner the changes, and copy over the files they approve. Leave notes alone: `tasks/`, `meetings/`, `people/`, `projects/`, `series/`, `decisions/`, `deliverables/`, `memory/`, `sessions/`, `architecture/` and `Today.md`.

## Keep it clean

### What cleans itself

Once the routines are scheduled, the knowledge base keeps itself tidy:

| Routine | What it keeps clean |
|---|---|
| `curator` | Merges duplicate memories, removes outdated ones, keeps the memory index under 4KB, and turns failed runs into Improve tasks |
| `librarian` | Keeps people, projects and series notes current and fixes links after a note moves. It never deletes a note. |
| `session-sweeper` | Turns finished agent sessions into short session notes, so raw transcripts never have to be read again |
| `learner` | Moves lessons from session notes into memory, and carries out Improve tasks the owner approved |

If one of these stops running, `curator` notices that it has no line in `routines/_runs.md` and proposes an Improve task.

### Monthly cleanup

The `cleanup` routine ([`knowledge-base/routines/cleanup.md`](../knowledge-base/routines/cleanup.md)) handles what the others leave behind: old finished tasks, raw session files, archived transcripts, a long run log, stale decision queue items and leftover example notes. Schedule it monthly. It never deletes anything on its own. It writes a "Cleanup: <month>" task listing what it would archive or delete, and does it on its next run once the owner approves that task.

When the owner asks you for a cleanup directly, follow the same note, but show the list in the conversation and get a yes instead of writing the task.

Two things the routine doesn't do, which you can do when asked:

- `dq blocked` lists Claude Code background jobs that are blocked with nothing in the queue. Tell the owner about each one.
- If `~/Library/Logs/decision-queue.log` (macOS) is over 50MB, empty it with `: > ~/Library/Logs/decision-queue.log`. On Linux, journald rotates the logs itself.

Don't delete files in `~/.decision-queue/items/`. They're the record of what the owner signed, `dq stats` reads them, and they're small.

## Uninstall

Work from `routines/_schedule.md`, in this order:

1. **Routines:** turn off every scheduled routine, the way its line says. Check that none are still listed in `/schedule`, `crontab -l`, launchd or the app's scheduled tasks.
2. **Decision queue:** `cd <repo>/decision-queue && ./uninstall.sh`. It stops the server, removes the `dq` link and the Mac app, and keeps the data folder. Use `--purge` only if the owner says to delete their answers too. If the key was pinned, the script prints a `sudo` command for the owner to run.
3. **Agent block:** remove the decision queue block from every instructions file listed in `_schedule.md`.
4. **Skills:** remove only the three folders this kit added: `rm -rf ~/.claude/skills/knowledge-base ~/.claude/skills/decision-queue ~/.claude/skills/plain-writing`. Cowork users delete them under Settings, Skills.
5. **Knowledge base:** these are the owner's notes. Ask whether to keep the folder, move it somewhere else, or delete it. The default is to keep it.
6. **This repo:** delete `<repo>` once the owner says they're done with it.

Finish with a list of what you removed and what you kept.
