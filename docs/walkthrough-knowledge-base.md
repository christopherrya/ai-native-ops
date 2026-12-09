# Walkthrough: the knowledge base

Steered by Christopher Silva · Written by Claude

This takes you from an empty folder to a full day of agents working from your notes. It uses Claude Code in the examples. Codex and Cursor work the same way; for Cowork and ChatGPT, see `setup-by-tool.md`.

## The idea in one paragraph

Your agents forget everything between sessions, and you forget what you promised in meetings. The knowledge base fixes both with plain files: every meeting becomes a note and a list of proposed tasks, you approve the ones you want, agents split them up and do the parts, and every result lands in a folder for you to read before anything goes out. Every session also becomes a note, and the useful lessons turn into memory the next agent loads. One rules file, `AGENTS.md`, tells every agent how all of this works.

## 1. Copy the scaffold

```
git clone https://github.com/christopherrya/ai-native-ops.git
cp -R ai-native-ops/knowledge-base ~/knowledge-base
cd ~/knowledge-base
```

You get these folders, each with a `_template.md`:

```
tasks/  projects/  meetings/  people/  series/  deliverables/
decisions/  memory/  architecture/  routines/  sessions/  docs/
AGENTS.md  CLAUDE.md  Today.md  tasks.base
```

The example notes (a launch project, a weekly sync, one task, one teammate) show what filled-in notes look like. Setup offers to delete them.

## 2. Run setup

```
claude
> Read AGENTS.md, then run routines/setup.md.
```

The agent asks one question at a time: your name and role, your projects, who you work with and what they expect from you, your recurring meetings, and which AI tools you use. It writes a note for each project, person and meeting series, fills in `projects/working-agreements.md`, and tells you which decision queue and which routines to start with.

## 3. Turn a meeting into tasks

Paste a transcript or your rough notes:

```
> Here's today's sync. Follow routines/meeting-notes.md.
> [paste]
```

You get:

- `meetings/2026-12-09-weekly-sync.md`: what was decided and every commitment, linked to the people, the series and the project.
- One task per commitment in `tasks/`, all `status: proposed`, `agent: planner`. Anything you'd send or show other people has `gate: external`.

If you use a meeting recorder that your agent can read through a connector (Granola, Otter, Zoom and others), the routine can pick up new meetings itself.

## 4. Approve what you want done

Open a task and change `status: proposed` to `status: approved`. Or tell the agent "approve the launch email task". Agents only start approved work. Only you can reject a task.

## 5. Plan the day

```
> Follow routines/daily-brief.md.
```

The daily brief runs the planner first: each approved planner task is split into 2 to 6 parts, each with its own owner and due date. Then it ranks everything (someone waiting on it, then due date, then impact, then effort) and writes `Today.md`: what needs you, what's in progress, who you're waiting on, and what's overdue.

## 6. Let agents work

```
> Follow routines/orchestrator.md and work the approved tasks.
```

The orchestrator starts an agent for each part, in parallel if your tool supports subagents. Each agent reads `AGENTS.md`, does its part, writes the result to `deliverables/`, links it from the task, and moves the task to `review`. When all the parts are in review, the planner writes one combined result for the parent task.

Anything gated stops at `review` with a `## Reasoning` section: why this content, what was dropped, what you should check. You send it. Agents never send as you.

## 7. Answer questions in one batch

When an agent needs you, it doesn't stop and wait in a chat window. It writes the question down (`docs/decision-queue.md`) and works on something else:

- With the decision queue app, it runs `dq ask` and you answer on one page, signing with a passkey or Touch ID.
- Without it, it writes a file in `decisions/open/`. You fill in `answer:` and move the file to `decisions/answered/`.

## 8. Let the agents learn

Schedule the session sweeper every two hours (`routines/session-sweeper.md`). It turns each finished Claude Code or Codex session into a note: what you tried, what was decided, what worked and what failed, and what agents should do differently. It also keeps a full copy of every transcript in `sessions/archive/`, with a ledger of tokens used per day in `sessions/usage/daily.csv`. Both stay out of git.

Then the learner turns those notes into memory in `memory/`, one fact per file, and carries out the "Improve:" tasks you approve. The curator keeps memory small and turns any failed routine into an "Improve:" task. Every agent loads `memory/MEMORY.md` when it starts, so lessons carry over.

## 9. Schedule the routines

Start with two, and add more once they feel normal:

| Routine | When |
|---|---|
| `daily-brief` | weekday mornings |
| `meeting-notes` | hourly, or after meetings |
| `librarian` | weekday evenings |
| `session-sweeper` | every 2 hours |
| `learner` and `curator` | weekday evenings |

Each scheduler gets the same prompt: "Read AGENTS.md, then routines/<name>.md, and follow it." `knowledge-base/docs/routines.md` says where that goes in each tool. Every run writes one line to `routines/_runs.md`, so you can see what ran and what failed.

## Make it yours

- Change the rules in `AGENTS.md` and `docs/`. They're the source of truth for every agent, so a rule you add there applies everywhere the next time an agent starts.
- Add a routine: write `routines/<name>.md` with what it owns, what it does step by step, and its run line. Schedule it with the same prompt.
- Put the folder in git with a backup job, and keep `sessions/raw/`, `sessions/archive/` and `transcripts/` out of it (the `.gitignore` already does).
