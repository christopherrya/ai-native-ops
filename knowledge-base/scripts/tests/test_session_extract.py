import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('extract', Path(__file__).parents[1] / 'session-extract.py')
ex = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ex)

class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / 'sessions').mkdir()
        self.source = self.root / 'source.jsonl'
        self.source.write_text('{}\n')
        self.patchers = [patch.object(ex, 'VAULT', str(self.root)), patch.object(ex, 'RAW', str(self.root / 'sessions/raw')), patch.object(ex, 'STATE', str(self.root / 'sessions/raw/.state.json'))]
        for p in self.patchers: p.start(); self.addCleanup(p.stop)

    def extract(self):
        with patch.object(ex, 'candidates', return_value=[(str(self.source), 'claude')]), patch.object(ex, 'routine_openings', return_value=[]), patch.object(ex, 'parse_claude', return_value=({'session_id':'same', 'started':'2026-10-27T10:00:00Z'}, [('user','real work')])), contextlib.redirect_stdout(io.StringIO()) as out:
            ex.cmd_extract(0, None)
        return json.loads(out.getvalue())

    def test_interrupted_work_returns_again_until_acknowledged(self):
        first = self.extract()
        self.assertEqual(first, self.extract())
        note = self.root / 'sessions/note.md'; note.write_text('saved')
        with contextlib.redirect_stdout(io.StringIO()): ex.cmd_noted(str(self.source), 'sessions/note.md')
        self.assertEqual([], self.extract())

    def test_legacy_unacknowledged_work_is_not_lost(self):
        self.extract()
        state=ex.load_state()
        state[str(self.source)].pop('pending')
        ex.save_state(state)
        self.assertEqual(1,len(self.extract()))
        self.assertTrue(ex.load_state()[str(self.source)]['pending'])

    def test_shared_metadata_id_cannot_acknowledge_two_sources(self):
        ex.save_state({'a':{'session':'same'}, 'b':{'session':'same'}})
        with self.assertRaises(ValueError): ex.cmd_noted('same', 'sessions/note.md')
        self.assertNotIn('noted', ex.load_state()['a'])

    def test_missing_note_cannot_clear_pending(self):
        self.extract()
        with self.assertRaises(ValueError): ex.cmd_noted(str(self.source), 'sessions/missing.md')
        self.assertTrue(ex.load_state()[str(self.source)]['pending'])

    def test_first_metadata_preserves_session_start(self):
        records = [{'type':'session_meta', 'payload':{'id':'a','timestamp':'2026-10-27T10:00:00Z'}}, {'type':'session_meta','payload':{'id':'a','timestamp':'2026-10-28T10:00:00Z'}}]
        self.source.write_text('\n'.join(map(json.dumps,records)))
        meta,_ = ex.parse_codex(str(self.source))
        self.assertEqual('2026-10-27T10:00:00Z',meta['started'])

    def test_atomic_state_is_valid_and_preserves_unrelated_sources(self):
        ex.save_state({'unrelated': {'noted':'existing.md'}})
        self.extract()
        self.assertEqual('existing.md', ex.load_state()['unrelated']['noted'])
        self.assertFalse(list((self.root/'sessions/raw').glob('.state-*.json')))

    def test_claude_counts_only_person_typed_user_messages(self):
        records = [
            {'type':'user','sessionId':'a','message':{'content':'real request'}},
            {'type':'user','sessionId':'a','sourceToolAssistantUUID':'tool','toolUseResult':{'ok':True},'message':{'content':''}},
            {'type':'user','sessionId':'a','isMeta':True,'message':{'content':'Base directory for this skill: /tmp/skill'}},
            {'type':'assistant','sessionId':'a','message':{'content':'done'}},
        ]
        self.source.write_text('\n'.join(map(json.dumps, records)))
        _, turns = ex.parse_claude(str(self.source))
        self.assertEqual([('user','real request'), ('assistant','done')], turns)

    def test_codex_ignores_environment_resume_blocks(self):
        records = [
            {'type':'session_meta','payload':{'id':'a'}},
            {'type':'response_item','payload':{'type':'message','role':'user','content':[{'type':'input_text','text':'<environment_context>resume</environment_context>'}]}},
            {'type':'response_item','payload':{'type':'message','role':'user','content':[{'type':'input_text','text':'real request'}]}},
        ]
        self.source.write_text('\n'.join(map(json.dumps, records)))
        _, turns = ex.parse_codex(str(self.source))
        self.assertEqual([('user','real request')], turns)

    def test_routine_detection_checks_wrapped_and_later_user_turns(self):
        turns = [('user','AGENTS instructions'), ('user','<system-reminder>x</system-reminder>\n<scheduled-task id="1">run</scheduled-task>')]
        self.assertTrue(ex.is_routine({}, turns, []))
        self.assertTrue(ex.is_routine({}, [('user', ex.CODEX_REVIEWER + ' assessing')], []))

    def test_raw_filename_is_source_specific(self):
        second = self.root / 'second.jsonl'; second.write_text('{}\n')
        meta = {'session_id':'same-session','started':'2026-10-27T10:00:00Z'}
        a = ex.write_raw(meta, [('user','one')], str(self.source))[0]
        b = ex.write_raw(meta, [('user','two')], str(second))[0]
        self.assertNotEqual(a, b)

if __name__ == '__main__': unittest.main()
