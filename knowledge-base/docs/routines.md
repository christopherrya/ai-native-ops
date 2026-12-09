# Routines

Same standing as AGENTS.md. Read this if you are running as a routine, or writing or changing one.

A routine is an agent that runs on a schedule and follows one note in `routines/`. The note holds everything it needs, so the owner can read and change what it does without touching any scheduler.

## How a routine is set up

Every scheduler gets the same short prompt:

```
Read <path to this folder>/AGENTS.md, then <path to this folder>/routines/<name>.md, and follow it.
```

Where to put that prompt depends on the tool:

| Tool | Where scheduled work lives |
|---|---|
| Claude Code | `/schedule` for cloud scheduled tasks, or a cron or launchd job that runs `claude -p "<prompt>"` in this folder |
| Claude Desktop and Cowork | Scheduled tasks in the app, with this folder as the working folder |
| Codex | a cron or launchd job that runs `codex exec "<prompt>"` in this folder |
| ChatGPT | Scheduled tasks can't write to your files. Run routines by hand: open the project and paste the prompt. |
| Anything else | any scheduler that can start your agent with a prompt in this folder |

Work that must run while your laptop is closed needs a cloud scheduler.

## The routines in this folder

| Routine | Does | Suggested schedule |
|---|---|---|
| `setup` | Interviews the owner and fills in the placeholders | once |
| `meeting-notes` | Turns meeting transcripts into meeting notes and proposed tasks | after each meeting, or hourly |
| `daily-brief` | Ranks the tasks and writes `Today.md` | weekday mornings |
| `planner` | Splits approved tasks into parts and rolls finished parts up | inside daily-brief |
| `librarian` | Keeps people, projects, series and architecture notes current | weekday evenings |
| `session-sweeper` | Turns finished agent sessions into session notes | every 2 hours |
| `learner` | Turns session notes into memory and carries out approved `Improve:` tasks | weekday evenings |
| `curator` | Keeps memory small and true, and turns failed runs into `Improve:` tasks | daily |
| `cleanup` | Proposes archiving old tasks and deleting old session copies and stale queue items, then does it once the owner approves | monthly |
| `orchestrator` | The one you talk to: status, "work the approved tasks", "why did an agent do that" | on demand |

Start with `setup`, `meeting-notes` and `daily-brief`. Add the others when those feel normal.

## Rules for every routine

- A routine finds its work in `tasks/` where `agent:` is its name and the status is `approved`. It moves the task to `in-progress`, does the work, writes the result to `deliverables/`, links it from the task, moves the task to `review` and stops.
- A routine owns notes through the `owner:` frontmatter key. Only the owner rewrites the body. Anyone else adds a dated line under `## Notes for the owner`, and the owner folds it in on its next run.
- A routine never messages anyone, spends money or writes outside this folder unless its note says so and the owner approved that line.
- Every run appends one line to `routines/_runs.md` (see `docs/memory-and-runs.md`).
