"""DCCExpress Hub Manager. Runs as the Hub user, never as root."""
import hashlib
import hmac
import ipaddress
import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import platform
import re
import shlex
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
from collections import deque
import urllib.request
from urllib.parse import unquote
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP))  # isolated Python (-I) excludes the script directory
import updates

BASE = Path(os.environ.get("DCC_MANAGER_HOME", APP))
UNIT = "dccexpresshub.service"
UNIT_FILE = Path.home() / ".config/systemd/user" / UNIT
DEVICE_MODEL = Path("/proc/device-tree/model")
MANAGED_DIRECTORY = "%h/.local/share/dccexpress-manager/versions/"
HUB_LAUNCH = "ExecStart=/bin/bash -ec 'source desktop/DCCExpressHub.Net/.env.linux; exec ./desktop/DCCExpressHub.Net/DCCExpressHub.Net'"
BACKEND = Path("desktop/DCCExpressHub.Net")
ENV = BACKEND / ".env.linux"
API = "https://api.github.com/repos/DCCExpress/DCCExpressHub/releases"
ARCH = {"aarch64": "arm64", "x86_64": "x64"}.get(platform.machine())
LOCK = threading.Lock()
UPLOAD_LOCK = threading.Lock()
MAX_PACKAGE = 512 * 1024**2
POWER_ACTIONS = {"linuxReboot": "reboot", "linuxPoweroff": "poweroff"}
LOG = logging.getLogger("manager")
PROFILES = {
    "tcp": ("DccEx__Host", "DccEx__Port", 2560),
    "serial": ("DccEx__SerialPort", None, None),
    "z21": ("Z21__Host", "Z21__Port", 21105),
    "loconet": ("LocoNet__Host", "LocoNet__LbServerPort", 1234),
    "loconet-serial": ("LocoNet__SerialPort", None, None),
}


STATION_TRANSPORT = {"yd7010": "loconet", "yd7010-serial": "loconet-serial", "z21-white": "z21"}
for model, transport in STATION_TRANSPORT.items():
    PROFILES[model] = PROFILES[transport]


class Problem(Exception):
    pass


def setup_log():
    handler = RotatingFileHandler(BASE / "manager.log", maxBytes=256*1024,
                                  backupCount=1, encoding="utf8", delay=True)
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    LOG.setLevel(logging.INFO)
    LOG.addHandler(handler)
    LOG.addHandler(logging.StreamHandler())


def health(proc=Path("/proc"), thermal=Path("/sys/class/thermal")):
    def read(path):
        try:
            return path.read_text(errors="replace").strip("\0\n ")
        except OSError:
            return ""

    info = {"model": read(proc / "device-tree/model") or platform.node(),
            "cores": os.cpu_count()}
    ticks = read(proc / "stat").split("\n", 1)[0].split()
    info["sampled_at"] = time.monotonic()
    if ticks[:1] == ["cpu"] and len(ticks) >= 5 and all(v.isdecimal() for v in ticks[1:9]):
        values = list(map(int, ticks[1:9]))
        info.update(total=sum(values), idle=sum(values[3:5]))
    mem = dict(re.findall(r"^(MemTotal|MemAvailable):\s+(\d+) kB", read(proc / "meminfo"), re.M))
    if len(mem) == 2:
        size, available = int(mem["MemTotal"]), int(mem["MemAvailable"])
        if size and available <= size:
            info.update(memory=size * 1024, used=(size - available) * 1024)
    try:
        disk = shutil.disk_usage(BASE)
        info.update(disk=disk.total, occupied=disk.used)
    except OSError:
        pass
    uptime = read(proc / "uptime").partition(".")[0]
    if uptime.isdecimal():
        info["uptime"] = int(uptime)
    load = read(proc / "loadavg").split()[:3]
    if len(load) == 3 and all(re.fullmatch(r"\d+\.\d+", v) for v in load):
        info["load"] = list(map(float, load))
    for zone in sorted(thermal.glob("thermal_zone*")):
        if read(zone / "type").lower() in ("cpu-thermal", "cpu_thermal", "soc-thermal", "x86_pkg_temp"):
            raw = read(zone / "temp")
            if re.fullmatch(r"-?\d+", raw) and -50000 <= int(raw) <= 150000:
                info["temperature"] = int(raw) / 1000
                break
    return info


