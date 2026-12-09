# AI-native ops kit

Steered by Christopher Silva · Written by Claude

Two tools for working with AI agents every day, from the talk "Coding Is Solved. Distribution Isn't."

- **A knowledge base** your agents read and write: tasks, meetings, people, projects, decisions and memory, as plain markdown files. Meetings turn into tasks, tasks get split and handed to agents, results come back for you to review, and the agents learn from every session.
- **A decision queue**: one page where you answer every question your agents have, in batches, and sign each answer with a passkey or Touch ID. Agents keep working while they wait, and they act only on answers you signed.

Both work with Claude Code, Codex, Cursor, Claude Cowork and ChatGPT. Nothing here needs an account, a server or a paid service. It all runs on your computer.

![How a meeting becomes finished work: capture, propose, approve, split, work, review, then the agents learn](docs/images/kb-flow.png)

## What's inside

| Folder | What it is |
|---|---|
| [`knowledge-base/`](knowledge-base/) | The scaffold. Copy it, run the setup routine, and it's yours. |
| [`decision-queue/`](decision-queue/) | The decision queue app: a local server, the `dq` command for agents, and the page you answer in. |
| [`skills/`](skills/) | Three skills for Claude Code, Claude Cowork and other tools that load skills: knowledge base, decision queue, plain writing. |
| [`chatgpt/`](chatgpt/) | Project instructions for using the knowledge base from ChatGPT. |
| [`docs/`](docs/) | Setup for each tool, a walkthrough of the knowledge base, and the agent runbook for installing, updating, cleaning up and uninstalling. |

## Start in five minutes

```
git clone https://github.com/christopherrya/ai-native-ops.git
cp -R ai-native-ops/knowledge-base ~/knowledge-base
cd ~/knowledge-base
```

Then open your agent in `~/knowledge-base` and say: "Read AGENTS.md, then run routines/setup.md."

Setup asks about your role, projects, people and meetings, one question at a time, and writes your first notes. Then paste a meeting transcript and watch it become a meeting note and proposed tasks.

Using something other than a coding agent? [`docs/setup-by-tool.md`](docs/setup-by-tool.md) has the steps for each tool.

Want your agent to do all of it? Say: "Read docs/install-and-maintain.md and install this for me." The same file covers updates, the monthly cleanup and uninstalling.

## Walkthroughs

- [The knowledge base, from first setup to a full day](docs/walkthrough-knowledge-base.md)
- [The decision queue, from install to your first signed answer](decision-queue/docs/walkthrough.md)

## The decision queue

Every question from every agent on one page, ranked by what it holds up. Press `a` to take an agent's recommendation, or pick an option and add a note, then sign the batch once.

![The decision queue page with four open questions from different agents and progress bars for the day](docs/images/dq-queue.png)

The agent asks from its terminal and keeps working. It acts only when the answer comes back `VERIFIED`.

![An agent runs dq ask and dq wait, and gets back a VERIFIED answer](docs/images/dq-terminal.png)

## License

MIT. See [LICENSE](LICENSE). Use it, change it, share it.
