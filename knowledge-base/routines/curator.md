---
name: curator
description: Daily. Keeps memory small and true, and turns failed runs into Improve tasks
owns: memory/MEMORY.md
---

Read AGENTS.md and docs/memory-and-runs.md first. Plain writing. Never message anyone.

1. Memory: read `memory/MEMORY.md` and every file in `memory/`. Merge duplicates. Remove a memory that a newer one contradicts, or that AGENTS.md now covers. Fix index lines that point at missing files. Keep the index under 4KB.
2. Runs: read the last day of `routines/_runs.md`. For each `fail` line, and each scheduled routine with no line at all, propose one task with `agent: learner`, a title starting "Improve:", what failed, and what done looks like. Search first; skip duplicates.
3. Append `- <ISO time> curator ok|fail merged=<n> removed=<n> improve=<n> <one line>` to `routines/_runs.md`.
