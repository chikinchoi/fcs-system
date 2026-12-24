"""WinSCP try of the application-log pull. Read-only.

The page Run button and the weekday task both use this download.
This script opens one WinSCP login per server, lists, and downloads.
It does not upload, delete, rename, or change permissions.
A bad password stops the run. A failed connection is not tried again.
WinSCP reconnect is off.

  py -3 self-scripts/pull-server/pull-log/pull-log-winscp.py sit --days 1
  py -3 self-scripts/pull-server/pull-log/pull-log-winscp.py prod --primary 76 --days 1
  py -3 self-scripts/pull-server/pull-log/pull-log-winscp.py --self-test
"""

import importlib.util
import json
import os
import stat
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
PS1 = HERE / "pull-log-winscp.ps1"
WINSCP_EXE = Path(r"C:\Program Files (x86)\WinSCP\WinSCP.exe")
OPS = ("LIST", "GET", "EXIT")


def load_pull():
    spec = importlib.util.spec_from_file_location("pull_log", HERE / "pull-log.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


pull = load_pull()


class Entry:
    def __init__(self, filename, mtime, size):
        self.filename = filename
        self.st_mode = stat.S_IFREG
        self.st_mtime = mtime
        self.st_size = size


class WinScpSession:
    """One WinSCP process, one login. Commands are LIST, GET, and EXIT."""

    def __init__(self, host, root, secrets):
        env = os.environ.copy()
        env["WINSCP_PULL_PASSWORD"] = host["password"]
        env["WINSCP_PULL_HOST"] = host["host"]
        env["WINSCP_PULL_PORT"] = str(host["port"])
        env["WINSCP_PULL_USER"] = host["username"]
        env["WINSCP_PULL_ROOT"] = str(root)
        self.secrets = secrets
        self.proc = subprocess.Popen(
            [
                "powershell.exe",
                "-NoProfile",
                "-ExecutionPolicy", "Bypass",
                "-File", str(PS1),
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            env=env,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        line = self.read_until(("READY", "AUTH_FAIL", "CONNECT_FAIL", "FAIL"))
        if line.startswith("AUTH_FAIL"):
            self.close()
            raise pull.AuthStop(host["host"], host["username"])
        if not line.startswith("READY"):
            self.close()
            raise OSError(line)

    def read_line(self):
        line = self.proc.stdout.readline()
        if line == "":
            return None
        return line.strip("\r\n")

    def read_until(self, prefixes):
        while True:
            line = self.read_line()
            if line is None:
                raise OSError("WinSCP closed the session")
            if line == "":
                continue
            if line.startswith("PROG"):
                continue
            pull.log(line, self.secrets)
            if line.startswith(prefixes):
                return line

    def send(self, payload):
        check_payload(payload)
        text = json.dumps(payload, ensure_ascii=True)
        self.proc.stdin.write(text + "\n")
        self.proc.stdin.flush()

    def list_dir(self, path):
        self.send({"op": "LIST", "path": path})
        files = []
        while True:
            line = self.read_line()
            if line is None:
                raise OSError(f"listing closed {path}")
            if line == "LIST_END":
                return files
            if line.startswith("LIST_FAIL") or line.startswith("FAIL"):
                raise OSError(line)
            if line.startswith("FILE "):
                item = json.loads(line[5:])
                files.append(Entry(item["name"], int(item["mtime"]), int(item["size"])))

    def download(self, remote_path, dest, size):
        partial = dest.with_name(dest.name + ".partial")
        self.send({
            "op": "GET",
            "remote": remote_path,
            "local": str(partial),
            "size": int(size),
        })
        started = time.monotonic()
        step = 32 * 1024 * 1024
        next_bytes = step
        next_time = started + 2
        while True:
            line = self.read_line()
            if line is None:
                partial.unlink(missing_ok=True)
                raise OSError(f"download closed {remote_path}")
            if line.startswith("PROG"):
                parts = line.split()
                if len(parts) < 3:
                    continue
                done = int(parts[1])
                total = int(parts[2]) or size
                now = time.monotonic()
                if done < next_bytes and now < next_time and done != total:
                    continue
                next_bytes = done + step
                next_time = now + 2
                rate = done / max(now - started, 0.001) / (1024 * 1024)
                pull.log(f"{done} / {total} bytes {dest.name}  {rate:.0f} MB/s", self.secrets)
                continue
            if line == "GET_OK":
                os.replace(partial, dest)
                return
            if line.startswith("GET_FAIL") or line.startswith("QUERY_ABORT") or line.startswith("FAIL"):
                partial.unlink(missing_ok=True)
                raise OSError(line)
            pull.log(line, self.secrets)

    def close(self):
        if self.proc.poll() is None:
            try:
                self.send({"op": "EXIT"})
            except Exception:
                pass
            try:
                self.proc.stdin.close()
            except Exception:
                pass
            try:
                self.proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                subprocess.run(
                    ["taskkill", "/PID", str(self.proc.pid), "/T", "/F"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )


def pull_host(session, host, root, rotated_days, now, dry_run, missing, notes):
    listings = {}
    saved = []
    for item in host["files"]:
        remote = item["remote"]
        directory, remote_name = remote.rsplit("/", 1)
        if directory not in listings:
            pull.log(f"listing {directory}", [])
            try:
                listings[directory] = session.list_dir(directory)
            except OSError as error:
                pull.log(f"MISSING {remote} ({error})", [])
                missing.append(f"{remote} ({error})")
                continue
        current, rotated, dropped = pull.select_entries(
            listings[directory], remote_name, rotated_days, now
        )
        if current is None:
            pull.log(f"MISSING {remote}", [])
            missing.append(remote)
            continue
        targets = [(remote, item["local"], current)]
        for entry in rotated:
            targets.append(
                (
                    f"{directory}/{entry.filename}",
                    pull.rotated_local_name(item["local"], remote_name, entry.filename),
                    entry,
                )
            )
        for remote_path, local_name, entry in targets:
            dest = pull.local_path(root, local_name)
            size = entry.st_size or 0
            if dry_run:
                pull.log(f"would download {size} bytes {remote_path} -> {dest}", [])
                saved.append({"remote": remote_path, "local": str(dest), "bytes": size, "dry_run": True})
                continue
            if dest.is_file() and dest.stat().st_size == size:
                pull.log(f"already saved {dest.name} ({size} bytes)", [])
                saved.append({"remote": remote_path, "local": str(dest), "bytes": size, "unchanged": True})
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            pull.log(f"downloading {size} bytes {remote_path} -> {dest}", [])
            try:
                session.download(remote_path, dest, size)
            except OSError as error:
                missing.append(f"{remote_path} ({type(error).__name__}: {error})")
                continue
            saved.append({"remote": remote_path, "local": str(dest), "bytes": size})
        if dropped:
            notes.append(
                f"{remote} downloaded the newest {pull.ROTATED_CAP} rotated files, skipped {dropped} older names"
            )
    return saved


def run_hosts(config, dry_run, secrets):
    from datetime import datetime
    root = Path(config["local_dir"])
    now = datetime.now().timestamp()
    saved, missing, notes = [], [], []
    attempted = set()
    for host in config["hosts"]:
        key = (host["host"], host["port"], host["username"])
        if key in attempted:
            raise SystemExit(f"Refusing a second login attempt for {host['username']}@{host['host']}")
        attempted.add(key)
        pull.log(f"login {host['username']}@{host['host']}:{host['port']}", secrets)
        try:
            session = WinScpSession(host, root, secrets)
        except pull.AuthStop:
            raise
        except Exception as error:
            pull.log(
                f"LOGIN FAILED {host['username']}@{host['host']}. No retry. {error}",
                secrets,
            )
            missing.append(f"{host['host']} connect failed ({error})")
            continue
        pull.log(f"LOGIN SUCCESS {host['username']}@{host['host']}", secrets)
        try:
            saved.extend(pull_host(
                session, host, root if not host.get("dir") else pull.local_path(root, host["dir"]),
                config["rotated_days"], now, dry_run, missing, notes,
            ))
        finally:
            session.close()
    return saved, missing, notes


def check_payload(payload):
    op = payload.get("op")
    if op not in OPS:
        raise SystemExit("refusing local command")
    if op == "GET" and "remove" in payload:
        raise SystemExit("refusing remote remove")


def source_ok():
    text = PS1.read_text(encoding="utf-8")
    forbidden = (
        "PutFiles", "PutFile", "RemoveFiles", "RemoveFile", "MoveFile",
        "CreateDirectory", "ExecuteCommand", "SynchronizeDirectories",
        "DuplicateFile", "DoPutFiles", ".Continue(",
    )
    found = [name for name in forbidden if name in text]
    if found:
        raise SystemExit("WinSCP script contains a write command: " + ", ".join(found))
    if text.count("$session.Open(") != 1:
        raise SystemExit("WinSCP script must open the session once")
    if "GetFiles(" not in text or "$false, $transfer" not in text:
        raise SystemExit("download must keep the remote file")
    if "ReconnectTime = [TimeSpan]::Zero" not in text:
        raise SystemExit("reconnect must be off")
    if "AuthKI" not in text or "AuthGSSAPI" not in text:
        raise SystemExit("extra login methods must be off")
    try:
        check_payload({"op": "PUT", "remote": "/x", "local": "y"})
        raise SystemExit("put was allowed")
    except SystemExit as error:
        if "refusing" not in str(error):
            raise
    try:
        check_payload({"op": "GET", "remote": "/x", "local": "y", "size": 1, "remove": True})
        raise SystemExit("remote remove was allowed")
    except SystemExit as error:
        if "refusing" not in str(error):
            raise
    completed = subprocess.run(
        [
            "powershell.exe", "-NoProfile", "-Command",
            "$e=$null; $t=$null; [void][System.Management.Automation.Language.Parser]::ParseFile('%s', [ref]$t, [ref]$e); if ($e -and $e.Count -gt 0) { $e | ForEach-Object { $_.ToString() }; exit 1 }"
            % str(PS1).replace("'", "''"),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if completed.returncode != 0:
        raise SystemExit(completed.stdout or completed.stderr or "WinSCP script did not parse")


def main(argv):
    parser = pull.build_parser()
    args = parser.parse_args(argv)
    if args.self_test:
        source_ok()
        print("self-test ok")
        return 0
    if not WINSCP_EXE.is_file():
        raise SystemExit(f"Missing {WINSCP_EXE}")
    if not args.env:
        parser.print_help()
        return 2
    if args.all and args.primary:
        raise SystemExit("Use either --all or --primary")
    config = pull.load_config(pull.config_path(args.env))
    if args.days is not None:
        if args.days < 0:
            raise SystemExit("--days must be a whole number, 0 or more")
        config["rotated_days"] = args.days
    config["hosts"] = pull.choose_hosts(config, args.primary, args.all)
    secrets = pull.secrets_in(config)
    chosen = ", ".join(host.get("dir") or host["host"] for host in config["hosts"])
    pull.log(f"winscp read-only  servers {chosen}", secrets)
    pull.log(f"rotated days {config['rotated_days']}", secrets)
    try:
        saved, missing, notes = run_hosts(config, args.dry_run, secrets)
    except pull.AuthStop as stop:
        pull.log(f"LOGIN FAILED {stop.username}@{stop.host}. No retry.", secrets)
        return 2
    except KeyboardInterrupt:
        pull.log("Stopped. Remote files were not changed. No further login.", secrets)
        return 130
    except Exception as error:
        pull.log(f"FAILED {type(error).__name__}: {error}", secrets)
        return 1
    for item in saved:
        action = "would download" if item.get("dry_run") else "saved"
        pull.log(f"{action} {item['bytes']} bytes {item['remote']} -> {item['local']}", secrets)
    for item in notes:
        pull.log(f"NOTE {item}", secrets)
    for item in missing:
        pull.log(f"MISSING {item}", secrets)
    if not args.dry_run:
        pull.write_manifest(Path(config["local_dir"]), saved, missing, notes)
        pull.log(f"manifest {Path(config['local_dir']) / '_pull_manifest.json'}", secrets)
    if missing or not saved:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
