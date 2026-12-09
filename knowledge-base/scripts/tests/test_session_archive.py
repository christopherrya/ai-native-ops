import contextlib
import csv
import gzip
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('archive', Path(__file__).parents[1] / 'session-archive.py')
ar = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ar)


def claude_line(mid, rid, usage, ts='2026-12-01T10:00:00.000Z', model='claude-opus-5-5'):
    return json.dumps({'type': 'assistant', 'timestamp': ts, 'requestId': rid, 'sessionId': 's1',
                       'cwd': '/Users/x/code/my-app',
                       'message': {'id': mid, 'model': model, 'usage': usage}})


USAGE_A = {'input_tokens': 10, 'output_tokens': 20, 'cache_read_input_tokens': 300,
           'cache_creation_input_tokens': 45,
           'cache_creation': {'ephemeral_5m_input_tokens': 5, 'ephemeral_1h_input_tokens': 40}}


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.claude = self.root / 'claude-projects'
        self.codex = self.root / 'codex-sessions'
        (self.claude / 'proj').mkdir(parents=True)
        self.codex.mkdir()
        for name, value in [('VAULT', str(self.root / 'vault')), ('ARCHIVE', str(self.root / 'vault/sessions/archive')),
                            ('USAGE', str(self.root / 'vault/sessions/usage')), ('CLAUDE_PROJECTS', str(self.claude)),
                            ('CODEX_ROOTS', [str(self.codex)])]:
            p = patch.object(ar, name, value); p.start(); self.addCleanup(p.stop)

    def run_archive(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            code = ar.cmd_run()
        return code, json.loads(out.getvalue())

    def daily(self):
        with open(self.root / 'vault/sessions/usage/daily.csv') as stream:
            return list(csv.DictReader(stream))

    def test_repeated_log_lines_count_once_with_cache_split(self):
        (self.claude / 'proj/s1.jsonl').write_text('\n'.join([
            claude_line('m1', 'r1', USAGE_A), claude_line('m1', 'r1', USAGE_A), claude_line('m1', 'r1', USAGE_A),
            claude_line('m2', 'r2', {'input_tokens': 1, 'output_tokens': 2, 'cache_creation_input_tokens': 7}),
        ]) + '\n')
        code, summary = self.run_archive()
        self.assertEqual((0, 1, 2), (code, summary['copied'], summary['responses']))
        row = self.daily()[0]
        self.assertEqual(['2', '11', '22', '300', '12', '40', '385'],
                         [row[c] for c in ar.LEDGER_COLUMNS])

    def test_archive_is_a_complete_copy_and_survives_source_deletion(self):
        source = self.claude / 'proj/s1.jsonl'
        body = claude_line('m1', 'r1', USAGE_A) + '\n' + json.dumps({'type': 'user', 'toolUseResult': 'tool output'}) + '\n'
        source.write_text(body)
        self.run_archive()
        copy = self.root / 'vault/sessions/archive/claude/proj/s1.jsonl.gz'
        self.assertEqual(body, gzip.open(copy, 'rt').read())
        source.unlink()
        code, summary = self.run_archive()
        self.assertEqual((0, 0, 1, 1), (code, summary['copied'], summary['archived'], summary['kept_after_source_deleted']))
        self.assertTrue(copy.exists())
        self.assertEqual('375', self.daily()[0]['total'])

    def test_grown_and_resumed_sessions_do_not_double_count(self):
        source = self.claude / 'proj/s1.jsonl'
        source.write_text(claude_line('m1', 'r1', USAGE_A) + '\n')
        self.run_archive()
        source.write_text(claude_line('m1', 'r1', USAGE_A) + '\n' + claude_line('m2', 'r2', USAGE_A) + '\n')
        (self.claude / 'proj/s2.jsonl').write_text(claude_line('m1', 'r1', USAGE_A) + '\n')
        _, summary = self.run_archive()
        self.assertEqual((2, 2), (summary['copied'], summary['responses']))
        self.assertEqual(['2'], [r['responses'] for r in self.daily()])

    def test_unchanged_files_are_not_copied_again(self):
        (self.claude / 'proj/s1.jsonl').write_text(claude_line('m1', 'r1', USAGE_A) + '\n')
        self.run_archive()
        self.assertEqual(0, self.run_archive()[1]['copied'])

    def test_subagent_usage_rolls_up_to_parent_session(self):
        sub = self.claude / 'proj/parent-id/subagents'
        sub.mkdir(parents=True)
        (sub / 'agent-a1.jsonl').write_text(claude_line('m9', 'r9', USAGE_A) + '\n')
        self.run_archive()
        with open(self.root / 'vault/sessions/usage/sessions.csv') as stream:
            rows = list(csv.DictReader(stream))
        self.assertEqual([('parent-id', 'my-app')], [(r['session'], r['project']) for r in rows])

    def test_codex_cached_input_is_split_from_input(self):
        day = self.codex / '2026/12/01'
        day.mkdir(parents=True)
        record = {'timestamp': '2026-12-01T11:00:00Z', 'type': 'token_usage_record',
                  'payload': {'response_id': 'resp1', 'usage': {'input_tokens': 100, 'cached_input_tokens': 80,
                                                                 'cache_write_input_tokens': 3, 'output_tokens': 9}}}
        (day / 'rollout-1.jsonl').write_text('\n'.join([
            json.dumps({'timestamp': '2026-12-01T10:59:00Z', 'type': 'session_meta', 'payload': {'id': 'cx1', 'cwd': '/w/data-tools'}}),
            json.dumps({'timestamp': '2026-12-01T10:59:01Z', 'type': 'turn_context', 'payload': {'model': 'gpt-6.1-sol'}}),
            json.dumps(record), json.dumps(record)]) + '\n')
        self.run_archive()
        row = self.daily()[0]
        self.assertEqual(('codex', 'gpt-6.1-sol', '1', '20', '9', '80', '3'),
                         (row['harness'], row['model'], row['responses'], row['input'], row['output'],
                          row['cache_read'], row['cache_write_5m']))


if __name__ == '__main__':
    unittest.main()
