# Instructions for agents working in this repo

This repo holds two tools and their docs. A person who cloned it most likely wants one of these:

- **Set up their knowledge base.** Copy `knowledge-base/` to where they want it (ask; suggest `~/knowledge-base`), then follow `knowledge-base/routines/setup.md` inside the copy. Don't set it up inside this repo, so they can pull updates later.
- **Install the decision queue.** Follow `decision-queue/docs/walkthrough.md`. Run the commands for them, but the passkey or Touch ID step and any `sudo` command are theirs to run.
- **Use it from a specific tool.** `docs/setup-by-tool.md`.

If they want to change the tools themselves: the decision queue's tests run with `npm test` in `decision-queue/`, and the knowledge base scripts' tests run with `python3 -m unittest discover -s knowledge-base/scripts/tests`.

Write plainly (see `skills/plain-writing/SKILL.md`). Ask before running anything with `sudo`, and never put keys or personal data in this repo.
