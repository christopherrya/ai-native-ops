#!/usr/bin/python3 -I
"""Extract finished Claude Code and Codex sessions into readable raw notes.

Usage:
  session-extract.py extract [--min-idle 45] [--since YYYY-MM-DD]
      Find sessions not touched for --min-idle minutes that are new or have grown
      since the last run. Write sessions/raw/<date>-<project>-<id8>.md for each.
      Print a JSON list of what was written, with user-message counts, so the
      sweeper routine knows which ones deserve a session note.
  session-extract.py noted <source-path> <note-path>
      Record that the sweeper wrote a note for this session.
  session-extract.py baseline
      Mark every session that exists now as already handled, without writing
      raw files. Run once when setting up, so old sessions are not re-processed.

State lives in sessions/raw/.state.json. Raw notes carry no tool calls or tool
results, only what the person wrote and what the assistant said. Secrets that
look like keys or tokens are redacted.
"""
import glob
import json
import os
import re
import sys
import time
import tempfile
import fcntl
from contextlib import contextmanager
from datetime import datetime, timezone

VAULT = os.environ.get("KB_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(VAULT, "sessions", "raw")
STATE = os.path.join(RAW, ".state.json")
CLAUDE_PROJECTS = os.path.expanduser("~/.claude/projects")
CODEX_SESSIONS = os.path.expanduser("~/.codex/sessions")
ROUTINES = os.path.join(VAULT, "routines")

SECRET = re.compile(
    r"(sk-[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{12,}|ghp_[A-Za-z0-9]{20,}"
    r"|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"
    r"|(?i:(api[_-]?key|token|secret|password|authorization)\s*[:=]\s*['\"]?)[A-Za-z0-9_\-./+]{12,}"
    r"|postgres(?:ql)?://[^\s'\"]+)"
)


def redact(text):
    return SECRET.sub(lambda m: (m.group(2) or "") + "[redacted]" if m.lastindex and m.group(2) else "[redacted]", text)


def project_of(cwd):
    if not cwd:
        return "unknown"
    cwd = cwd.rstrip("/")
    return os.path.basename(cwd).replace("_", "-") or "unknown"


def routine_openings():
    out = []
    for f in glob.glob(os.path.join(ROUTINES, "*.md")):
        with open(f, encoding="utf-8", errors="replace") as stream:
            s = stream.read()
        body = s.split("---", 2)[2] if s.startswith("---") else s
        body = body.strip()
        if body:
            out.append(body[:60])
    return out


def load_state():
    if os.path.exists(STATE):
        with open(STATE) as stream:
            return json.load(stream)
    return {}


def save_state(state):
    os.makedirs(RAW, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=RAW, prefix=".state-", suffix=".json")
    try:
        with os.fdopen(fd, "w") as stream:
            json.dump(state, stream, indent=1, sort_keys=True)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(tmp, STATE)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


@contextmanager
def state_lock():
    os.makedirs(RAW, exist_ok=True)
    with open(os.path.join(RAW, ".state.lock"), "a") as stream:
        fcntl.flock(stream, fcntl.LOCK_EX)
        yield


def pending_record(path, record):
    return {"session": record["session"], "source": path, "raw": record["raw"],
            "project": record["project"], "day": record["day"],
            "user_messages": record["user_messages"], "size": record["size"],
            "grown_since_note": bool(record.get("noted")),
            "previous_note": record.get("noted")}


ROUTINE_PROMPT = re.compile(r"routines/[\w-]+\.md\.? Follow the routine")
CODEX_REVIEWER = "The following is the Codex agent history whose request action you are"


def is_routine(meta, turns, openings):
    # Codex sends AGENTS.md as the first user turn, so the routine prompt
    # (scheduled automations, Codex approval reviewers) arrives in a later one.
    heads = [text[:1500] for role, text in turns if role == "user"][:3]
    if "/scheduled-tasks/" in (meta.get("cwd") or ""):
        return True
    for head in heads:
        if any(opening in head for opening in openings) or "<scheduled-task" in head or head.startswith("<mono>"):
            return True
        if ROUTINE_PROMPT.search(head) or head.startswith(CODEX_REVIEWER):
            return True
    return False


def text_of(content):
    if isinstance(content, str):
        return content
    parts = []
    for block in content or []:
        if isinstance(block, dict) and block.get("type") in ("text", "input_text", "output_text"):
            parts.append(block.get("text", ""))
    return "\n".join(p for p in parts if p)


def read_records(path):
    with open(path, encoding="utf-8", errors="replace") as stream:
        for line in stream:
            try:
                yield json.loads(line)
            except ValueError:
                continue


def parse_claude(path, max_user_turns=None):
    """max_user_turns stops reading once that many user turns are found (enough for is_routine)."""
    turns, meta = [], {"harness": "claude"}
    for d in read_records(path):
        t = d.get("type")
        if t not in ("user", "assistant"):
            continue
        if d.get("isSidechain"):
            continue
        # Tool results and skill bodies are stored as user records, but you did
        # not type them. Keep them out of the readable turn count and transcript.
        if t == "user" and (d.get("sourceToolAssistantUUID") or d.get("toolUseResult") is not None or d.get("isMeta")):
            continue
        meta.setdefault("cwd", d.get("cwd"))
        meta.setdefault("session_id", d.get("sessionId"))
        meta.setdefault("branch", d.get("gitBranch"))
        meta.setdefault("started", d.get("timestamp"))
        meta["ended"] = d.get("timestamp") or meta.get("ended")
        text = text_of((d.get("message") or {}).get("content")).strip()
        if not text:
            continue
        if t == "user" and (text.startswith("<") and "tool_result" in text[:200]):
            continue
        turns.append((t, text))
        if max_user_turns and t == "user" and sum(r == "user" for r, _ in turns) >= max_user_turns:
            break
    return meta, turns


def parse_codex(path, max_user_turns=None):
    turns, meta = [], {"harness": "codex"}
    for d in read_records(path):
        p = d.get("payload") or {}
        if d.get("type") == "session_meta":
            meta.setdefault("cwd", p.get("cwd"))
            meta.setdefault("session_id", p.get("id") or p.get("session_id"))
            meta.setdefault("started", p.get("timestamp") or d.get("timestamp"))
            continue
        role = p.get("role")
        if p.get("type") == "message" and role in ("user", "assistant"):
            text = text_of(p.get("content")).strip()
            if text and not (role == "user" and is_injected_user_text(text)):
                turns.append((role, text))
                meta["ended"] = d.get("timestamp") or meta.get("ended")
                if max_user_turns and role == "user" and sum(r == "user" for r, _ in turns) >= max_user_turns:
                    break
    return meta, turns


def is_injected_user_text(text):
    """True for harness context that is serialized as a user turn."""
    head = text.lstrip()[:500]
    injected = (
        "<environment_context>", "<system-reminder>", "<task-notification>",
        "<teammate-message", "<artifact", "<skill-content>",
    )
    return head.startswith(injected)


def candidates():
    for d in glob.glob(os.path.join(CLAUDE_PROJECTS, "*")):
        if not os.path.isdir(d):
            continue
        for f in glob.glob(os.path.join(d, "*.jsonl")):
            yield f, "claude"
    for f in glob.glob(os.path.join(CODEX_SESSIONS, "**", "*.jsonl"), recursive=True):
        yield f, "codex"


def write_raw(meta, turns, path):
    sid = meta.get("session_id") or os.path.basename(path).split(".")[0]
    started = meta.get("started") or datetime.fromtimestamp(os.path.getmtime(path), timezone.utc).isoformat()
    day = started[:10]
    project = project_of(meta.get("cwd"))
    import hashlib
    src8 = hashlib.sha1(path.encode()).hexdigest()[:6]
    name = f"{day}-{project}-{sid[:8]}-{src8}.md"
    users = sum(1 for r, _ in turns if r == "user")
    lines = [
        "---",
        f"session: {sid}",
        f"harness: {meta.get('harness')}",
        f"project: {project}",
        f"cwd: {meta.get('cwd') or ''}",
        f"branch: {meta.get('branch') or ''}",
        f"started: {started}",
        f"ended: {meta.get('ended') or ''}",
        f"user_messages: {users}",
        f"source: {path}",
        "---",
        "",
    ]
    for role, text in turns:
        text = redact(text)
        lines.append(f"## {'You' if role == 'user' else 'Assistant'}")
        lines.append("")
        lines.append(text)
        lines.append("")
    os.makedirs(RAW, exist_ok=True)
    out = os.path.join(RAW, name)
    with open(out, "w", encoding="utf-8") as stream:
        stream.write("\n".join(lines))
    return out, users, project, day, sid


def cmd_extract(min_idle, since):
    state = load_state()
    openings = routine_openings()
    now = time.time()
    written = []
    for path, harness in candidates():
        try:
            st = os.stat(path)
        except OSError:
            continue
        if now - st.st_mtime < min_idle * 60:
            continue
        if since and datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d") < since:
            continue
        key = path
        prev = state.get(key)
        if prev and prev.get("size") == st.st_size:
            legacy_pending = prev.get("raw") and not prev.get("noted") and not prev.get("skipped") and not prev.get("recovery_disposition") and "pending" not in prev
            if legacy_pending:
                prev["pending"] = True
            if prev.get("pending") and prev.get("raw"):
                written.append(pending_record(path, prev))
            continue
        meta, turns = (parse_claude if harness == "claude" else parse_codex)(path)
        if not turns:
            state[key] = {"size": st.st_size, "skipped": "empty"}
            continue
        if is_routine(meta, turns, openings):
            state[key] = {"size": st.st_size, "skipped": "routine"}
            continue
        out, users, project, day, sid = write_raw(meta, turns, path)
        state[key] = {"size": st.st_size, "raw": out, "session": sid, "noted": prev.get("noted") if prev else None,
                      "project": project, "day": day, "user_messages": users, "pending": True}
        written.append(pending_record(path, state[key]))
    save_state(state)
    print(json.dumps(written, indent=1))


def cmd_noted(sid, note):
    state = load_state()
    matches = [sid] if sid in state else [key for key, v in state.items() if v.get("session") == sid]
    if len(matches) != 1:
        raise ValueError("Supply the exact source path; this session ID is absent or ambiguous")
    target = os.path.abspath(os.path.join(VAULT, note))
    if os.path.commonpath([os.path.join(VAULT, "sessions"), target]) != os.path.join(VAULT, "sessions") or not os.path.isfile(target):
        raise ValueError("The session note or index must exist inside sessions/")
    record = state[matches[0]]
    record["noted"] = note
    record["pending"] = False
    save_state(state)
    print("ok")


def cmd_baseline():
    state = load_state()
    n = 0
    for path, _ in candidates():
        try:
            st = os.stat(path)
        except OSError:
            continue
        if path not in state:
            state[path] = {"size": st.st_size, "skipped": "baseline"}
            n += 1
    save_state(state)
    print(f"baselined {n} sessions")


def archive_all():
    """Save full copies and token counts of every transcript before anything else.

    It runs for every session, including the routine and unfinished ones this
    script skips. A failure is reported on stderr and never blocks extraction,
    and stdout stays the JSON list the sweeper reads.
    """
    import subprocess
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "session-archive.py")
    try:
        done = subprocess.run([sys.executable, "-I", script, "run"], capture_output=True, text=True, timeout=1500)
        print(f"session-archive exit={done.returncode} {done.stdout.strip()} {done.stderr.strip()[-500:]}", file=sys.stderr)
    except Exception as error:
        print(f"session-archive failed: {error}", file=sys.stderr)


if __name__ == "__main__":
    args = sys.argv[1:]
    with state_lock():
        if not args or args[0] == "extract":
            archive_all()
            min_idle = int(args[args.index("--min-idle") + 1]) if "--min-idle" in args else 45
            since = args[args.index("--since") + 1] if "--since" in args else None
            cmd_extract(min_idle, since)
        elif args[0] == "noted" and len(args) == 3:
            cmd_noted(args[1], args[2])
        elif args[0] == "baseline":
            cmd_baseline()
        else:
            print(__doc__)
            sys.exit(2)
