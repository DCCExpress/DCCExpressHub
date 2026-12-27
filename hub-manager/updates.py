"""Only install numbered Manager tags from the official repository, without sudo."""
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import shutil
import tempfile
import urllib.request

REPO = "DCCExpress/DCCExpressHub"
VERSION = json.loads(Path(__file__).with_name("version.json").read_text())["version"]
FILES = ("version.json", "manager.py", "updates.py", "index.html", "app.js", "app.css",
         "LICENSE", "THIRD_PARTY_NOTICES.md")


def fetch(url, limit):
    with urllib.request.urlopen(url, timeout=25) as response:
        if not response.geturl().startswith("https://"):
            raise ValueError("Insecure update source")
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Manager download too large")
    return data


def latest():
    refs = json.loads(fetch(f"https://api.github.com/repos/{REPO}/git/matching-refs/tags/manager-v", 2**20))
    candidates = {}
    for item in refs:
        match = re.fullmatch(r"refs/tags/manager-v(\d{1,6}\.\d{1,6}\.\d{1,6})", item["ref"])
        obj = item["object"]
        if match and obj["type"] == "commit" and re.fullmatch("[a-f0-9]{40}", obj["sha"]):
            candidates[match[1]] = obj["sha"]
    version = max([VERSION, *candidates], key=lambda v: tuple(map(int, v.split("."))))
    return version, candidates.get(version)


def unpack(script, directory, version):
    # The installer also contains privileged setup. Never execute it from the web.
    blocks = dict(re.findall(rb"^base64 -d <<'DATA' \| gzip -dc > ([\w.]+)\.new\n([A-Za-z0-9+/=\n]+?)\nDATA\n",
                             script, re.M))
    for file in FILES:
        encoded = blocks[file.encode()].replace(b"\n", b"")
        with gzip.GzipFile(fileobj=io.BytesIO(base64.b64decode(encoded, validate=True))) as stream:
            data = stream.read(4 * 1024**2)
        if not data or len(data) >= 4 * 1024**2:
            raise ValueError("Invalid Manager file")
        if file.endswith(".py"):
            compile(data, file, "exec")
        if file == "version.json" and json.loads(data)["version"] != version:
            raise ValueError("Manager version mismatch")
        (directory / file).write_bytes(data)


def stage(base, requested):
    version, commit = latest()
    if not commit or version == VERSION or version != requested:
        raise ValueError("Check for updates again")
    root = f"https://raw.githubusercontent.com/{REPO}/{commit}"
    manifest = json.loads(fetch(root + "/hub-manager/manifest.json", 2048))
    if manifest["version"] != version or manifest["format"] != 1:
        raise ValueError("Incompatible Manager installer")
    script = fetch(root + "/install-manager.sh", 4 * 1024**2)
    if hashlib.sha256(script).hexdigest() != manifest["sha256"]:
        raise ValueError("Manager checksum mismatch")
    directory = Path(tempfile.mkdtemp(prefix="manager-" + version + "-", dir=base))
    try:
        unpack(script, directory, version)
        pointer = directory / "pointer"
        pointer.write_text(directory.name, encoding="utf8")
        pointer.replace(base / "manager-pending")
    except Exception:
        shutil.rmtree(directory)
        raise
    return version