def hub_process(proc=Path("/proc")):
    try:
        pid = ctl("show", "-p", "MainPID", "--value", UNIT, check=False, timeout=1)
        if pid == "0":
            return {"stopped": True}
        if not pid.isdecimal():
            return {}
        # comm can contain spaces and parentheses. The remaining fields start at 3.
        fields = (proc / pid / "stat").read_bytes().rsplit(b")", 1)[1].split()
        start = int(fields[19])
        elapsed = float((proc / "uptime").read_text().split()[0]) - start / os.sysconf("SC_CLK_TCK")
        return dict(pid=int(pid), start=start, ticks=int(fields[11]) + int(fields[12]),
                    threads=int(fields[17]), uptime=max(0, int(elapsed)),
                    rss=round(int(fields[21]) * os.sysconf("SC_PAGE_SIZE") / 1048576, 2))
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        return {}


class Performance:
    def __init__(self, ticks_per_second=None):
        self.lock = threading.Lock()
        self.points = deque(maxlen=1200)
        self.latest = {}
        self.hz = ticks_per_second or (os.sysconf("SC_CLK_TCK") if hasattr(os, "sysconf") else 0)
        self.sampled_at = None

    def record(self, sample, now):
        with self.lock:
            if self.points and now <= self.points[-1][0]:
                self.points.clear()
                self.latest = {}
            while self.points and now - self.points[0][0] >= 3600000:
                self.points.popleft()
            stamp = sample.pop("sampled_at", None)
            cores = sample.get("cores")
            # Periodic CPU accounting can miss short tasks. Measure capacity from
            # elapsed time on all online cores, independent of the busy tick sum.
            capacity = 0
            if (self.points and stamp is not None and self.sampled_at is not None
                    and cores and cores == self.latest.get("cores")):
                capacity = (stamp - self.sampled_at) * self.hz * cores
            self.sampled_at = stamp
            hub = sample.get("hub", {})
            previous = self.latest.get("hub", {})
            same = "pid" in hub and all(hub[k] == previous.get(k) for k in ("pid", "start"))
            if capacity > 0:
                ticks = hub["ticks"] - previous["ticks"] if same else 0
                if same and 0 <= ticks <= capacity + 1:
                    hub["cpu"] = min(100, round(100 * ticks / capacity, 2))
                if "idle" in sample and "idle" in self.latest:
                    idle = sample["idle"] - self.latest["idle"]
                    if 0 <= idle <= capacity + 2:
                        # The two reads aren't atomic. Known process time is a
                        # lower bound on machine usage even at tick boundaries.
                        sample["cpu"] = max(hub.get("cpu", 0), round(100 * (capacity - idle) / capacity, 2))
            memory = round(100 * sample["used"] / sample["memory"], 2) if sample.get("memory") else None
            self.points.append((now, sample.get("cpu"), memory, sample.get("temperature"),
                                hub.get("cpu"), hub.get("rss"), int(not same)))
            self.latest = sample

    def snapshot(self, since):
        with self.lock:
            rows = list(self.points)
            if rows and isinstance(since, int) and rows[0][0] <= since <= rows[-1][0]:
                return dict(self.latest, history=[row for row in rows if row[0] > since], reset=False)
            return dict(self.latest, history=rows, reset=True)

    def collect(self):
        while True:
            started = time.monotonic()
            try:
                hub = hub_process()
                self.record(dict(health(), hub=hub), int(time.time() * 1000))
            except (OSError, ValueError):
                self.record({}, int(time.time() * 1000))
            time.sleep(max(0.1, 3 - (time.monotonic() - started)))


