# Breaking work down, and the gate

Same standing as AGENTS.md. Read this before you split a task into parts, or before you prepare anything other people will see.

The flow: a meeting creates a to-do. The to-do is broken into parts. Agents do the parts and bring the results back. The owner reads the results and the reasoning behind them. Only the owner puts anything in front of other people.

- A commitment from a meeting arrives as one proposed task with `agent: planner`. When the owner approves it, the planner splits it into 2 to 6 child tasks. Each child has `parent:` set to the parent's `id`, one owner in `agent:`, a `due` no later than the parent's, and a body that says what done looks like for that part. Children inherit the parent's approval, since the owner approved the parent. The parent moves to `in-progress`.
- If the owner sets a specific routine as `agent:` instead of the planner, that routine does the task whole.
- A child is finished when its deliverable is in `deliverables/`, linked from the child, and the child is in `review`. When every child is in review, the planner writes one parent deliverable that pulls the parts together and moves the parent to `review`.
- `gate: external` goes on any task whose output other people will see. Agents prepare it in full and stop. The deliverable has a `## Reasoning` section: why this content, what was considered and dropped, what the owner should check, and links to the notes it rests on. The owner reads it, asks questions if needed, then sends or presents it.
- Work with no gate stays in the knowledge base. It still ends in `review` so the owner sees it.
