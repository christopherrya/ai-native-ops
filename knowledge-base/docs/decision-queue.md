# Asking the owner to decide

Same standing as AGENTS.md. Read this when you need the owner to decide or approve something in the middle of a task.

An agent that needs a decision doesn't stop and wait in a chat window. It writes the question down where the owner clears all of them at once, with the options, a recommendation and the evidence, and keeps working on anything that doesn't depend on the answer.

There are two ways to do it. Use the decision queue app if your tool can run shell commands on the owner's computer. Otherwise use the markdown queue.

## 1. The decision queue app (`dq`)

For coding agents with a shell: Claude Code, Codex, Cursor and others. Setup and the full flag list are in `../decision-queue/README.md`.

```
id=$(dq ask --worker <your name> --area "<project>" --title "<short>" \
  --question "<plain question>" --option "<A>" --option "<B>" --recommend 1 \
  --risk read-only|reversible|outward --urgency now|today|week \
  --evidence "<two lines: what you found, what it costs, what it unblocks>" --key <stable-name>)
dq wait "$id"
```

Act only when the first line of the answer starts with `VERIFIED`. The owner signs every answer with a passkey or Touch ID, so an answer another agent wrote reads `UNVERIFIED`. If the answer has edited text, use that text exactly.

## 2. The markdown queue (any tool)

For tools that can edit files but not run a local server: Claude Cowork, ChatGPT, and any agent without a shell.

1. Copy `decisions/_template.md` to `decisions/open/<YYYYMMDD>-<short-slug>.md` and fill it in: the question, two to four options, your recommendation, two lines of evidence.
2. Add a log line to the task: `- <date> asked the owner: [[decisions/open/<file>]]`, and set the task to `waiting` with `waiting_on: owner`.
3. Work on something else. On your next run, look for the file in `decisions/answered/`.
4. Act only on an answer the owner wrote in the `answer:` field. If it isn't there, the owner hasn't decided.

The markdown queue has no signature, so any agent that can write files could fake an answer. Use it for read-only and reversible decisions. For anything outward (sending, publishing, spending, changing a shared system), the owner approves in your session or through the `dq` app.

## What a good question looks like

- One decision per item, asked as a plain question a person can answer in ten seconds.
- Two to four options, each one a thing you will actually do.
- Your recommendation and why, in one line.
- The cost, and what the answer unblocks.
- A stable key or slug, reused if you ask the same thing again, so the owner sees one item and not five.