def journal(token):
    # Even a broken Hub unit must not prevent reading the Manager's own log.
    lines = []
    try:
        result = subprocess.run(["journalctl", "--user", "-u", "dccexpress-manager.service",
                                 "--no-pager", "-o", "short-iso", "-n", "120"],
                                capture_output=True, timeout=4, encoding="utf8", errors="replace")
        if result.returncode == 0:
            lines = [line for line in result.stdout.splitlines()
                     if 'HTTP/1.' not in line and not line.startswith("-- ")]
    except (OSError, subprocess.TimeoutExpired):
        pass
    try:
        local = (BASE / "manager.log").read_text(encoding="utf8", errors="replace").splitlines()[-100:]
        if local:
            # Retain earlier systemd diagnostics from before the local log existed.
            start = next((i for i, line in enumerate(lines) if "Manager started" in line), 0)
            lines = lines[:start][-40:] + local
    except OSError:
        pass
    text = "\n".join(lines).replace(token.decode(), "[…]")
    return re.sub(r"(?i)(authorization|password|token|secret|access key)\s*[:=].*", r"\1=[…]", text)[-48000:]


def ctl(*args, check=True, timeout=100):
    return subprocess.run(["systemctl", "--user", *args], check=check, timeout=timeout,
                          capture_output=True, text=True).stdout.strip()


def atomic(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf8", newline="") as f:
        f.write(text)
    os.replace(f.name, path)


def folder():
    if not UNIT_FILE.exists():
        if ctl("show", "-p", "FragmentPath", "--value", UNIT, check=False):
            raise Problem("unsupported")
        return None
    path = ctl("show", "-p", "WorkingDirectory", "--value", UNIT, check=False)
    if path and Path(path).is_absolute() and (Path(path) / ENV).is_file():
        return Path(path)
    raise Problem("unsupported")


def read_config(root):
    values = {}
    if root:
        for line in (root / ENV).read_text(encoding="utf8").splitlines():
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            parts = shlex.split(line.removeprefix("export "), comments=True)
            if len(parts) != 1 or "=" not in parts[0]:
                raise Problem("unsupported")
            key, value = parts[0].split("=", 1)
            if not re.fullmatch(r"[a-zA-Z_]\w*", key):
                raise Problem("unsupported")
            values[key] = value
    return values


def public(values):
    protocol = values.get("CommandCenter__Protocol", "dccex").lower()
    if protocol in ("dccex", "dcc-ex"):
        protocol = "serial" if values.get("DccEx__Transport") == "Serial" else "tcp"
    model = values.get("CommandCenter__Profile")
    if STATION_TRANSPORT.get(model) == protocol:
        protocol = model
    if protocol not in PROFILES:
        raise Problem("unsupported")
    host, port, default = PROFILES[protocol]
    url = values.get("DCCEXPRESS_HTTP_URL", "http://0.0.0.0:5174")
    if not re.fullmatch(r"http://(127\.0\.0\.1|0\.0\.0\.0):\d+", url):
        raise Problem("unsupported")
    scale = values.get("Layout__ModelScale", "H0")
    return dict(protocol=protocol, modelScale=scale if scale in ("H0", "TT", "N") else "H0",
                host=values.get(host, "127.0.0.1" if port else "/dev/ttyACM0"),
                port=values.get(port, default), http=url.split(":")[-1], local="127.0.0.1" in url,
                workspace=values.get("DCCEXPRESS_CONTENT_ROOT", str(Path.home() / "dccexpress-workspace")))


def configure(values, fields):
    protocol = fields["protocol"]
    host, port, _ = PROFILES[protocol]
    address = fields["host"]
    http = int(fields["http"])
    if not 1024 <= http <= 65535 or http == 8080:
        raise Problem("invalid")
    if port:
        if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}", address) or not 1 <= int(fields["port"]) <= 65535:
            raise Problem("invalid")
        values[port] = str(int(fields["port"]))
    elif not re.fullmatch(r"/dev/(tty[A-Za-z0-9_-]+|serial/by-id/[A-Za-z0-9_.:-]+)", address):
        raise Problem("invalid")
    scale = fields.get("modelScale", values.get("Layout__ModelScale", "H0"))
    if scale not in ("H0", "TT", "N"):
        raise Problem("invalid")
    values["Layout__ModelScale"] = scale
    values[host] = address
    values["CommandCenter__Profile"] = protocol
    protocol = STATION_TRANSPORT.get(protocol, protocol)
    values["CommandCenter__Protocol"] = "dccex" if protocol in ("tcp", "serial") else protocol
    if protocol in ("tcp", "serial"):
        values["DccEx__Transport"] = "Serial" if protocol == "serial" else "Tcp"
    if protocol == "loconet-serial":
        values["LocoNet__SerialFeedback"] = "true"
    bind = "127.0.0.1" if fields["local"] else "0.0.0.0"
    values["DCCEXPRESS_HTTP_URL"] = f"http://{bind}:{http}"
    return values


