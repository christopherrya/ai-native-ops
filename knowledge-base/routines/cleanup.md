---
name: cleanup
description: Monthly. Finds old tasks, raw session files, long logs and stale queue items, proposes removing them, and removes them once the owner approves
owns: tasks/archive/, sessions/raw/ and sessions/archive/ old files, routines/_runs-<year>.md
---

Read AGENTS.md and docs/tasks.md first. Plain writing. Never message anyone. Never delete a note the owner wrote. This routine moves things to an archive or deletes copies, and only after the owner approves the list.

## 1. Carry out an approved cleanup

If a task with `agent: cleanup` is `approved`, do exactly what its list says, nothing more. Move the task to `review` with the closing comment from `docs/tasks.md`, log the run (step 4) and stop.

## 2. Find what can go

Skip this step if a cleanup task is already `proposed`. Otherwise look for:

1. **Old tasks:** tasks in `done` or `rejected` with no log line in the last 30 days. They go to `tasks/archive/`, and links to them get fixed.
2. **Raw sessions:** files in `sessions/raw/` older than 30 days whose session already has a note or an `_index.md` line. They get deleted. Never touch `sessions/raw/.state.json` or `.state.lock`. The session script uses them to remember what it has read, and without them every old session comes back.
3. **Archived transcripts:** files in `sessions/archive/` older than 90 days. They get deleted. Token totals stay in `sessions/usage/`.
4. **Run log:** if `routines/_runs.md` is over about 2,000 lines, everything older than 60 days moves to `routines/_runs-<year>.md`.
5. **Open threads:** lines under `## Open threads` in projects that are older than 60 days. List them for the owner to confirm. Don't remove them yourself.
6. **Decision queue**, if `dq` is on PATH: run `dq list --json`. List open items older than 14 days and items that look like duplicates (same area, nearly the same title).
7. **Example notes:** files with `example` in the name that are left from the scaffold.

## 3. Propose

If you found nothing, skip to step 4. Otherwise write one task from `tasks/_template.md` with `agent: cleanup`, status `proposed`, and the title "Cleanup: <month>". In the body, list every file and item, grouped by the headings above, with what will happen to each: archive, delete, withdraw, merge or ask. Add the total size of what would be deleted (`du -sh`).

The owner approves by setting the status to `approved`, after removing any lines they want to keep. On the next run, step 1 carries it out. For queue items, step 1 runs `dq withdraw <id> --reason "cleanup"` or `dq merge <keep> <duplicate>`.

## 4. Log

Append `- <ISO time> cleanup ok|fail proposed=<n> archived=<n> deleted=<n> <one line>` to `routines/_runs.md`.
