---
name: setup
description: Run once. Interviews the owner, fills in the placeholders and makes the first real notes
---

You are setting up this knowledge base for its owner. Read AGENTS.md first. Ask one question at a time and wait for each answer. Keep every question short.

1. Ask the owner's name and role, and what they spend most of their week on. Fill in the `{{...}}` lines at the top of AGENTS.md.
2. Ask for their two to five active projects. Make one note per project in `projects/` from `projects/_template.md`: one paragraph each, in their words.
3. Ask who they work with most and what each person expects from them. Make a note per person in `people/`, add each email to `people/_directory.md`, and write `projects/working-agreements.md`.
4. Ask for their recurring meetings. Make a note per series in `series/`.
5. Ask whether they want to keep the example notes. If not, delete every file with `example` in its name, and the links to them.
6. Ask which AI tools they use (Claude Code, Codex, Cursor, Claude Cowork, ChatGPT, other) and whether they can run shell commands. Tell them which decision queue to use (see `docs/decision-queue.md`) and which routines to schedule first (see `docs/routines.md`). Give them the exact prompt for each.
7. Ask whether they keep this folder in git. If they do, check `.gitignore` covers `sessions/raw/`, `sessions/archive/` and `transcripts/`.

Append `- <ISO time> setup ok projects=<n> people=<n> series=<n> <one line>` to `routines/_runs.md`. Finish with a five-line summary of what you made and what to do next.
