# Knowledge base

A folder of markdown notes you and your agents share. Copy this folder somewhere of your own, open your agent in it, and say "Read AGENTS.md, then run routines/setup.md."

- `AGENTS.md` holds the rules every agent follows. `CLAUDE.md` imports it for Claude Code.
- `docs/` has the detailed rules: tasks, breaking work down, decisions, memory and runs, routines.
- `routines/` has one note per routine: setup, meeting-notes, daily-brief, planner, librarian, session-sweeper, learner, curator, orchestrator.
- `scripts/` has the session tools: `session-archive.py` keeps every Claude Code and Codex transcript with a token ledger, and `session-extract.py` turns finished sessions into readable files for the sweeper. Python 3.9 or later on macOS or Linux, no packages to install. They find this folder from their own location; set `KB_ROOT` to point them elsewhere. `zstd` is optional and only needed for compressed Codex logs.

The full walkthrough is in [`../docs/walkthrough-knowledge-base.md`](../docs/walkthrough-knowledge-base.md).