def write_config(root, values):
    values["DCCEXPRESS_WEB_ROOT"] = str(root / "web-ui/dist")
    values.setdefault("DCCEXPRESS_CONTENT_ROOT", str(Path.home() / "dccexpress-workspace"))
    workspace = Path(values["DCCEXPRESS_CONTENT_ROOT"])
    if not workspace.is_absolute():
        raise Problem("unsupported")
    workspace.mkdir(exist_ok=True, parents=True)
    atomic(root / ENV, "".join(f"export {k}={shlex.quote(v)}\n" for k, v in values.items()))


def hub_version(directory):
    match = re.fullmatch(r"DCCExpressHub-((\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.?(\d+))?)-linux-(arm64|x64)", directory)
    if not match or match[7] != ARCH:
        return None
    phase = ("alpha", "beta", "rc", None).index(match[5])
    return (int(match[2]), int(match[3]), int(match[4]), phase, int(match[6] or 0)), match[1]


def hub_releases():
    if not ARCH:
        raise Problem("unsupported")
    found = {}
    page = 1
    while True:
        with urllib.request.urlopen(f"{API}?per_page=100&page={page}", timeout=20) as response:
            releases = json.load(response)
        for item in releases:
            tag = item["tag_name"]
            if item.get("draft") or tag.startswith("manager-") or not re.fullmatch(r"[\w.-]{1,80}", tag):
                continue
            for asset in item["assets"]:
                name = asset["name"]
                if not name.endswith(".tar.gz") or not re.fullmatch("sha256:[0-9a-f]{64}", asset.get("digest") or ""):
                    continue
                version = hub_version(name[:-7])
                if version:
                    found.setdefault(version[0], dict(tag=tag, version=version[1], directory=name[:-7]))
                    break
        if len(releases) < 100:
            return [found[key] for key in sorted(found, reverse=True)]
        page += 1


def release(ref):
    match = re.fullmatch(r"(?:https://github\.com/DCCExpress/DCCExpressHub/releases/(?:tag|download)/)?"
                         r"([\w.-]{1,80})(?:/([\w.-]+\.tar\.gz))?", ref)
    if not match or match[1] in (".", "..") or not ARCH:
        raise Problem("invalid")
    with urllib.request.urlopen(API + "/tags/" + match[1], timeout=20) as response:
        assets = json.load(response)["assets"]
    for asset in assets:
        name = asset["name"]
        if re.fullmatch(r"DCCExpressHub-[\w.-]+-linux-" + ARCH + r"\.tar\.gz", name):
            digest = asset.get("digest") or ""
            if match[2] and match[2] != name:
                raise Problem("invalid")
            if not re.fullmatch("sha256:[0-9a-f]{64}", digest):
                raise Problem("checksum")
            return name, asset["browser_download_url"], digest[7:]
    raise Problem("unsupported")


