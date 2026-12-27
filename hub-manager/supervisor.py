"""Stable user-service launcher. Promote a pending Manager only after a live probe."""
import http.client
import json
import os
from pathlib import Path
import subprocess
import sys
import time

BASE = Path(__file__).resolve().parent


def build_dir(pointer):
    name = pointer.read_text(encoding="utf8").strip()
    if not name.startswith("manager-") or Path(name).name != name:
        raise ValueError("Invalid Manager build")
    return pointer.parent / name


def launch(pointer):
    directory = build_dir(pointer)
    return subprocess.Popen([sys.executable, "-I", str(directory / "manager.py")],
                            cwd=BASE, env={**os.environ, "DCC_MANAGER_HOME": str(BASE)})


def ready(child, version, port=8080, timeout=25):
    deadline = time.monotonic() + timeout
    successes = 0
    while child.poll() is None and time.monotonic() < deadline:
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
        try:
            conn.request("GET", "/manager-health")
            response = conn.getresponse()
            if response.status == 200 and json.loads(response.read(512)) == {
                    "pid": child.pid, "version": version}:
                successes += 1
                if successes >= 3:
                    return True
            else:
                successes = 0
        except (OSError, ValueError, http.client.HTTPException):
            successes = 0
        finally:
            conn.close()
        time.sleep(0.5)
    return False


def switch(current, pending):
    child = None
    try:
        version = json.loads((build_dir(pending) / "version.json").read_text())["version"]
        child = launch(pending)
        if ready(child, version):
            os.replace(pending, current)
            return child
    except Exception as error:
        print(f"Manager update failed: {error}", file=sys.stderr)
    if child is not None and child.poll() is None:
        child.kill()
        child.wait()
    pending.unlink(missing_ok=True)
    print("Manager startup failed, restoring previous version", file=sys.stderr)
    return launch(current)


def main():
    current = BASE / "manager-current"
    pending = BASE / "manager-pending"
    # Interrupted updates leave the last confirmed pointer intact.
    pending.unlink(missing_ok=True)
    child = launch(current)
    while True:
        status = child.wait()
        if status != 75 or not pending.is_file():
            return status
        child = switch(current, pending)


if __name__ == "__main__":
    sys.exit(main())
