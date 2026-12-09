# Knowledge base: rules for agents

This folder is a knowledge base you and your AI agents share. You read it in Obsidian or any markdown editor. Agents (Claude Code, Codex, Cursor, Claude Cowork, ChatGPT and others) read and write it as plain markdown files. The notes in `docs/` carry the rest of these rules and count the same as this file.

Owner: {{your name}}, {{your role}}. "The owner" below means this person. Fill in the `{{...}}` placeholders once, or ask your agent to run `routines/setup.md`.

## Start of every session

1. Read this file.
2. Read `memory/MEMORY.md`, then any memory file whose description fits the work.
3. Search the knowledge base before you write anything new. Use your tool's search, or grep. Update an existing note rather than creating a second one.

## Write plainly

Every piece of prose an agent writes for a person (notes, briefs, task bodies, emails, messages, PR descriptions, replies) is plain: short sentences, the fact first, no filler, no hype words, no em dashes. `../skills/plain-writing/SKILL.md` has the checklist. Code, commands, paths, frontmatter and data stay as they are.

## Folders

- `tasks/` one note per task, `YYYY-MM-DD-short-slug.md`. Tasks live nowhere else. `tasks/archive/` holds old finished tasks that the cleanup routine moved there.
- `projects/` one note per project, with links to its repo, docs and open tasks. `projects/working-agreements.md` says what each person expects from the owner.
- `meetings/` one note per meeting, `YYYY-MM-DD-slug.md`. It links its series, the people, the project and the tasks it created.
- `people/` one note per person. `people/_directory.md` maps every email address to a note; look people up there first.
- `series/` one note per recurring meeting: attendees, cadence, standing context. Read it before you write the next note in that series.
- `deliverables/` what agents produce, linked from the task that asked for it.
- `decisions/` the markdown decision queue: questions for the owner in `open/`, answered ones in `answered/`. See `docs/decision-queue.md`.
- `memory/` facts agents learned, one per file, indexed in `memory/MEMORY.md`.
- `architecture/` one note per system the owner is building, with a Mermaid diagram and a component table.
- `routines/` the instructions each scheduled routine runs on. `routines/_runs.md` is the run log.
- `sessions/` one note per agent session with real work in it. `sessions/raw/` and `sessions/archive/` hold transcripts and stay out of git.
- `docs/` the detailed rules.
- `Today.md` the page the owner works from. The daily-brief routine writes it; never edit it by hand.

Templates for each kind of note are the `_template.md` files in each folder. Link notes with `[[wiki links]]`.

## Read before you act

- Before you work any task: `projects/working-agreements.md`.
- Creating, editing, ranking or closing a task: `docs/tasks.md`.
- Splitting a task into parts, or preparing anything other people will see: `docs/breaking-work-down.md`.
- Needing the owner to decide or approve something: `docs/decision-queue.md`.
- Writing memory, logging a run or reporting a failure: `docs/memory-and-runs.md`.
- Running as a scheduled routine, or writing a routine note: `docs/routines.md`.

## Who may change what

- Agents may create a task as `proposed`; move `approved` to `in-progress`; move `in-progress` to `review` or `waiting`; set `rank`, `due`, `nudge_on`, `deliverable` and `parent`; and add log lines.
- Agents may move a task to `approved` only when the owner asked for that work or told them to approve it. The log line says where the owner asked.
- Only the owner moves a task to `rejected`.
- Agents move a task to `done` only with the closing comment in `docs/tasks.md`.
- Never edit a line you did not write. Add a new log line instead.
- Never delete a note. Rejected tasks stay, with `status: rejected`. The one exception is `routines/cleanup.md`: it archives old tasks and deletes raw session copies and leftover example notes, and only from a cleanup task the owner approved.
- If this folder is a git repo, only the owner or the backup job commits and pushes.

## The gate

`gate: external` goes on any task whose output other people will see: an email, a message, a shared doc, a post, a change to a shared system, a dashboard. Agents prepare it in full, with a `## Reasoning` section, and stop at `review`. Only the owner puts it in front of people. Agents never send, post or publish as the owner.

## Never

- Never spend money, message anyone or write outside this folder unless a routine note says so and the owner approved that line.
- Never put secrets (keys, passwords, tokens) in a note.
- Never quote from `sessions/archive/`: it holds unredacted tool output.
