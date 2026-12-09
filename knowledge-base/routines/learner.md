---
name: learner
description: Turns session notes into memory, and carries out approved Improve tasks
owns: memory/, tasks with agent learner
---

Read AGENTS.md and docs/memory-and-runs.md first. Plain writing. Never message anyone.

1. Find work: session notes with `memory: pending`, and tasks with `agent: learner` and status `approved`. If both are empty, log a run line with zero counts and stop.
2. Notes into memory: from each note's Decisions and Learnings, keep only what would change how a future agent works. Drop one-off status and anything already in AGENTS.md. At most 5 memories per note, written as `docs/memory-and-runs.md` says. Then set `memory: done` on the note.
3. Improve tasks: move each to `in-progress`, make the change it describes (a rule in AGENTS.md or `docs/`, a routine step), write what changed in a log line and move it to `review`. If the change is outside this folder, stop and say so in the log; the owner decides.
4. Append `- <ISO time> learner ok|fail notes=<n> memories=<n> tasks=<n> <one line>` to `routines/_runs.md`.

Never create tasks. Never approve, finish or reject one.
