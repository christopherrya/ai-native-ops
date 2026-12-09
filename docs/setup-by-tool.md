# Setup by tool

Pick the tool you use. Each section takes about five minutes. If your agent can run shell commands, it can do all of this for you from [`install-and-maintain.md`](install-and-maintain.md), which also covers updates, cleanup and uninstalling. Start by copying the scaffold somewhere of your own:

```
git clone https://github.com/christopherrya/ai-native-ops.git
cp -R ai-native-ops/knowledge-base ~/knowledge-base
```

| | Knowledge base | Decision queue | Scheduled routines | Session notes |
|---|---|---|---|---|
| Claude Code | yes | app (`dq`) | yes | yes |
| Codex | yes | app (`dq`) | yes | yes |
| Cursor and other coding agents | yes | app (`dq`) | with cron | yes, if they can run Python |
| Claude Cowork | yes | markdown queue | yes | no |
| ChatGPT | you move the files | in chat | no | no |

## Claude Code

1. `cd ~/knowledge-base && claude`
2. Say: "Run routines/setup.md." Claude Code reads `CLAUDE.md`, which imports `AGENTS.md`.
3. Install the skills: `cp -R ~/ai-native-ops/skills/* ~/.claude/skills/`. Then "plan my day" or a pasted transcript works from any folder.
4. Install the decision queue: `decision-queue/docs/walkthrough.md`.
5. Schedule routines with `/schedule`, or a cron job: `cd ~/knowledge-base && claude -p "Read AGENTS.md, then routines/daily-brief.md, and follow it."`. See `knowledge-base/docs/routines.md`.

## Codex

1. `cd ~/knowledge-base && codex`. Codex reads `AGENTS.md` on its own.
2. Say: "Run routines/setup.md."
3. Install the decision queue: `decision-queue/docs/walkthrough.md`. `dq` reads and writes `~/.decision-queue` directly, so Codex's sandbox needs write access to that folder. Add it as a writable folder, or approve `dq` commands when Codex asks.
4. Schedule routines with cron: `cd ~/knowledge-base && codex exec "Read AGENTS.md, then routines/daily-brief.md, and follow it."`.
5. If your Codex version loads skills, copy `skills/` where it looks for them. `AGENTS.md` covers the same rules either way.

## Cursor and other coding agents

1. Open `~/knowledge-base` as the workspace. Cursor and most agents read `AGENTS.md`.
2. Ask the agent: "Read AGENTS.md, then run routines/setup.md."
3. The decision queue works the same as with Claude Code: the agent runs `dq ask` and `dq wait` in its terminal.
4. For scheduled routines, use cron with your agent's command-line mode, if it has one.

## Claude Cowork

1. In Cowork, choose `~/knowledge-base` as the folder Claude can work in.
2. Say: "Read AGENTS.md, then run routines/setup.md."
3. Add the skills: zip each folder in `skills/` and upload it in Claude's settings under Skills.
4. Use the markdown decision queue (`knowledge-base/docs/decision-queue.md`, mode 2). You answer by editing the file in `decisions/open/` and moving it to `decisions/answered/`.
5. Schedule the daily brief and meeting notes as Cowork scheduled tasks, with the prompt from `knowledge-base/docs/routines.md`.

## ChatGPT

Follow `chatgpt/project-instructions.md`. ChatGPT gives you complete files and you save them into `~/knowledge-base`. Decisions happen in the chat.

## Obsidian (optional, any tool)

Open `~/knowledge-base` as a vault in Obsidian. Links, backlinks and the graph work right away. `tasks.base` gives you a live task board (To do, To approve, Waiting on others) in Obsidian 1.9 or later, and `Today.md` shows it under the daily brief. You can approve a task by changing its `status` to `approved` in the note's properties.
