---
name: knowledge-base
description: Work inside a shared knowledge base of markdown notes (tasks, meetings, people, projects, decisions, memory). Use when the user asks to log a meeting, add or update a task, find what we know about a person or project, plan the day, work the approved tasks, or set up the knowledge base for the first time.
---

# Knowledge base

The knowledge base is a folder of markdown notes that the user and their agents share. Its rules are in the folder's `AGENTS.md`. Read that file before doing anything else, then `memory/MEMORY.md`.

## Find the folder

Look for a folder that has both `AGENTS.md` and a `tasks/` folder: the current folder, a folder the user named, or `knowledge-base/` inside the current folder. If there isn't one, ask the user where it is. If they have none yet, offer to copy the scaffold from https://github.com/christopherrya/ai-native-ops (the `knowledge-base/` folder) and then run `routines/setup.md`.

## Map requests to routines

| The user says | Do |
|---|---|
| "Set this up", first run | `routines/setup.md` |
| Pastes a transcript or meeting notes | `routines/meeting-notes.md` |
| "Plan my day", "what's on today" | `routines/daily-brief.md` |
| "Status", "work the approved tasks", "why did an agent do X" | `routines/orchestrator.md` |
| "What do we know about X" | search, then answer like `routines/librarian.md` step 9 |
| "Add a task", "remind me to" | `docs/tasks.md`, status `proposed` unless the user asked you to approve it |

## Rules that matter most

- Search before you write. Update a note rather than making a second one.
- Tasks live only in `tasks/`. Change status only as `AGENTS.md` allows.
- Anything other people will see gets `gate: external` and stops at `review`. Never send, post or publish for the user.
- When you need the user to decide, follow `docs/decision-queue.md` and keep working on what doesn't depend on the answer.
- Write plainly. See the `plain-writing` skill.
