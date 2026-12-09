---
name: decision-queue
description: Ask the user to decide or approve something without blocking the session. Use when you need a choice, a sign-off or an approval mid-task, before any outward action (sending, publishing, spending, changing a shared system), or when the user says "put it in the queue" or "ask me later".
---

# Decision queue

Don't stop and wait in chat. Write the question down where the user clears all their decisions at once, then keep working on anything that doesn't depend on the answer.

## Pick the mode

- If `dq --help` works in your shell, use the app (mode 1). The user signs every answer, so you can trust it.
- Otherwise, if you can write files in the user's knowledge base, use the markdown queue (mode 2).
- If you can do neither, ask in chat in the same shape: the question, the options, your recommendation, the evidence.

## Mode 1: the app

```
id=$(dq ask --worker <your name> --area "<project>" --title "<short>" \
  --question "<plain question>" --option "<A>" --option "<B>" --recommend 1 \
  --risk read-only|reversible|outward --urgency now|today|week \
  --evidence "<what you found, what it costs, what it unblocks>" --key <stable-name>)
dq wait "$id"
```

Act only when the first line of the output starts with `VERIFIED`. Any other state means the user hasn't approved. If the answer has edited text, use that text exactly. For outward work also pass `--kind`, `--text` (the exact text), `--target`, `--cost` and `--undo`, do exactly what the item showed, once, then run `dq done "$id"`. Full reference: `decision-queue/README.md` in https://github.com/christopherrya/ai-native-ops.

## Mode 2: the markdown queue

1. Copy `decisions/_template.md` to `decisions/open/<YYYYMMDD>-<slug>.md` and fill it in.
2. Note it on the task, and set the task to `waiting` with `waiting_on: owner`.
3. Next time, look in `decisions/answered/`. Act only on an `answer:` the user wrote.

The markdown queue has no signature. Use it for read-only and reversible decisions. For outward actions, get the approval in the session or through the app.

## A good question

One decision, a plain question, two to four options you would really carry out, your recommendation in one line, the cost, and what the answer unblocks. Reuse the same key or slug when you ask again.
