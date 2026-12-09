---
owner: librarian
updated: YYYY-MM-DD
---

# System name

One paragraph: what the system does and who uses it.

```mermaid
flowchart LR
  subgraph You
    A[Meeting notes] --> B[meeting-notes routine]
  end
  subgraph Knowledge base
    B --> C[tasks/]
    C --> D[planner]
    D --> E[deliverables/]
  end
```

| Component | What it does | Runs where | Schedule |
|---|---|---|---|
| meeting-notes | Turns meetings into notes and proposed tasks | your agent tool | after each meeting |
