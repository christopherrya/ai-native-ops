#!/usr/bin/python3 -I
"""Keep every Claude Code and Codex transcript in the vault, with a token ledger.

Usage:
  session-archive.py run
      Copy every transcript that is new or has changed into sessions/archive/
      (complete files, tool output included, compressed). Record the token usage
      of every model response in sessions/archive/usage.sqlite, then rewrite the
      readable ledgers in sessions/usage/. Prints one JSON summary line.
  session-archive.py ledger
      Rewrite sessions/usage/ from usage.sqlite without copying anything.

Nothing here depends on the session being finished, typed by you, or still on
disk next run: routine sessions and subagent transcripts are archived too, and a
copy is never removed when Claude Code or Codex deletes its original.

The archive holds raw transcripts, so it can contain secrets. It is git-ignored
and stays on this computer. The ledgers in sessions/usage/ hold only counts.

Token counts are per model response. Claude Code writes one log line per content
block, each repeating the same usage, and resumed sessions copy old lines into a
new file, so every response is counted once, keyed on message id and request id.
Days are UTC.
"""
import csv
import fcntl
import glob
import gzip
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from contextlib import contextmanager

VAULT = os.environ.get("KB_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARCHIVE = os.path.join(VAULT, "sessions", "archive")
USAGE = os.path.join(VAULT, "sessions", "usage")
CLAUDE_PROJECTS = os.path.expanduser("~/.claude/projects")
CODEX_ROOTS = [os.path.expanduser("~/.codex/sessions"), os.path.expanduser("~/.codex/archived_sessions")]
ZSTD = shutil.which("zstd") or "/opt/homebrew/bin/zstd"

SCHEMA = """
CREATE TABLE IF NOT EXISTS files (
  source TEXT PRIMARY KEY, harness TEXT, archive TEXT, size INTEGER, mtime REAL,
  session TEXT, project TEXT, archived_at TEXT);
CREATE TABLE IF NOT EXISTS responses (
  key TEXT PRIMARY KEY, harness TEXT, source TEXT, session TEXT, project TEXT,
  ts TEXT, day TEXT, model TEXT,
  input INTEGER, output INTEGER, cache_read INTEGER,
  cache_write_5m INTEGER, cache_write_1h INTEGER);
CREATE INDEX IF NOT EXISTS responses_day ON responses(day);
CREATE INDEX IF NOT EXISTS responses_session ON responses(session);
"""


def project_of(cwd):
    if not cwd:
        return "unknown"
    cwd = cwd.rstrip("/")
    return os.path.basename(cwd).replace("_", "-") or "unknown"


def sources():
    """Yield (source path, harness, path inside the archive)."""
    for f in glob.glob(os.path.join(CLAUDE_PROJECTS, "**", "*.jsonl"), recursive=True):
        yield f, "claude", os.path.join("claude", os.path.relpath(f, CLAUDE_PROJECTS) + ".gz")
    for root in CODEX_ROOTS:
        label = os.path.basename(root)
        for f in glob.glob(os.path.join(root, "**", "*.jsonl*"), recursive=True):
            if not f.endswith((".jsonl", ".jsonl.zst")):
                continue
            rel = os.path.relpath(f, root)
            yield f, "codex", os.path.join("codex", label, rel if f.endswith(".zst") else rel + ".gz")


def copy_in(source, dest):
    """Write the archive copy next to its final name, then swap it in."""
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(dest), prefix=".part-")
    try:
        with open(source, "rb") as src, os.fdopen(fd, "wb") as raw:
            if dest.endswith(".gz"):
                with gzip.GzipFile(fileobj=raw, mode="wb", compresslevel=6, mtime=0) as out:
                    shutil.copyfileobj(src, out, 1 << 20)
            else:
                shutil.copyfileobj(src, raw, 1 << 20)
        os.replace(tmp, dest)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def read_lines(path):
    """Lines of a transcript: plain, .gz or .zst."""
    if path.endswith(".zst"):
        proc = subprocess.run([ZSTD, "-dc", path], capture_output=True)
        if proc.returncode != 0:
            raise OSError(f"zstd could not read {path}")
        yield from proc.stdout.decode("utf-8", "replace").splitlines()
    elif path.endswith(".gz"):
        with gzip.open(path, "rt", encoding="utf-8", errors="replace") as stream:
            yield from stream
    else:
        with open(path, encoding="utf-8", errors="replace") as stream:
            yield from stream


