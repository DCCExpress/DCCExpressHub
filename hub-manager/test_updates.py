import hashlib
import json
import tempfile
import unittest
from urllib.error import HTTPError, URLError
from pathlib import Path
from unittest.mock import patch, Mock

import supervisor
import updates


class UpdatesTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.repo = Path(__file__).resolve().parents[1]
        self.script = (self.repo / "install-manager.sh").read_bytes()
        self.manifest = (self.repo / "hub-manager/manifest.json").read_bytes()

    def test_select_latest_numbered_manager_tag(self):
        names = ["alpha16", "v2.0.0", "manager-v12.9.9", "manager-v12.10.0",
                 "manager-v13.0.0-rc", "manager-v13.0.0/subdir"]
        tags = [dict(ref="refs/tags/" + name, object=dict(type="commit", sha="a"*40)) for name in names]
        with patch.object(updates, "fetch", return_value=json.dumps(tags)):
            self.assertEqual(updates.latest(), ("12.10.0", "a"*40))

    @patch.object(updates.time, "sleep")
    def test_retry_success_without_fallback(self, sleep):
        refs = [{"ref": "refs/tags/manager-v12.0.0", "object": {"type": "commit", "sha": "a"*40}}]
        with patch.object(updates, "download", side_effect=[URLError(TimeoutError()), json.dumps(refs)]) as get:
            self.assertEqual(updates.latest(), ("12.0.0", "a"*40))
            self.assertEqual(get.call_count, 2)
            self.assertEqual(*get.call_args_list)
            sleep.assert_called_once_with(1)

    @patch.object(updates.time, "sleep")
    def test_504_fallback_pagination_and_staging(self, sleep):
        errors = [HTTPError("url", 504, "Gateway Timeout", {}, None) for _ in range(2)]
        first = [{"name": "alpha16", "commit": {"sha": "a"*40}}] * 100
        version = updates.VERSION
        second = [{"name": "manager-v" + version, "commit": {"sha": "b"*40}},
                  {"name": "manager-v99.0.0-rc", "commit": {"sha": "c"*40}},
                  {"name": "manager-v98.0.0", "commit": {"sha": "bad"}}]
        responses = errors + [json.dumps(first), json.dumps(second), self.manifest, self.script]
        with patch.object(updates, "VERSION", "0.0.1"), patch.object(updates, "download", side_effect=responses) as get:
            self.assertEqual(updates.stage(self.base, version), version)
            urls = [call.args[0] for call in get.call_args_list]
            self.assertEqual(urls[:2], [updates.API + "/git/matching-refs/tags/manager-v"]*2)
            self.assertEqual(urls[2:4], [updates.API + "/tags?per_page=100&page=" + str(i) for i in (1, 2)])
            self.assertIn("/" + "b"*40 + "/", urls[-1])
            sleep.assert_called_once_with(1)

    @patch.object(updates.time, "sleep")
    def test_unavailable_is_bounded(self, sleep):
        with patch.object(updates, "download", side_effect=TimeoutError()) as get:
            with self.assertRaises(updates.TemporaryFailure):
                updates.stage(self.base, "12.0.0")
            self.assertEqual(get.call_count, 4)
            self.assertEqual(sleep.call_count, 2)
            self.assertFalse(any(self.base.iterdir()))

    @patch.object(updates.time, "sleep")
    def test_no_retry_for_rate_limits_or_invalid_data(self, sleep):
        for error in (HTTPError("url", 429, "Limit", {}, None), HTTPError("url", 503, "Busy", {"Retry-After":"60"}, None),
                      HTTPError("url", 403, "Forbidden", {}, None), ValueError("Invalid source")):
            with patch.object(updates, "download", side_effect=error) as get:
                with self.assertRaises(type(error)):
                    updates.latest()
                get.assert_called_once()
        sleep.assert_not_called()

    def test_real_installer_staging(self):
        version = updates.VERSION
        self.assertEqual(hashlib.sha256(self.script).hexdigest(), json.loads(self.manifest)["sha256"])
        with patch.object(updates, "VERSION", "0.0.1"), \
             patch.object(updates, "latest", return_value=(version, "a"*40)), \
             patch.object(updates, "fetch", side_effect=[self.manifest, self.script]):
            self.assertEqual(updates.stage(self.base, version), version)
        pending = supervisor.build_dir(self.base / "manager-pending")
        self.assertEqual(sorted(x.name for x in pending.iterdir()), sorted(updates.FILES))
        self.assertFalse((pending / "supervisor.py").exists())
        self.assertFalse((pending / "token").exists())
        for name in ["manager.py", "updates.py"]:
            self.assertEqual((pending / name).read_bytes(), (self.repo / "hub-manager" / name).read_bytes())

    def test_corruption_and_wrong_target(self):
        with patch.object(updates, "latest", return_value=(updates.VERSION, "b"*40)):
            with self.assertRaises(ValueError):
                updates.stage(self.base, updates.VERSION)
            with patch.object(updates, "VERSION", "0.0.1"), \
                 patch.object(updates, "fetch", side_effect=[self.manifest, self.script+b"bad"]):
                with self.assertRaisesRegex(ValueError, "checksum"):
                    updates.stage(self.base, json.loads(self.manifest)["version"])
        self.assertFalse(any(self.base.iterdir()))

    def test_failed_probe_relaunches_previous(self):
        current = self.base / "manager-current"
        pending = self.base / "manager-pending"
        current.write_text("manager-old")
        pending.write_text("manager-new")
        (self.base / "manager-new").mkdir()
        (self.base / "manager-new/version.json").write_text('{"version":"2.0.0"}')
        broken = Mock()
        broken.poll.return_value = None
        previous = Mock()
        with patch.object(supervisor, "launch", side_effect=[broken, previous]) as launch, \
             patch.object(supervisor, "ready", return_value=False):
            self.assertIs(supervisor.switch(current, pending), previous)
            launch.assert_called_with(current)
            broken.kill.assert_called_once()
        self.assertEqual(current.read_text(), "manager-old")
        self.assertFalse(pending.exists())


if __name__ == "__main__":
    unittest.main()