def unpack(stream, stage, name, digest):
    if not hmac.compare_digest(hashlib.file_digest(stream, "sha256").hexdigest(), digest):
        raise Problem("checksum")
    stream.seek(0)
    root = stage / name[:-7]
    with tarfile.open(fileobj=stream, mode="r:gz") as archive:
        size = 0
        for index, item in enumerate(archive):
            size += item.size
            path = Path(item.name)
            if (not path.parts or path.parts[0] != root.name or ".." in path.parts or
                    not (item.isfile() or item.isdir()) or item.issparse() or
                    item.size < 0 or index >= 4096 or size > 1024**3):
                raise Problem("invalid")
            archive.extract(item, stage, filter="data")
    binary = root / BACKEND / "DCCExpressHub.Net"
    if not binary.is_file() or not (root / "web-ui/dist/index.html").is_file():
        raise Problem("unsupported")
    binary.chmod(0o755)
    return root


def stopped():
    state = ctl("is-active", UNIT, check=False)
    if state not in ("inactive", "failed", "unknown"):
        raise Problem("stopFirst")


def with_pi_shutdown(unit, previous=None):
    # Only migrate Manager-generated units, including older rollback copies.
    # The Manager installer already grants the same fixed poweroff command.
    lines = unit.splitlines()
    managed = any(line.startswith("WorkingDirectory=" + MANAGED_DIRECTORY) for line in lines)
    if not managed or HUB_LAUNCH not in lines:
        return unit
    try:
        if not DEVICE_MODEL.read_bytes().startswith(b"Raspberry Pi"):
            return unit
    except OSError:
        return unit
    setting = "Environment=DCCEXPRESS_PI_SHUTDOWN="
    if any(line.startswith(setting) for line in lines):
        # Respect an explicit opt-out. The Hub accepts only the numeric value.
        return re.sub(r"^Environment=DCCEXPRESS_PI_SHUTDOWN=true$", setting + "1", unit, flags=re.M)
    disabled = previous and re.search(r"^Environment=DCCEXPRESS_PI_SHUTDOWN=(0|false)$", previous, re.M)
    value = "0" if disabled else "1"
    return unit.replace(HUB_LAUNCH, setting + value + "\n" + HUB_LAUNCH, 1)


def refresh_hub_unit():
    # A Manager update must not restart a running Hub. Apply the change at
    # the next requested start/restart or when reselecting the same release.
    previous = UNIT_FILE.read_text()
    updated = with_pi_shutdown(previous)
    if updated != previous:
        atomic(UNIT_FILE, updated)
        try:
            ctl("daemon-reload")
        except Exception:
            atomic(UNIT_FILE, previous)
            ctl("daemon-reload")
            raise


def upload_package(source, length, metadata):
    """Keep the request off the Pi's RAM and out of the systemd lock during transfer."""
    name = metadata["name"]
    digest = metadata["sha256"]
    if not 0 < length <= MAX_PACKAGE:
        raise Problem("uploadSize")
    if not name.endswith(".tar.gz") or len(name) > 120 or not name.isascii() or not hub_version(name[:-7]):
        raise Problem("uploadPackage")
    if not re.fullmatch("[a-f0-9]{64}", digest):
        raise Problem("checksum")
    if not UPLOAD_LOCK.acquire(blocking=False):
        raise Problem("uploadBusy")
    try:
        stopped()
        with tempfile.TemporaryFile(dir=BASE) as stream:
            while length:
                chunk = source.read(min(length, 1024 * 1024))
                if not chunk:
                    raise Problem("uploadPackage")
                stream.write(chunk)
                length -= len(chunk)
            stream.seek(0)
            with LOCK:
                if (BASE / "manager-pending").exists():
                    raise Problem("updating")
                install(name, metadata["config"], metadata.get("confirm"), upload=(stream, digest))
                return action({"action": "status"})
    finally:
        UPLOAD_LOCK.release()