def claude_usage(lines, fallback_session):
    """(meta, rows). One row per (message id, request id)."""
    meta, rows, seen = {"session": fallback_session, "cwd": None}, [], set()
    for line in lines:
        if '"cwd"' not in line and '"usage"' not in line:
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if not isinstance(d, dict):
            continue
        if d.get("cwd") and not meta["cwd"]:
            meta["cwd"] = d["cwd"]
        message = d.get("message")
        usage = message.get("usage") if isinstance(message, dict) else None
        if not isinstance(usage, dict) or not d.get("timestamp") or not message.get("id"):
            continue
        key = f"claude:{message['id']}:{d.get('requestId') or ''}"
        if key in seen:
            continue
        seen.add(key)
        split = usage.get("cache_creation") or {}
        if split:
            w5, w1 = split.get("ephemeral_5m_input_tokens") or 0, split.get("ephemeral_1h_input_tokens") or 0
        else:
            w5, w1 = usage.get("cache_creation_input_tokens") or 0, 0
        rows.append((key, d["timestamp"], message.get("model") or "unknown",
                     usage.get("input_tokens") or 0, usage.get("output_tokens") or 0,
                     usage.get("cache_read_input_tokens") or 0, w5, w1))
    return meta, rows


def codex_usage(lines, fallback_session):
    """(meta, rows). Codex input_tokens includes cached tokens, so they are split apart here."""
    meta, model = {"session": fallback_session, "cwd": None}, None
    records, counts, seen = [], [], set()
    for line in lines:
        if not any(tag in line for tag in ('"session_meta"', '"turn_context"', '"token_usage_record"', '"token_count"', '"model"')):
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if not isinstance(d, dict):
            continue
        p = d.get("payload") if isinstance(d.get("payload"), dict) else {}
        if d.get("type") == "session_meta":
            meta["cwd"] = meta["cwd"] or p.get("cwd")
            meta["session"] = p.get("id") or p.get("session_id") or meta["session"]
        if p.get("model") and (model is None or d.get("type") == "turn_context"):
            model = p["model"]
        if d.get("type") == "token_usage_record" and isinstance(p.get("usage"), dict):
            rid = p.get("response_id") or f"{fallback_session}:{len(records)}"
            if rid not in seen:
                seen.add(rid)
                records.append((f"codex:{rid}", d.get("timestamp"), model, p["usage"]))
        elif p.get("type") == "token_count" or d.get("type") == "token_count":
            info = p.get("info") if isinstance(p.get("info"), dict) else {}
            if info.get("last_token_usage"):
                counts.append((d.get("timestamp"), model, info["last_token_usage"], info.get("total_token_usage")))
    if not records:
        # Older Codex logs carry only running totals; a repeated total is the same response.
        previous = None
        for ts, m, last, total in counts:
            if total == previous:
                continue
            previous = total
            records.append((f"codex:{meta['session']}:{len(records)}", ts, m, last))
    rows = []
    for key, ts, m, usage in records:
        if not ts:
            continue
        cached = usage.get("cached_input_tokens") or 0
        rows.append((key, ts, m or "unknown", max((usage.get("input_tokens") or 0) - cached, 0),
                     usage.get("output_tokens") or 0, cached, usage.get("cache_write_input_tokens") or 0, 0))
    return meta, rows


def session_of(source):
    """Session id from the file name; a subagent file belongs to its parent session."""
    if os.path.basename(os.path.dirname(source)) == "subagents":
        return os.path.basename(os.path.dirname(os.path.dirname(source)))
    return os.path.basename(source).split(".jsonl")[0]


