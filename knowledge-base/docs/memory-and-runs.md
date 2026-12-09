# Memory, runs and failures

Same standing as AGENTS.md. Read this before you write agent memory, log a run or report a failure.

## Two kinds of record

- The knowledge base is the record for the owner: tasks, meetings, people, projects, decisions.
- Memory is the record for the agents: things an agent learned that change how the next agent works. A tool quirk, a path, a rule of thumb that held, a thing that failed and why.
- Rules the owner sets go in AGENTS.md or a `docs/` note. Facts agents learned go in `memory/`. Never the other way around.

## Writing memory

- One fact per file in `memory/`, from `memory/_template.md`: `name`, `description`, `type` (user, feedback, project or reference), the fact, a `**Why:**` line and a `**How to apply:**` line.
- Add one line per file to `memory/MEMORY.md`. Every agent loads that index, so it stays under 4KB.
- Before you add a memory, check whether a file already covers it. Update that file instead. If the new fact contradicts an old one, keep the newer fact and say what changed.
- Never put people's personal details, meeting content or secrets in memory. Those belong in the knowledge base, or nowhere.

If your tool keeps its own memory (Claude Code's auto memory, ChatGPT memory), that's fine for the tool. `memory/` is the shared copy every tool can read.

## The run log

Every routine appends one line per run to `routines/_runs.md`:

```
- <ISO time> <routine> ok|fail <counts> <one line>
```

Each routine note says what counts as a fail. A run that found nothing to do still logs `ok` with zero counts, so a missing line means the routine didn't run.

## Failures

A failure you can see beats a silent one. When a routine fails, it says so in its run line and names the first error. The curator reads the log and proposes an `Improve:` task for each failure. When you report a failure to the owner, say in plain words what broke, whether anything was lost, and what the owner needs to do.