def verify_local(root, name):
    expected = hub_version(name[:-7])[1]
    with (root / BACKEND / "DCCExpressHub.Net").open("rb") as binary:
        header = binary.read(20)
    if (header[:6] != b"\x7fELF\x02\x01" or int.from_bytes(header[18:20], "little") !=
            {"arm64": 183, "x64": 62}[ARCH]):
        raise Problem("uploadPackage")
    version = root / "VERSION"
    ui = root / "web-ui/dist/version.json"
    if (not version.is_file() or version.stat().st_size > 128 or
            not ui.is_file() or ui.stat().st_size > 4096 or
            version.read_text(encoding="utf8").strip() != expected or
            json.loads(ui.read_bytes())["version"] != expected or (root / ENV).exists()):
        raise Problem("uploadPackage")


def install(ref, fields, confirmed=None, *, upload=None):
    stopped()
    if upload:
        stream, digest = upload
        name = ref
    else:
        name, url, digest = release(ref)
    current = folder()
    before = hub_version(current.name.partition("-local-")[0]) if current else None
    after = hub_version(name[:-7])
    directory = name[:-7] + ("-local-" + digest[:16] if upload else "")
    if before and after and after[0] < before[0] and confirmed != directory:
        raise Downgrade(directory, after[1])
    dest = BASE / "versions" / directory
    dest.parent.mkdir(exist_ok=True)
    cached = dest.exists()
    if cached:
        # Never adopt incomplete installations or follow a redirected version directory.
        required = (ENV, BACKEND / "DCCExpressHub.Net", Path("web-ui/dist/index.html"))
        if dest.is_symlink() or any(not (dest / f).is_file() or
                                    not (dest / f).resolve().is_relative_to(dest.resolve()) for f in required):
            raise Problem("unsupported")
    if upload:
        with tempfile.TemporaryDirectory(dir=BASE) as tmp:
            try:
                new = unpack(stream, Path(tmp), name, digest)
                verify_local(new, name)
            except (tarfile.TarError, EOFError, ValueError, KeyError, TypeError) as exc:
                raise Problem("uploadPackage") from exc
            if not cached:
                stopped()
                new.rename(dest)
    elif not cached:
        with tempfile.TemporaryDirectory(dir=BASE) as tmp, tempfile.TemporaryFile(dir=BASE) as stream:
            with urllib.request.urlopen(url, timeout=60) as source:
                while chunk := source.read(1024 * 1024):
                    if stream.tell() + len(chunk) > MAX_PACKAGE:
                        raise Problem("invalid")
                    stream.write(chunk)
            stream.seek(0)
            new = unpack(stream, Path(tmp), name, digest)
            stopped()
            new.rename(dest)
    original = (dest / ENV).read_bytes() if cached else None
    try:
        stopped()
        old = folder()
        values = configure(read_config(old), fields)
        write_config(dest, values)
        if dest == old:
            refresh_hub_unit()
            return
        previous = UNIT_FILE.read_text() if UNIT_FILE.exists() else None
        unit = f"""[Unit]
Description=DCCExpressHub
[Service]
WorkingDirectory={MANAGED_DIRECTORY}{dest.name}
{HUB_LAUNCH}
Restart=on-failure
RestartSec=5
[Install]
WantedBy=default.target
"""
        atomic(UNIT_FILE, with_pi_shutdown(unit, previous))
        try:
            ctl("daemon-reload")
            if not previous:
                ctl("enable", UNIT)
            if folder() != dest:
                raise Problem("unsupported")
            if previous:
                atomic(BASE / "previous.service", previous)
        except Exception:
            if previous:
                atomic(UNIT_FILE, previous)
            else:
                ctl("disable", UNIT, check=False)
                UNIT_FILE.unlink()
            ctl("daemon-reload")
            raise
    except Exception:
        if cached:
            if (dest / ENV).read_bytes() != original:
                atomic(dest / ENV, original.decode("utf8"))
        else:
            shutil.rmtree(dest)
        raise


def manager_ip(address):
    # Use the actual interface reached by this client, even with multiple NICs.
    if not ipaddress.ip_address(address).is_loopback:
        return address
    try:
        candidates = subprocess.check_output(["hostname", "-I"], text=True, timeout=2).split()
        for value in candidates:
            ip = ipaddress.ip_address(value)
            if ip.version == 4 and not ip.is_loopback and not ip.is_link_local:
                return str(ip)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return None


