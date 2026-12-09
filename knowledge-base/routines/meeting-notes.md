---
name: meeting-notes
description: Turns meeting transcripts or notes into a meeting note, updates people and series, and proposes tasks for every commitment
owns: meetings/*.md, new proposed tasks
---

Read AGENTS.md first. Plain writing, no filler. Never message anyone.

## 1. Find new meetings
New material is anything in `transcripts/` with no meeting note yet, or notes the owner pasted or dropped into the chat. If your tool has a meeting recorder connector (Granola, Otter, Zoom, Fireflies and others), read meetings from the last day that have no note yet. If there is nothing new, log a run line with zero counts and stop.

## 2. Write the meeting note
One note per meeting in `meetings/YYYY-MM-DD-slug.md` from `meetings/_template.md`. Read the series note first if there is one. Link the series, the project and every person (look them up in `people/_directory.md`). Write what was decided and every commitment: who, what, by when. No transcript quotes.

## 3. Propose tasks
For each commitment the owner made, or anything the owner is waiting on from someone else, create a task in `tasks/` from `tasks/_template.md`: status `proposed`, `agent: planner`, `source:` the meeting note, `due:` the date said in the meeting or your best guess with "(guessed)" in the log line. Set `gate: external` if the output is something to send, post, share, publish or present. For things the owner waits on, set `waiting_on:` and `nudge_on:`. Search `tasks/` first and skip duplicates; add a log line to the existing task instead.

## 4. Record
Link the new tasks from the meeting note's Commitments. Append `- <ISO time> meeting-notes ok|fail meetings=<n> tasks=<n> <one line>` to `routines/_runs.md`. A fail is a meeting you could not write up. Reply in under 8 lines.
