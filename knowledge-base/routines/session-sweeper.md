---
name: session-sweeper
description: Every 2 hours. Turns finished agent sessions into session notes, and proposes Improve tasks for the agents
owns: sessions/
---

Read AGENTS.md first. Plain writing. Never message anyone. Needs a tool that can run Python 3 on the owner's computer (Claude Code, Codex, Cursor).

## 1. Extract
Run `python3 -I scripts/session-extract.py extract` from this folder. The first time, run `python3 -I scripts/session-extract.py baseline` instead, so old sessions aren't processed. The script copies every Claude Code and Codex transcript into `sessions/archive/` with a token ledger in `sessions/usage/`, writes a readable raw file per finished session in `sessions/raw/` (no tool output, secrets redacted) and prints a JSON list. If the list is empty, log a run line with zero counts and stop.

## 2. Decide
- 3 or more user messages: write a session note.
- Fewer: one line in `sessions/_index.md` under today's date.
- `grown_since_note` true: add a `## Later` section to the existing note.

## 3. Write the note
`sessions/YYYY-MM-DD-<project>-<slug>.md` with frontmatter `session`, `harness`, `project`, `raw`, `memory: pending`. Body, each part under 8 lines, skip empty ones: one paragraph on what the owner was trying to do and where it ended; `## Decisions`; `## Learnings` (what worked, what failed and why); `## Open threads` (facts, no owner); `## Improvements` (what agents should do differently: for each concrete one, a proposed task with `agent: learner` and a title starting "Improve:"; search for duplicates first); `## Links`. No transcript quotes, no secrets.

## 4. Record
For each source handled: `python3 -I scripts/session-extract.py noted "<source path>" "sessions/<note or _index.md>"`. Append `- <ISO time> session-sweeper ok|fail notes=<n> index=<n> improve=<n> <one line>` to `routines/_runs.md`. Never create tasks for the owner from a session; only Improve tasks for agents.