def connection_info(address, state):
    ip = manager_ip(address)
    config = state["config"]
    port, local = config["http"], config["local"]
    if state["running"]:
        # A saved change only takes effect when the Hub restarts.
        pid = ctl("show", "-p", "MainPID", "--value", UNIT, check=False)
        if pid.isdecimal() and pid != "0":
            try:
                for entry in Path("/proc", pid, "environ").read_bytes().split(b"\0"):
                    match = re.fullmatch(rb"DCCEXPRESS_HTTP_URL=http://(127\.0\.0\.1|0\.0\.0\.0):(\d+)", entry)
                    if match:
                        port, local = match[2].decode(), match[1] == b"127.0.0.1"
                        break
            except OSError:
                pass
    url = f"http://{ip}:{port}/" if ip and state["running"] and not local else None
    return {"ip": ip, "hubUrl": url, "localOnly": local}


class Downgrade(Exception):
    pass


def action(data):
    cmd = data["action"]
    if cmd in POWER_ACTIONS:
        if data.get("confirm") != cmd:
            raise Problem("invalid")
        # Recheck at execution time in case another client started the Hub.
        if ctl("is-active", UNIT, check=False) not in ("inactive", "failed"):
            raise Problem("stopHub")
        subprocess.run(["/usr/bin/sudo", "-n", "/usr/bin/systemctl", "--no-block",
                        POWER_ACTIONS[cmd]], check=True, capture_output=True, text=True, timeout=10)
        return {"requested": cmd}
    root = folder()
    if cmd == "install":
        install(data["release"], data["config"], data.get("confirm"))
        root = folder()
    elif cmd != "status":
        if not root:
            raise Problem("unsupported")
        if cmd == "rollback":
            stopped()
            backup = BASE / "previous.service"
            current = UNIT_FILE.read_text()
            atomic(UNIT_FILE, with_pi_shutdown(backup.read_text(), current))
            try:
                ctl("daemon-reload")
                root = folder()
                public(read_config(root))
                atomic(backup, current)
            except Exception:
                atomic(UNIT_FILE, current)
                ctl("daemon-reload")
                raise
        elif cmd in ("save", "apply"):
            write_config(root, configure(read_config(root), data["config"]))
            if cmd == "apply":
                refresh_hub_unit()
                ctl("restart", UNIT)
        elif cmd in ("start", "stop", "restart", "enable", "disable"):
            if cmd in ("start", "restart", "enable"):
                refresh_hub_unit()
            ctl(cmd, UNIT)
        else:
            raise Problem("invalid")
    return dict(version=root.name if root else "", arch=ARCH, config=public(read_config(root)),
                previous=bool(root and (BASE / "previous.service").exists()),
                running=ctl("is-active", UNIT, check=False) == "active",
                enabled=ctl("is-enabled", UNIT, check=False) == "enabled")