def record_usage(db, source, harness, archive_path):
    parse = claude_usage if harness == "claude" else codex_usage
    meta, rows = parse(read_lines(archive_path), session_of(source))
    project = project_of(meta.get("cwd"))
    db.executemany(
        "INSERT OR IGNORE INTO responses VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        [(key, harness, source, meta["session"], project, ts, ts[:10], model, i, o, cr, w5, w1)
         for key, ts, model, i, o, cr, w5, w1 in rows])
    return meta["session"], project


LEDGER_COLUMNS = ["responses", "input", "output", "cache_read", "cache_write_5m", "cache_write_1h", "total"]
SUMS = ("COUNT(*), SUM(input), SUM(output), SUM(cache_read), SUM(cache_write_5m), SUM(cache_write_1h), "
        "SUM(input + output + cache_read + cache_write_5m + cache_write_1h)")


def write_csv(path, header, rows):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".part-")
    with os.fdopen(fd, "w", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(header)
        writer.writerows(rows)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def write_ledgers(db):
    write_csv(os.path.join(USAGE, "daily.csv"), ["day", "harness", "model"] + LEDGER_COLUMNS,
              db.execute(f"SELECT day, harness, model, {SUMS} FROM responses GROUP BY 1,2,3 ORDER BY 1,2,3"))
    write_csv(os.path.join(USAGE, "sessions.csv"),
              ["session", "harness", "project", "model", "first_response", "last_response"] + LEDGER_COLUMNS,
              db.execute(f"SELECT session, harness, project, model, MIN(ts), MAX(ts), {SUMS} FROM responses "
                         "GROUP BY 1,2,3,4 ORDER BY MIN(ts), 1, 4"))


@contextmanager
def archive_lock():
    os.makedirs(ARCHIVE, exist_ok=True)
    with open(os.path.join(ARCHIVE, ".lock"), "a") as stream:
        fcntl.flock(stream, fcntl.LOCK_EX)
        yield


def open_db():
    os.makedirs(ARCHIVE, exist_ok=True)
    db = sqlite3.connect(os.path.join(ARCHIVE, "usage.sqlite"))
    db.executescript(SCHEMA)
    return db


def cmd_run():
    db = open_db()
    known = {source: (size, mtime) for source, size, mtime in db.execute("SELECT source, size, mtime FROM files")}
    copied, errors, on_disk = 0, [], set()
    for source, harness, rel in sources():
        try:
            st = os.stat(source)
        except OSError:
            continue
        on_disk.add(source)
        if known.get(source) == (st.st_size, st.st_mtime):
            continue
        dest = os.path.join(ARCHIVE, rel)
        try:
            copy_in(source, dest)
            session, project = record_usage(db, source, harness, dest)
        except Exception as error:  # one unreadable file must not stop the rest
            errors.append(f"{source}: {error}")
            continue
        db.execute("INSERT OR REPLACE INTO files VALUES (?,?,?,?,?,?,?,datetime('now'))",
                   (source, harness, rel, st.st_size, st.st_mtime, session, project))
        copied += 1
        if copied % 200 == 0:
            db.commit()
    db.commit()
    write_ledgers(db)
    archived = [row[0] for row in db.execute("SELECT source FROM files")]
    responses = db.execute("SELECT COUNT(*) FROM responses").fetchone()[0]
    print(json.dumps({"copied": copied, "archived": len(archived), "on_disk": len(on_disk),
                      "kept_after_source_deleted": sum(1 for s in archived if s not in on_disk),
                      "responses": responses, "errors": errors[:20], "error_count": len(errors)}))
    return 1 if errors else 0


def cmd_ledger():
    write_ledgers(open_db())
    print("ok")
    return 0


if __name__ == "__main__":
    args = sys.argv[1:]
    with archive_lock():
        if not args or args[0] == "run":
            sys.exit(cmd_run())
        elif args[0] == "ledger":
            sys.exit(cmd_ledger())
        else:
            print(__doc__)
            sys.exit(2)
