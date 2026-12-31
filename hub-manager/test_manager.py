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
        self.model = self.home / "model"
        base = self.home / ".local/share/dccexpress-manager"
        base.mkdir(parents=True)
        self.active = self.enabled = False
        for mocked in [patch.object(m, "BASE", base), patch.object(m, "UNIT_FILE", self.home / m.UNIT),
                       patch.object(m, "DEVICE_MODEL", self.model),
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

    def local(self, version="0.1.0-alpha.16", machine=183, marker=b"", extra=None):
        root = f"DCCExpressHub-{version}-linux-arm64"
        buf = io.BytesIO()
        files = {
            "desktop/DCCExpressHub.Net/DCCExpressHub.Net":
                b"\x7fELF\x02\x01" + bytes(12) + machine.to_bytes(2, "little") + marker,
            "web-ui/dist/index.html": b"Hub",
            "web-ui/dist/version.json": m.json.dumps({"version": version}).encode(),
            "VERSION": version.encode(),
        }
        with tarfile.open(fileobj=buf, mode="w:gz") as archive:
            for path, data in (files | (extra or {})).items():
                item = tarfile.TarInfo(root + "/" + path)
                item.size = len(data)
                archive.addfile(item, io.BytesIO(data))
        return buf.getvalue(), dict(name=root + ".tar.gz", sha256=hashlib.sha256(buf.getvalue()).hexdigest(),
                                    config=m.public(m.read_config(m.folder())))

    @patch.object(m, "ARCH", "arm64")
    def test_local_pi_update_rollback_and_official_release(self):
        self.model.write_bytes(b"Raspberry Pi 3 Model B")
        previous = self.install("0.1.0-alpha.15")
        data, info = self.local()
        info["config"]["http"] = "5176"
        result = m.upload_package(io.BytesIO(data), len(data), info)
        self.assertIn("-local-", result["version"])
        self.assertFalse(result["running"])
        self.assertEqual(result["config"]["http"], "5176")
        self.assertIn("DCCEXPRESS_PI_SHUTDOWN=1", m.UNIT_FILE.read_text())
        self.assertEqual(m.action({"action": "rollback"})["version"], previous["version"])
        self.assertEqual(m.upload_package(io.BytesIO(data), len(data), info)["version"], result["version"])
        data, info = self.local(marker=b"second")
        self.assertNotEqual(m.upload_package(io.BytesIO(data), len(data), info)["version"], result["version"])
        self.assertEqual(self.install("0.1.0-alpha.16")["version"], info["name"][:-7])

    @patch.object(m, "ARCH", "arm64")
    def test_local_rejects_bad_packages_and_busy_hub(self):
        original = self.install("0.1.0-alpha.15")
        for data, info in (self.local(machine=62), self.local(extra={"VERSION": b"wrong"}),
                           self.local(extra={"../escape": b"x"}), self.local(extra={str(m.ENV): b"env"})):
            with self.assertRaises(m.Problem):
                m.upload_package(io.BytesIO(data), len(data), info)
        data, info = self.local()
        for length, overrides in [(len(data), {"sha256": "0"*64}), (len(data)+1, {}),
                                  (m.MAX_PACKAGE+1, {}), (len(data), {"name": "../x.tar.gz"})]:
            with self.assertRaises(m.Problem):
                m.upload_package(io.BytesIO(data), length, info | overrides)
        self.active = True
        with self.assertRaisesRegex(m.Problem, "stopFirst"):
            m.upload_package(io.BytesIO(data), len(data), info)
        self.assertEqual(m.folder().name, original["version"])
        self.assertEqual(len(list((m.BASE / "versions").iterdir())), 1)

    @patch.object(m, "ARCH", "arm64")
    def test_local_downgrade_confirmation(self):
        data, info = self.local()
        m.upload_package(io.BytesIO(data), len(data), info)
        data, info = self.local("0.1.0-alpha.15")
        with self.assertRaises(m.Downgrade) as prompt:
            m.upload_package(io.BytesIO(data), len(data), info)
        info["confirm"] = prompt.exception.args[0]
        self.assertEqual(m.upload_package(io.BytesIO(data), len(data), info)["version"], info["confirm"])

    def test_performance(self):
        history = m.Performance(ticks_per_second=100)
        for i in range(1201):
            history.record(dict(sampled_at=i*3, cores=4, total=i*1200, idle=i*900, used=1, memory=4), i*3000)
        rows = history.snapshot(None)["history"]
        self.assertEqual(len(rows), 1200)
        self.assertEqual(rows[0], (3000, 25, 25, None, None, None, 1))
        self.assertEqual(history.snapshot(3597000)["history"], rows[-1:])
        self.assertEqual(history.snapshot(3600000)["history"], [])
        history.record({}, 7200000)
        self.assertEqual(history.snapshot(None)["history"], [(7200000, None, None, None, None, None, 1)])

    def test_cpu_capacity_and_tick_drift(self):
        history = m.Performance(ticks_per_second=100)
        def record(seconds, total, idle, ticks, cores=4):
            history.record(dict(sampled_at=seconds, cores=cores, total=total, idle=idle,
                                hub=dict(pid=42, start=10, ticks=ticks)), int(seconds*1000))
            state = history.snapshot(None)
            result = state.get("cpu"), state["hub"].get("cpu")
            self.assertEqual(result, state["history"][-1][1:5:3])
            return result
        self.assertEqual(record(0, 0, 0, 0), (None, None))
        # Old tick sum: 29/1173 = 2.47% system vs 40/1173 = 3.41% Hub.
        self.assertEqual(record(3, 1173, 1144, 40), (4.67, 3.33))
        self.assertEqual(record(5.5, 2173, 1894, 140), (25, 10))
        self.assertEqual(record(8.5, 3373, 3055, 180), (3.33, 3.33))
        self.assertEqual(record(11.5, 3973, 3505, 240, 2), (None, None))
        self.assertEqual(record(14.5, 4573, 3955, 300, 2), (25, 10))

    def test_hub_samples(self):
        with tempfile.TemporaryDirectory() as root, patch.object(m, "ctl", return_value="42") as command, \
                patch.object(m.os, "sysconf", create=True, side_effect={"SC_CLK_TCK":100,"SC_PAGE_SIZE":4096}.get):
            proc = Path(root)
            (proc / "42").mkdir()
            (proc / "uptime").write_text("110.1 12")
            stat = proc / "42/stat"
            stat.write_text("42 (Hub ) test) S " + "0 " * 10 + "70 30 0 0 0 0 19 0 1000 0 256")
            hub = m.hub_process(proc)
            self.assertEqual(hub, dict(pid=42, start=1000, ticks=100, threads=19, uptime=100, rss=1))
            history = m.Performance()
            for i, current in enumerate([hub, dict(hub, ticks=120), dict(hub, start=2000, ticks=150), {}]):
                history.record(dict(sampled_at=i*4, cores=1, total=i*400, hub=current), i*4000)
            self.assertEqual([p[4:] for p in history.snapshot(None)["history"]],
                             [(None, 1, 1), (5, 1, 0), (None, 1, 1), (None, None, 1)])
            stat.unlink()
            self.assertEqual(m.hub_process(proc), {})
            command.return_value = "0"
            self.assertTrue(m.hub_process(proc)["stopped"])

    def test_health(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root)
            self.assertNotIn("temperature", m.health(path, path))
            (path / "stat").write_text("cpu 10 5 5 70 10 0 0 0 8 1\n")
            (path / "meminfo").write_text("MemTotal: 100 kB\nMemAvailable: 45 kB\n")
            (path / "loadavg").write_text("0.12 0.10 0.08 1/100 103")
            (path / "uptime").write_text("123.45 88.33")
            zone = path / "thermal_zone0"
            zone.mkdir()
            (zone / "type").write_text("cpu-thermal\n")
            (zone / "temp").write_text("42500\n")
            result = m.health(path, path)
            self.assertEqual((result["total"], result["idle"]), (100, 80))
            self.assertEqual(result["used"], 55 * 1024)
            self.assertEqual(result["load"], [0.12, 0.1, 0.08])
            self.assertEqual(result["uptime"], 123)
            self.assertEqual(result["temperature"], 42.5)
            (zone / "temp").write_text("error")
            self.assertNotIn("temperature", m.health(path, path))

    def test_pi_shutdown_fresh_install_and_reselection(self):
        self.model.write_bytes(b"Raspberry Pi 3 Model B Plus Rev 1.3\0")
        flag = "Environment=DCCEXPRESS_PI_SHUTDOWN=1\n"
        self.install("0.1.0-alpha.16")
        unit = m.UNIT_FILE.read_text()
        self.assertIn("[Service]\nWorkingDirectory=", unit)
        self.assertIn(flag + "ExecStart=", unit)
        m.UNIT_FILE.write_text(unit.replace(flag, ""))  # Manager 1.0.5
        self.install("0.1.0-alpha.16")
        self.assertEqual(m.UNIT_FILE.read_text(), unit)
        self.assertFalse(self.active)
        self.assertFalse((m.BASE / "previous.service").exists())

    def test_pi_shutdown_upgrade_and_rollback(self):
        first = self.install("0.1.0-alpha.15")
        self.model.write_bytes(b"Raspberry Pi 5 Model B Rev 1.0\0")
        second = self.install("0.1.0-alpha.16")
        for expected in [second, first, second]:
            self.assertEqual(m.folder().name, expected["version"])
            self.assertEqual(m.UNIT_FILE.read_text().count("Environment=DCCEXPRESS_PI_SHUTDOWN=1\n"), 1)
            self.assertFalse(self.active)
            m.action(dict(action="rollback"))

    def test_pi_existing_service_migrates_only_on_request(self):
        info = self.install("0.1.0-alpha.16")
        old = m.UNIT_FILE.read_text()
        self.model.write_bytes(b"Raspberry Pi 4 Model B Rev 1.4\0")
        m.action(dict(action="status"))
        self.assertEqual(m.UNIT_FILE.read_text(), old)
        for command in ("start", "restart", "apply", "enable"):
            with self.subTest(command=command):
                m.UNIT_FILE.write_text(old)
                with patch.object(m, "ctl", wraps=self.systemctl) as ctl:
                    m.action(dict(action=command, config=info["config"]))
                    m.action(dict(action=command, config=info["config"]))
                    self.assertEqual(sum(call.args == ("daemon-reload",) for call in ctl.call_args_list), 1)
                self.assertEqual(m.UNIT_FILE.read_text().count("Environment=DCCEXPRESS_PI_SHUTDOWN=1\n"), 1)

    def test_pi_reload_failure_restores_unit_without_starting_hub(self):
        self.install("alpha16")
        old = m.UNIT_FILE.read_text()
        self.model.write_bytes(b"Raspberry Pi 5\0")
        def fail_reload(cmd, *args, **kwargs):
            if cmd == "daemon-reload" and m.UNIT_FILE.read_text() != old:
                raise OSError("reload failed")
            return self.systemctl(cmd, *args, **kwargs)
        with patch.object(m, "ctl", side_effect=fail_reload), self.assertRaisesRegex(OSError, "reload failed"):
            m.action(dict(action="start"))
        self.assertEqual(m.UNIT_FILE.read_text(), old)
        self.assertFalse(self.active)

    def test_shutdown_not_enabled_on_other_hosts_or_custom_units(self):
        self.install("alpha15")
        self.assertNotIn("DCCEXPRESS_PI_SHUTDOWN", m.UNIT_FILE.read_text())
        self.model.write_bytes(b"Other ARM64 board\0")
        self.install("alpha16")
        unit = m.UNIT_FILE.read_text()
        self.assertNotIn("DCCEXPRESS_PI_SHUTDOWN", unit)
        self.model.write_bytes(b"Raspberry Pi 5\0")
        manual = unit.replace(m.HUB_LAUNCH, "ExecStart=/bin/bash ./start-hub.sh --service")
        self.assertEqual(m.with_pi_shutdown(manual), manual)
        disabled = unit.replace(m.HUB_LAUNCH, "Environment=DCCEXPRESS_PI_SHUTDOWN=0\n" + m.HUB_LAUNCH)
        m.UNIT_FILE.write_text(disabled)
        m.action(dict(action="enable"))
        self.assertEqual(m.UNIT_FILE.read_text(), disabled)
        self.install("alpha17")
        self.assertIn("Environment=DCCEXPRESS_PI_SHUTDOWN=0\n", m.UNIT_FILE.read_text())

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

    def test_reselect_installed_release(self):
        first = self.install("alpha14")
        latest = self.install("alpha15")
        target = m.folder()
        self.install("alpha14")
        settings = dict(first["config"], host="10.0.0.9")
        with patch.object(m, "release", return_value=(latest["version"] + ".tar.gz", "mock", "")), \
             patch.object(m.urllib.request, "urlopen", side_effect=AssertionError("downloaded twice")):
            for _ in range(2):
                result = m.action(dict(action="install", release="alpha15", config=settings))
                self.assertEqual(m.folder(), target)
                self.assertEqual(result["config"]["host"], settings["host"])
                self.assertFalse(result["running"])
        self.assertEqual(m.action(dict(action="rollback"))["version"], first["version"])
        before = (target / m.ENV).read_bytes()
        with patch.object(m, "ctl", side_effect=lambda cmd, *args, **kw:
                          self.fail("reload failure") if cmd == "daemon-reload" else self.systemctl(cmd, *args, **kw)):
            with self.assertRaisesRegex(AssertionError, "reload failure"):
                self.install("alpha15")
        self.assertEqual((target / m.ENV).read_bytes(), before)
        self.assertEqual(m.action(dict(action="status"))["version"], first["version"])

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

    def test_compatible_hub_releases(self):
        def item(tag, version, arch="arm64", digest="sha256:" + "a"*64):
            return dict(tag_name=tag, prerelease=True, assets=[
                dict(name=f"DCCExpressHub-{version}-linux-{arch}.tar.gz", digest=digest)])
        rows = [item("alpha9", "0.1.0-alpha.9"), item("alpha15", "0.1.0-alpha.15"),
                item("other", "0.2.0", "x64"), item("beta1", "0.1.0-beta.1"),
                item("manager-v1.0.2", "1.0.2"), item("bad", "2.0.0", digest=None),
                dict(item("draft", "3.0.0"), draft=True), item("stable", "0.1.0")]
        import json
        with patch.object(m, "ARCH", "arm64"), patch.object(m.urllib.request, "urlopen",
                side_effect=[io.BytesIO(json.dumps(page).encode()) for page in [rows[:1]*100, rows[1:]]]):
            self.assertEqual([x["tag"] for x in m.hub_releases()], ["stable","beta1","alpha15","alpha9"])

    def test_downgrade_confirmation(self):
        with patch.object(m, "ARCH", "arm64"):
            self.install("0.1.0-alpha.15")
            with self.assertRaises(m.Downgrade):
                self.install("0.1.0-alpha.14")
            self.assertIn("alpha.15", m.folder().name)
            name, data = package("0.1.0-alpha.14")
            with patch.object(m, "release", return_value=(name, "mock", hashlib.sha256(data).hexdigest())), \
                 patch.object(m.urllib.request, "urlopen", return_value=io.BytesIO(data)):
                m.install("alpha14", m.public(m.read_config(m.folder())), name[:-7])
            self.assertIn("alpha.14", m.folder().name)

    def test_model_scale(self):
        self.assertEqual(m.public({})["modelScale"], "H0")
        for scale in ("H0", "TT", "N"):
            fields = dict(m.public({}), modelScale=scale)
            config = m.configure({}, fields)
            self.assertEqual(config["Layout__ModelScale"], scale)
            del fields["modelScale"]
            self.assertEqual(m.public(m.configure(config, fields))["modelScale"], scale)
        with self.assertRaises(m.Problem):
            m.configure({}, dict(m.public({}), modelScale="invalid"))

    def test_protocols(self):
        for protocol, (_, port, default) in m.PROFILES.items():
            settings = dict(m.public({}), protocol=protocol, host="localhost" if port else "/dev/ttyUSB0", port=default)
            self.assertEqual(m.public(m.configure({}, settings))["protocol"], protocol)

    def test_linux_power_is_confirmed_and_only_when_stopped(self):
        with patch.object(m.subprocess, "run") as run:
            for action, command in (("linuxReboot", "reboot"), ("linuxPoweroff", "poweroff")):
                run.reset_mock()
                with self.assertRaisesRegex(m.Problem, "invalid"):
                    m.action(dict(action=action, confirm="start"))
                self.active = True
                with self.assertRaisesRegex(m.Problem, "stopHub"):
                    m.action(dict(action=action, confirm=action))
                run.assert_not_called()
                self.active = False
                self.assertEqual(m.action(dict(action=action, confirm=action)), {"requested": action})
                run.assert_called_once_with(["/usr/bin/sudo", "-n", "/usr/bin/systemctl", "--no-block", command],
                                            check=True, capture_output=True, text=True, timeout=10)

    def test_hub_url(self):
        state = dict(config=m.public({}), running=True)
        ip = "192.168.10.8"
        with patch.object(m, "ctl", return_value="42"), patch.object(m.Path, "read_bytes") as env:
            env.return_value = b"X=x\0DCCEXPRESS_HTTP_URL=http://0.0.0.0:5188\0"
            self.assertEqual(m.connection_info(ip, state)["hubUrl"], "http://192.168.10.8:5188/")
            env.return_value = b"DCCEXPRESS_HTTP_URL=http://127.0.0.1:5188\0"
            self.assertIsNone(m.connection_info(ip, state)["hubUrl"])
        state["running"] = False
        self.assertIsNone(m.connection_info(ip, state)["hubUrl"])
        with patch.object(m.subprocess, "check_output", return_value="::1 192.168.10.8"):
            self.assertEqual(m.manager_ip("127.0.0.1"), ip)

    def test_journal(self):
        result = m.subprocess.CompletedProcess([], 0, "old failure\nManager started\n", "")
        with patch.object(m.subprocess, "run", return_value=result) as run:
            (m.BASE / "manager.log").write_text("start failed\nAuthorization: Bearer abc\nprivate-key")
            text = m.journal(b"private-key")
            self.assertIn("old failure", text)
            self.assertIn("start failed", text)
            self.assertNotIn("abc", text)
            self.assertNotIn("private-key", text)
            self.assertIn("dccexpress-manager.service", run.call_args.args[0])
        with patch.object(m.subprocess, "run", side_effect=FileNotFoundError):
            self.assertIn("start failed", m.journal(b"private-key"))


if __name__ == "__main__":
    unittest.main()
