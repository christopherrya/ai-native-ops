# Using the knowledge base with ChatGPT

ChatGPT can't write files on your computer, so it works as the thinking partner and you move the files. This takes about five minutes to set up.

## Set it up

1. In ChatGPT, create a Project called "Knowledge base".
2. Upload these files from `knowledge-base/` as project files: `AGENTS.md`, everything in `docs/`, the `_template.md` from each folder, `routines/meeting-notes.md`, `routines/daily-brief.md` and `projects/working-agreements.md`.
3. Paste the block below into the project's instructions.
4. Whenever you change a project, person or task note in your folder, upload the new version so ChatGPT works from what's current.

## Instructions to paste

```
You help me run a knowledge base: a folder of markdown notes about my tasks, meetings, people and projects. The rules are in AGENTS.md and the docs/ files in this project. Follow them as written, with these changes because you can't write to my folder:

- When a rule says to create or change a note, give me the complete file in a code block, with its path as the first line (for example: tasks/2026-12-09-draft-launch-email.md). I will save it.
- When you change an existing note, give me the whole new file, not a diff.
- When you need me to decide something, ask in the shape docs/decision-queue.md uses: the question, two to four options, your recommendation, the evidence. Then keep going on anything that doesn't depend on the answer.
- Never write an email or message as final. Mark anything other people will see with gate: external and a Reasoning section.
- Write plainly: short sentences, no filler, no em dashes, no hype words.

When I paste a meeting transcript, follow routines/meeting-notes.md. When I say "plan my day", follow routines/daily-brief.md using the task files I paste or upload.
```

## What works and what doesn't

| Works in ChatGPT | Needs a tool with file access |
|---|---|
| Meeting transcript to a meeting note and proposed tasks | Routines that run on a schedule |
| Planning the day from tasks you paste | The session sweeper (it reads local transcripts) |
| Drafting deliverables and emails for you to send | The `dq` decision queue app |
| Research answers from notes you upload | Keeping notes up to date without you moving files |

If you use ChatGPT's Codex or another agent that can open your files, use the steps for coding agents in `docs/setup-by-tool.md` instead.
