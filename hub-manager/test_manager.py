import hashlib
import io
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import manager as m


def package(tag, bad=False):
    name = "DCCExpressHub-" + tag + "-linux-arm64"
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as archive:
        for path in ["desktop/DCCExpressHub.Net/DCCExpressHub.Net", "web-ui/dist/index.html"]:
            archive.addfile(tarfile.TarInfo(name + "/" + path))
        if bad:
            archive.addfile(tarfile.TarInfo(name + "/../escape"))
    return name + ".tar.gz", buf.getvalue()


class ManagerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        base = self.home / ".local/share/dccexpress-manager"
        base.mkdir(parents=True)
        self.active = self.enabled = False
        for mocked in [patch.object(m, "BASE", base), patch.object(m, "UNIT_FILE", self.home / m.UNIT),
                       patch.object(m, "ctl", self.systemctl), patch.object(m.Path, "home", return_value=self.home)]:
            mocked.start()
            self.addCleanup(mocked.stop)

    def systemctl(self, cmd, *args, **kwargs):
        if cmd == "show":
            if not m.UNIT_FILE.exists():
                return ""
            return m.UNIT_FILE.read_text().split("WorkingDirectory=")[1].splitlines()[0].replace("%h", str(self.home))
        if cmd == "is-active":
            return "active" if self.active else "inactive"
        if cmd == "is-enabled":
            return "enabled" if self.enabled else "disabled"
        if cmd in ("start", "restart", "stop"):
            self.active = cmd != "stop"
        if cmd in ("enable", "disable"):
            self.enabled = cmd == "enable"

    def install(self, tag):
        name, data = package(tag)
        with patch.object(m, "release", return_value=(name, "mock", hashlib.sha256(data).hexdigest())), \
             patch.object(m.urllib.request, "urlopen", return_value=io.BytesIO(data)):
            return m.action(dict(action="install", release=tag, config=m.public(m.read_config(m.folder()))))

    def test_roundtrip(self):
        first = self.install("alpha15")
        self.assertTrue(first["enabled"])
        root = m.folder()
        values = m.read_config(root)
        values["Extra"] = "a b ' c"
        m.write_config(root, values)
        config = dict(first["config"], protocol="z21", host="192.168.1.100", port=21105)
        self.assertTrue(m.action(dict(action="apply", config=config))["running"])
        with self.assertRaisesRegex(m.Problem, "stopFirst"):
            self.install("alpha16")
        m.action(dict(action="stop"))
        latest = self.install("alpha16")
        self.assertEqual(latest["config"]["host"], config["host"])
        self.assertEqual(latest["config"]["workspace"], first["config"]["workspace"])
        self.assertEqual(m.read_config(m.folder())["Extra"], values["Extra"])
        self.assertTrue(latest["previous"])
        self.assertEqual(m.action(dict(action="rollback"))["version"], first["version"])
        self.assertEqual(m.action(dict(action="rollback"))["version"], latest["version"])

    def test_invalid(self):
        for ref in ["https://example.com/payload", "../tmp", "a;echo"]:
            with self.assertRaises(m.Problem):
                m.release(ref)
        for override in [dict(http=8080), dict(host="$(echo)"), dict(protocol="serial", host="/etc/passwd")]:
            with self.assertRaises(m.Problem):
                m.configure({}, dict(m.public({}), **override))
        name, data = package("alpha15", True)
        for digest in ["0"*64, hashlib.sha256(data).hexdigest()]:
            with self.assertRaises(m.Problem):
                m.unpack(io.BytesIO(data), self.home, name, digest)
        self.assertFalse((self.home / "escape").exists())

    def test_protocols(self):
        for protocol, (_, port, default) in m.PROFILES.items():
            settings = dict(m.public({}), protocol=protocol, host="localhost" if port else "/dev/ttyUSB0", port=default)
            self.assertEqual(m.public(m.configure({}, settings))["protocol"], protocol)


if __name__ == "__main__":
    unittest.main()
