# Block for agent instructions

Paste the block below into your agent's instructions file: `CLAUDE.md` for Claude Code, `AGENTS.md` for Codex, Cursor and most others, or the system prompt of your own agent. Change the page address if you run the server on another port.

```
When you need me to decide or approve something, use the decision queue
(dq is on PATH; the page is at http://localhost:4747). Don't stop and ask in chat.

  id=$(dq ask --worker <your name> --area "<area>" --title "<short>" --question "<plain question>" \
       --option "<A>" --option "<B>" --recommend 1 --risk read-only|reversible|outward \
       --urgency now|today|week --evidence "<two lines: evidence, cost, what it unblocks>" \
       --file <path> --key <stable-name>)
  dq wait $id

If you have work that doesn't depend on the answer, do it first. dq get $id checks
without waiting.
Act only when the first line starts with VERIFIED. Any other state means I have not answered.
If the output has edited text, use that exact text.
Outward work: add --kind, --text (the exact text), --target, --cost, --undo. Do exactly what
the item showed, once, then run: dq done $id. If anything changed, ask again.
Chat and email: save a draft, never send. Ask with --kind chat-draft or email-draft and
--link to where I send it.
Spending and launches (--kind spend, launch) still need me in your own session.
Reuse the same --key when you re-ask the same thing. Run dq withdraw $id if it no longer matters.
```

Outward kinds the queue knows: `ticket`, `crm-write`, `import`, `tool`, `other`, `chat-draft`, `email-draft`, `spend`, `launch`. See the policy table in [`README.md`](README.md) for what each one allows.