class Handler(BaseHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        if not (code == 200 and getattr(self, "sampling", False)):
            super().log_request(code, size)

    def reply(self, status, payload, mime="application/json"):
        if not isinstance(payload, bytes):
            payload = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == "/manager-health" and self.client_address[0] == "127.0.0.1":
            return self.reply(200, {"pid": os.getpid(), "version": updates.VERSION})
        files = {"/": ("index.html", "text/html; charset=utf-8"), "/app.js": ("app.js", "text/javascript"),
                 "/app.css": ("app.css", "text/css")}
        path = self.path.partition("?")[0]
        if path not in files:
            return self.reply(404, {})
        name, mime = files[path]
        self.reply(200, (APP / name).read_bytes(), mime)

    def do_POST(self):
        if self.path not in ("/api", "/api/upload") or not hmac.compare_digest(self.headers.get("Authorization", "").encode(),
                                                          b"Bearer " + self.server.token):
            return self.reply(401, {"error": "login"})
        cmd = "request"
        try:
            length = int(self.headers["Content-Length"])
            if self.path == "/api/upload":
                cmd = "upload"
                if (self.headers.get_content_type() != "application/octet-stream" or
                        "Transfer-Encoding" in self.headers or len(self.headers.get_all("Content-Length")) != 1):
                    raise Problem("invalid")
                self.connection.settimeout(60)
                info = json.loads(unquote(self.headers["X-Hub-Package"]))
                result = upload_package(self.rfile, length, info)
                result.update(connection_info(self.connection.getsockname()[0], result))
                LOG.info("Local Hub installed %s", result["version"])
                return self.reply(200, result)
            if not 0 < length < 8192:
                raise Problem("invalid")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise Problem("invalid")
            if data.get("action") == "health":
                self.sampling = True
                return self.reply(200, self.server.performance.snapshot(data.get("since")))
            if data.get("action") == "journal":
                return self.reply(200, {"journal": journal(self.server.token)})
            if data.get("action") == "managerInfo":
                return self.reply(200, {"version": updates.VERSION,
                                        "pending": (BASE / "manager-pending").exists()})
            if data.get("action") == "managerCheck":
                cmd = "managerCheck"
                return self.reply(200, {"latest": updates.latest()[0]})
            if data.get("action") == "hubCheck":
                cmd = "hubCheck"
                return self.reply(200, {"releases": hub_releases()})
            if data.get("action") in ("linuxReboot", "linuxPoweroff", "install", "status", "rollback", "save", "apply",
                                      "start", "stop", "restart", "enable", "disable"):
                cmd = data["action"]
            with LOCK:
                if (BASE / "manager-pending").exists():
                    raise Problem("updating")
                if data.get("action") == "managerUpdate":
                    cmd = "managerUpdate"
                    if not (BASE / "manager-current").is_file():
                        raise Problem("unsupported")
                    version = updates.stage(BASE, data.get("target"))
                    LOG.info("Manager update staged %s", version)
                    self.server.updating = True
                    try:
                        self.reply(200, {"target": version})
                        self.wfile.flush()
                    finally:
                        self.server.shutdown()
                    return
                result = action(data)
                if "config" in result:
                    result.update(connection_info(self.connection.getsockname()[0], result))
            if cmd != "status":
                LOG.info("%s OK %s", cmd, result.get("version", ""))
        except Downgrade as exc:
            return self.reply(409, {"error": "downgrade", "directory": exc.args[0], "version": exc.args[1]})
        except updates.TemporaryFailure as exc:
            LOG.warning("%s failed after retry (%s)", cmd, exc.__cause__)
            return self.reply(503, {"error": "managerUnavailable", "journal": journal(self.server.token)})
        except Problem as exc:
            LOG.warning("%s: %s", cmd, exc)
            return self.reply(400, {"error": str(exc), "journal": journal(self.server.token)})
        except (ValueError, KeyError, TypeError):
            LOG.exception("%s: invalid", cmd)
            if cmd.startswith("manager"):
                return self.reply(400, {"error": "managerFailed", "journal": journal(self.server.token)})
            return self.reply(400, {"error": "invalid", "journal": journal(self.server.token)})
        except Exception as exc:
            detail = exc.stderr if isinstance(exc, subprocess.CalledProcessError) else ""
            LOG.exception("%s failed %s", cmd, detail or "")
            return self.reply(500, {"error": "failed", "journal": journal(self.server.token)})
        self.reply(200, result)


if __name__ == "__main__":
    if os.getuid() == 0:
        sys.exit("Run as the Hub user")
    os.umask(0o077)
    setup_log()
    server = ThreadingHTTPServer(("0.0.0.0", 8080), Handler)
    server.token = (BASE / "token").read_bytes().strip()
    if len(server.token) < 24:
        sys.exit("Missing access key")
    LOG.info("Manager started %s", updates.VERSION)
    server.performance = Performance()
    threading.Thread(target=server.performance.collect, daemon=True).start()
    server.serve_forever()
    server.server_close()
    if getattr(server, "updating", False):
        sys.exit(75)
