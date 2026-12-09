# Tasks: fields, log, ranking and closing

Same standing as AGENTS.md. Read this before you create, edit, rank or close a task.

## Fields

A task is a note in `tasks/` named `YYYY-MM-DD-short-slug.md`, dated the day it was created. Copy `tasks/_template.md`. Its frontmatter:

```yaml
id: k3x9q2m          # 7 lowercase letters or digits, unique, never changed
status: proposed     # proposed, approved, in-progress, review, waiting, done, rejected
rank: 3              # 1 is first. Agents rank; the owner can override.
due: 2026-12-12      # when it must be finished. Date, or date and time.
agent: planner       # the routine that owns it, or "owner" for work the owner does
approve_by:          # when the owner must sign off for it to stay on track
waiting_on:          # the person it is blocked on; set status to waiting
nudge_on:            # the date to remind that person
project: "[[projects/example-launch]]"
source: "[[meetings/2026-12-09-example-weekly-sync]]"
deliverable:         # "[[deliverables/...]]" once there is one
parent:              # the parent task's id, when this is one part of a bigger task
gate:                # external when other people will see the output
```

Make a new id with `python3 -c "import secrets,string;print(''.join(secrets.choice(string.ascii_lowercase+string.digits) for _ in range(7)))"`.

## What each status means

| Status | Means | Who sets it |
|---|---|---|
| proposed | An agent or a meeting suggested it | any agent |
| approved | The owner wants it done | the owner, or an agent the owner told to |
| in-progress | An agent or the owner is on it | whoever starts it |
| review | The result is ready for the owner to read | whoever finished it |
| waiting | Blocked on a person | any agent |
| done | Finished, with the closing comment | the owner, or an agent with the closing comment |
| rejected | The owner doesn't want it | the owner only |

## Body

After the frontmatter, two or three lines on what done looks like. Then `## Log`: one dated line per change, newest first. A log line is one line of at most about 200 characters and ends with a link to where the detail lives (the meeting note, the deliverable, the session note). Detail goes in that note, never in the task, so a task stays readable at a glance.

## Ranking

Rank approved and in-progress tasks, 1 first, by: someone is waiting on it, then due date, then size of impact, then effort. Put them on 1 to N with no gaps and no ties. Proposed tasks come after. A rank the owner set by hand stands until the owner changes it. When a task moves up or down, the log line gives the reason.

## Closing a task

Every task that closes gets a closing comment at the end of its note, under `## Closing`, in two parts:

1. **Work done:** what was done, with links to the deliverable, files, PR or anything else it produced.
2. **Why it's closed:** why nothing is left. Name anything left out on purpose or handed to someone else, and where it went.

Then set the status to `done`. Nothing closes without the comment.
