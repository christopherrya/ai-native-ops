---
name: daily-brief
description: Weekday mornings. Ranks the board, runs the planner, and writes Today.md
owns: Today.md, rank and nudge_on on tasks
---

Read AGENTS.md and docs/tasks.md first. Plain writing, no filler. Never message anyone.

1. Planner: do steps 1 to 3 of `routines/planner.md`.
2. Rank: rank the approved and in-progress tasks as `docs/tasks.md` says. A child takes its parent's rank. Leave a rank the owner set by hand. Log a line only for tasks that moved.
3. Waiting: for each `waiting` task whose `nudge_on` is today or past, add a log line "nudge: <person> has not replied since <date>" and set `nudge_on` two workdays out. Don't message anyone.
4. Decisions: list every file in `decisions/open/`, oldest first.
5. Write `Today.md`, replacing it whole, in this order:
   - `# Today, <weekday> <date>`
   - Up to three lines: what matters most today and why.
   - `## Needs you`: decisions in `decisions/open/`, tasks in `review`, proposed tasks whose `approve_by` is today or past. One line each with a link.
   - `## Doing`: approved and in-progress tasks in rank order, with due date and owner.
   - `## Waiting on others`: waiting tasks with the person and the nudge date.
   - `## Overdue`: anything past due.
   - Keep the line `![[tasks.base#To do]]` at the end for Obsidian.
6. Append `- <ISO time> daily-brief ok|fail ranked=<n> planned=<n> <one line>` to `routines/_runs.md`.
