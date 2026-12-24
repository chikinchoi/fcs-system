"""Download F6 scripts, logs, and PMS dispense files. Read-only.

Production runs on cdcpbr01 and cdcpbr02.
Login is read from self-scripts/pull-backend-job-server/servers.local.json.
A missing password does not log in. A failed login stops at once and is not
tried again, and the other production server is not contacted.

The F6 job loads PMS dispense files into fc_f6_data, then posts each
unprocessed batch. On the server the load script lives under ddintf and the
post script lives under drugintf. PMS drops DC-TRX.<date>.<hospital> and a
matching .cnt file in ddintf/data.

The pull reads crontab -l and keeps live lines that name f6, ddf6, ddintf,
or DC-TRX. It lists drugintf, ddintf, and script for file names that contain
f6. One read-only grep -l finds a script that calls F6 under another name.
Paths named inside those scripts are kept when they also belong to F6.
Environment files and .profile are not saved.

Logs are the F6 names under ddintf/log and drugintf/log. PMS files are the
DC-TRX data and .cnt names whose date is inside the window. The default
window is 5 days, including today. A file larger than 30 MB is listed in the
manifest and is not copied.

The script opens one TCP connection per server and sends the password once.
It does not try another address, another login, or keyboard-interactive auth.
Nothing is uploaded, deleted, renamed, or executed on the server.
crontab -l and one grep -l are the only remote commands.

  py -3 self-scripts/pull-backend-job-server/pull-f6/pull-f6.py
  py -3 self-scripts/pull-backend-job-server/pull-f6/pull-f6.py --host cdcpbr01
  py -3 self-scripts/pull-backend-job-server/pull-f6/pull-f6.py --days 5
"""

import argparse
import json
import re
import socket
import stat
import sys
from datetime import datetime, timedelta
from pathlib import Path

import paramiko

PROD_HOSTS = ("cdcpbr01", "cdcpbr02")
PORT = 22
HOME = "/appl/pbrc/home/pbrcadm"
DRUG = HOME + "/drugintf"
DD = HOME + "/ddintf"
SCRIPT = HOME + "/script"
ALLOWED_ROOT = HOME
CONNECT_TIMEOUT = 20
MAX_BYTES = 30 * 1024 * 1024
MAX_SCRIPTS = 80
LIST_DIRS = (DRUG, DD, SCRIPT)

HERE = Path(__file__).resolve().parent
OUT = Path(r"D:\FCS\self-scripts-output\pull-backend-job-server\pull-f6")
SERVERS_PATH = HERE.parent / "servers.local.json"

F6_LINE_RE = re.compile(r"(f6|ddf6|DC-TRX)", re.I)
F7_ONLY_RE = re.compile(r"f7", re.I)
LIST_RE = re.compile(r"(?:\$DDHOME|\$DRUGPATH|\$HOME)/[A-Za-z0-9_.-]+\.list")
CALL_RE = re.compile(
    r"(?:^|[\s;])(?:ksh|perl|sh)\s+((?:\$HOME|\$DDHOME|\$DRUGPATH)/[^\s;'\"#]+|[A-Za-z0-9_./$-]+\.(?:sh|pl|ctl))"
)
VAR_RE = re.compile(r"(?:\$HOME|\$DDHOME|\$DRUGPATH)/[A-Za-z0-9_./$-]+\.(?:sh|pl|ctl)")
ABS_RE = re.compile(r"(/appl/pbrc/home/pbrcadm/[A-Za-z0-9_./$-]+\.(?:sh|pl|ctl))")
LOGDIR_RE = re.compile(r"(/appl/pbrc/home/pbrcadm/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*)/log/")
DATADIR_RE = re.compile(r"(/appl/pbrc/home/pbrcadm/[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*)/data\b")
GREP_CMD = (
    "for spec in "
    "/appl/pbrc/home/pbrcadm/drugintf/*.sh "
    "/appl/pbrc/home/pbrcadm/drugintf/*.pl "
    "/appl/pbrc/home/pbrcadm/ddintf/*.sh "
    "/appl/pbrc/home/pbrcadm/ddintf/*.pl "
    "/appl/pbrc/home/pbrcadm/script/*.sh; do "
    '[ -f "$spec" ] || continue; '
    "grep -l -i -E 'f6_ora|ddf6intf|startf6|DC-TRX' \"$spec\"; "
    "done"
)


class AuthStop(Exception):
    def __init__(self, host, username):
        super().__init__(f"Authentication failed for {username}@{host}")


class MissingPassword(Exception):
    def __init__(self, host):
        super().__init__(f"{SERVERS_PATH.name} has no password for {host}")


class ConnectionStop(Exception):
    pass


_ATTEMPTED = set()


class ReadOnlySftp:
    def __init__(self, sftp):
        self._sftp = sftp

    def listdir_attr(self, path):
        return self._sftp.listdir_attr(path)

    def get_bytes(self, remote_path):
        with self._sftp.open(remote_path, "rb") as remote:
            return remote.read()

    def get(self, remote_path, local_path):
        local_path.parent.mkdir(parents=True, exist_ok=True)
        partial = local_path.with_name(local_path.name + ".partial")
        with self._sftp.open(remote_path, "rb") as remote:
            with partial.open("wb") as local:
                while True:
                    block = remote.read(1024 * 1024)
                    if not block:
                        break
                    local.write(block)
        partial.replace(local_path)

    def close(self):
        self._sftp.close()

    def __getattr__(self, name):
        raise PermissionError(f"refusing remote {name}: this pull is read-only")


def log(message):
    print(f"{datetime.now():%Y-%m-%d %H:%M:%S} {message}", flush=True)


def login_for_host(host):
    if not SERVERS_PATH.is_file():
        raise SystemExit(f"Missing {SERVERS_PATH}")
    data = json.loads(SERVERS_PATH.read_text(encoding="utf-8"))
    account = data.get(host) if isinstance(data, dict) else None
    if not isinstance(account, dict):
        raise MissingPassword(host)
    username = str(account.get("username") or "").strip()
    password = account.get("password", "")
    password = password.strip() if isinstance(password, str) else ""
    port = int(account.get("port", PORT))
    if not username or not password:
        raise MissingPassword(host)
    return username, password, port


def hosts_for(only_host):
    if only_host and only_host not in PROD_HOSTS:
        raise SystemExit("--host must be cdcpbr01 or cdcpbr02")
    return (only_host,) if only_host else PROD_HOSTS


def live_lines(text):
    lines = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        lines.append(line)
    return lines


def check_remote(path):
    if path != HOME and not path.startswith(ALLOWED_ROOT + "/"):
        raise SystemExit(f"refusing a path outside {ALLOWED_ROOT}: {path}")
    if ".." in Path(path).parts:
        raise SystemExit(f"refusing a parent path: {path}")
    return path


def sensitive(path):
    name = Path(path).name
    return name.startswith("environment.") or name in (".profile", ".netrc", ".kshrc")


def resolve_token(token, remote_dir):
    token = token.strip("'\"")
    if token.startswith("$HOME/"):
        return HOME + token[len("$HOME"):]
    if token.startswith("$DDHOME/"):
        return DD + token[len("$DDHOME"):]
    if token.startswith("$DRUGPATH/"):
        return DRUG + token[len("$DRUGPATH"):]
    if token.startswith("/"):
        return token
    if token.startswith("$") or not remote_dir:
        return ""
    return remote_dir.rstrip("/") + "/" + token


def f6_path(path):
    low = path.lower()
    if F7_ONLY_RE.search(low) and not F6_LINE_RE.search(low):
        return False
    return bool(F6_LINE_RE.search(low))


def f6_crontab_lines(text):
    kept = []
    for line in live_lines(text):
        body = line.split("#", 1)[0]
        if F7_ONLY_RE.search(body) and not F6_LINE_RE.search(body):
            continue
        if F6_LINE_RE.search(body):
            kept.append(line)
    return kept


def paths_in_text(text, remote_dir=""):
    found = []
    for line in live_lines(text):
        body = line.split("#", 1)[0]
        tokens = [match.group(1) for match in CALL_RE.finditer(body)]
        tokens.extend(match.group(0) for match in VAR_RE.finditer(body))
        for token in tokens:
            path = resolve_token(token, remote_dir)
            if path and path not in found:
                found.append(path)
        for match in ABS_RE.finditer(body):
            path = match.group(1)
            if path not in found:
                found.append(path)
    return found


def is_script_name(name):
    low = name.lower()
    if not low.endswith((".sh", ".pl", ".ctl", ".ini")):
        return False
    return "f6" in low or "ddf6" in low


def dates_in(name):
    eight = re.findall(r"20\d{6}", name)
    if eight:
        return [(item, "%Y%m%d") for item in eight]
    six = re.findall(r"(?<!\d)(\d{6})(?!\d)", name)
    return [(item, "%y%m%d") for item in six]


def in_window(name, start, end, mtime=None):
    dated = dates_in(name)
    if dated:
        for item, fmt in dated:
            stamp = datetime.strptime(item, fmt)
            if start <= stamp <= end:
                return True
        return False
    if mtime is None:
        return False
    stamp = datetime.fromtimestamp(mtime)
    day = datetime(stamp.year, stamp.month, stamp.day)
    return start <= day <= end


def is_pms_data(name, start, end, mtime=None):
    if not name.upper().startswith("DC-TRX."):
        return False
    if name.lower().endswith(".log"):
        return False
    return in_window(name, start, end, mtime)


def is_f6_log(name, start, end, mtime=None):
    low = name.lower()
    if ".bak" in low or "_brian" in low or low.endswith(".list.z"):
        return False
    if low.startswith("f6except") or low.startswith("f6complete"):
        return True
    if low.startswith("tmp_check_f6") or low.startswith("_bcpcount_f6"):
        return True
    dated = (
        (low.startswith("dc-trx.") and ".log" in low)
        or low.startswith("f6dataload.")
        or low.startswith("f6post_ora.")
        or low.startswith("f6postresults.")
        or low.startswith("startf6")
        or low.startswith("archive_f6")
    )
    if not dated:
        return False
    return in_window(name, start, end, mtime)


def dirs_in(text):
    logs = []
    data = []
    for match in LOGDIR_RE.finditer(text):
        logs.append(match.group(1) + "/log")
    for match in DATADIR_RE.finditer(text):
        data.append(match.group(1) + "/data")
    return logs, data


def connect_once(host, username, password, port):
    """One TCP connect and one password. No second address and no fallback auth."""
    key = (host, port, username)
    if key in _ATTEMPTED:
        raise SystemExit(f"Refusing a second login attempt for {username}@{host}")
    _ATTEMPTED.add(key)
    infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
    if not infos:
        raise ConnectionStop(f"connection failed for {username}@{host}: no IPv4 address")
    family, socktype, proto, _canon, address = infos[0]
    sock = socket.socket(family, socktype, proto)
    sock.settimeout(CONNECT_TIMEOUT)
    try:
        sock.connect(address)
    except Exception as exc:
        sock.close()
        raise ConnectionStop(
            f"connection failed for {username}@{host}: {type(exc).__name__}: {exc}"
        ) from None
    transport = None
    try:
        transport = paramiko.Transport(sock)
        transport.banner_timeout = CONNECT_TIMEOUT
        transport.auth_timeout = CONNECT_TIMEOUT
        transport.start_client(timeout=CONNECT_TIMEOUT)
        transport.auth_password(username, password, fallback=False)
    except paramiko.AuthenticationException:
        if transport is not None:
            transport.close()
        else:
            sock.close()
        raise AuthStop(host, username) from None
    except Exception as exc:
        if transport is not None:
            transport.close()
        else:
            sock.close()
        raise ConnectionStop(
            f"connection failed for {username}@{host}: {type(exc).__name__}: {exc}"
        ) from None
    sock.settimeout(None)
    client = paramiko.SSHClient()
    client._transport = transport
    return client


def remote_text(client, command):
    stdin, stdout, stderr = client.exec_command(command)
    stdin.close()
    text = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace").strip()
    code = stdout.channel.recv_exit_status()
    return code, text, err


def read_crontab(client):
    code, text, err = remote_text(client, "crontab -l")
    if code != 0:
        raise SystemExit(f"crontab -l failed ({code}): {err}")
    return text


def read_grep(client):
    code, text, err = remote_text(client, GREP_CMD)
    if code not in (0, 1):
        log(f"grep found nothing usable ({code}): {err}")
        return []
    paths = []
    for line in text.splitlines():
        path = line.strip()
        if path.startswith(ALLOWED_ROOT + "/"):
            paths.append(path)
    return paths


def window_for(days, today):
    end = datetime.strptime(today, "%Y%m%d")
    start = end - timedelta(days=days - 1)
    return start, end


def regular_files(sftp, folder):
    try:
        entries = sftp.listdir_attr(check_remote(folder))
    except FileNotFoundError:
        log(f"missing {folder}")
        return []
    except OSError as exc:
        log(f"skip {folder}: {exc}")
        return []
    found = []
    for entry in entries:
        mode = entry.st_mode or 0
        try:
            is_file = stat.S_ISREG(mode) and not stat.S_ISLNK(mode)
        except OverflowError:
            is_file = False
        if is_file:
            found.append(entry)
    return found


def output_dir(host, stamp):
    return OUT / "out_prod" / host / stamp


def local_for(host, stamp, remote):
    root = output_dir(host, stamp).resolve()
    prefix = HOME + "/"
    if remote.startswith(prefix):
        relative = Path(remote[len(prefix):])
    else:
        relative = Path(Path(remote).name)
    dest = (root / relative).resolve()
    if dest != root and root not in dest.parents:
        raise SystemExit(f"local path escapes the output folder: {remote}")
    return dest


def save_bytes(dest, data):
    dest.parent.mkdir(parents=True, exist_ok=True)
    partial = dest.with_name(dest.name + ".partial")
    partial.write_bytes(data)
    partial.replace(dest)


def pull(days, dry_run, only_host):
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    ready = []
    for host in hosts_for(only_host):
        try:
            username, password, port = login_for_host(host)
        except MissingPassword:
            log(f"NO PASSWORD for {host}. Login was not attempted.")
            continue
        ready.append((host, username, password, port))
    if not ready:
        raise SystemExit("No server had a password. Nothing was contacted.")
    for host, username, password, port in ready:
        pull_host(host, username, password, port, days, dry_run, stamp)


def remote_parent(remote):
    if "/" not in remote:
        return ""
    return remote.rsplit("/", 1)[0]


def consider(path, pending, seen, force=False):
    if not path or path in seen:
        return
    try:
        path = check_remote(path)
    except SystemExit as exc:
        log(f"skip {exc}")
        return
    if sensitive(path) or not (force or f6_path(path)):
        log(f"skip {path}")
        return
    if path not in pending:
        pending.append(path)


def pull_host(host, username, password, port, days, dry_run, stamp):
    today = datetime.now().strftime("%Y%m%d")
    start, end = window_for(days, today)
    log(f"login {username}@{host}")
    client = connect_once(host, username, password, port)
    log(f"LOGIN SUCCESS {username}@{host}")
    sftp = None
    try:
        crontab = read_crontab(client)
        kept = f6_crontab_lines(crontab)
        if kept:
            for line in kept:
                log(f"crontab {line}")
        else:
            log(f"crontab on {host} has no live F6 line")
        pending = []
        seen = set()
        for path in paths_in_text("\n".join(kept)):
            consider(path, pending, seen)
        for path in read_grep(client):
            consider(path, pending, seen, force=True)
        tune = client.get_transport()
        if tune is not None:
            tune.default_window_size = 16 * 1024 * 1024
        sftp = ReadOnlySftp(client.open_sftp())
        for folder in LIST_DIRS:
            for entry in regular_files(sftp, folder):
                if is_script_name(entry.filename):
                    consider(folder + "/" + entry.filename, pending, seen)
        scripts = []
        missing = []
        log_dirs = [DD + "/log", DRUG + "/log"]
        data_dirs = [DD + "/data"]
        while pending:
            remote = pending.pop(0)
            if remote in seen:
                continue
            if len(seen) >= MAX_SCRIPTS:
                raise SystemExit(f"stopping at {MAX_SCRIPTS} scripts")
            seen.add(remote)
            try:
                data = sftp.get_bytes(remote)
            except FileNotFoundError:
                missing.append(remote)
                log(f"missing {remote}")
                continue
            except OSError as exc:
                missing.append(remote)
                log(f"skip {remote}: {exc}")
                continue
            text = data.decode("utf-8", "replace")
            scripts.append((remote, data, len(data)))
            log(f"script {remote} ({len(data)} bytes)")
            for path in paths_in_text(text, remote_parent(remote)):
                consider(path, pending, seen)
            for match in LIST_RE.finditer(text):
                listed = resolve_token(match.group(0), "")
                if listed and not (F7_ONLY_RE.search(listed) and not F6_LINE_RE.search(listed)):
                    consider(listed, pending, seen, force=True)
            if "~/log/" in text or "$HOME/log/" in text:
                home_log = HOME + "/log"
                if home_log not in log_dirs:
                    log_dirs.append(home_log)
            extra_logs, extra_data = dirs_in(text)
            for folder in extra_logs:
                if folder not in log_dirs:
                    log_dirs.append(folder)
            for folder in extra_data:
                if folder not in data_dirs:
                    data_dirs.append(folder)
        chosen = []
        skipped = []
        for folder, kind, pred in (
            [(folder, "data", is_pms_data) for folder in data_dirs]
            + [(folder, "log", is_f6_log) for folder in log_dirs]
        ):
            for entry in regular_files(sftp, folder):
                mtime = entry.st_mtime
                if not pred(entry.filename, start, end, mtime):
                    continue
                remote = check_remote(folder.rstrip("/") + "/" + entry.filename)
                size = entry.st_size or 0
                if size > MAX_BYTES:
                    skipped.append({"remote": remote, "bytes": size, "kind": kind})
                    log(f"skip large {kind} {remote} ({size} bytes)")
                    continue
                chosen.append((remote, kind, size))
                log(f"{kind} {remote} ({size} bytes)")
        if dry_run:
            log(f"dry-run: {len(scripts)} scripts, {len(chosen)} data and log files not saved")
            return
        folder = output_dir(host, stamp)
        saved = []
        for remote, data, size in scripts:
            save_bytes(local_for(host, stamp, remote), data)
            saved.append({"remote": remote, "bytes": size, "kind": "script"})
        for remote, kind, size in chosen:
            sftp.get(remote, local_for(host, stamp, remote))
            saved.append({"remote": remote, "bytes": size, "kind": kind})
        manifest = {
            "host": host,
            "pulled": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "stamp": stamp,
            "days": days,
            "window": [start.strftime("%Y-%m-%d"), end.strftime("%Y-%m-%d")],
            "crontab": kept,
            "missing": missing,
            "skipped_large": skipped,
            "files": saved,
        }
        cron_body = ("\n".join(kept) + "\n").encode("utf-8") if kept else b"# no live F6 crontab line\n"
        save_bytes(folder / "crontab.txt", cron_body)
        save_bytes(folder / "manifest.json", json.dumps(manifest, indent=2).encode("utf-8"))
        log(f"saved under {folder}")
    finally:
        if sftp is not None:
            sftp.close()
        client.close()


def self_test():
    cron = """
# 00 06 * * * ksh /appl/pbrc/home/pbrcadm/ddintf/ddf6intf_new_ora.sh OLD
00 06 * * * ksh /appl/pbrc/home/pbrcadm/ddintf/ddf6intf_new_ora.sh CPBR1F1 PYN 20261209
20 07 * * * ksh /appl/pbrc/home/pbrcadm/drugintf/f6_ora.sh CPBR1F1
30 18 * * * ksh /appl/pbrc/home/pbrcadm/script/pbdayend_new.sh SP1 NB1
00 13 * * * ksh /appl/pbrc/home/pbrcadm/ddintf/f7mail_new_ora.sh
"""
    kept = f6_crontab_lines(cron)
    assert len(kept) == 2, kept
    assert paths_in_text("\n".join(kept)) == [
        DD + "/ddf6intf_new_ora.sh",
        DRUG + "/f6_ora.sh",
    ], paths_in_text("\n".join(kept))
    sample = """
DDHOME=$HOME/ddintf
DD_CTL=$DDHOME/f6_load.ctl
perl $DRUGPATH/f6_ora.pl "$PARAM"
ksh $HOME/drugintf/fcs_drugintf_new_ora.sh
ksh /appl/pbrc/home/pbrcadm/ddintf/ddf6intf_new.sh
LOGFILE=$DDHOME/log/DC-TRX.$INPUT_DTE.$INPUT_SRV.log
"""
    refs = paths_in_text(sample, DD)
    assert DD + "/f6_load.ctl" in refs, refs
    assert DRUG + "/f6_ora.pl" in refs, refs
    assert DD + "/ddf6intf_new.sh" in refs, refs
    assert DRUG + "/fcs_drugintf_new_ora.sh" in refs, refs
    assert not f6_path(DRUG + "/fcs_drugintf_new_ora.sh")
    assert not f6_path(DD + "/f7mail_new_ora.sh")
    assert f6_path(DD + "/f6_load.ctl")
    logs, data = dirs_in(sample.replace("$DDHOME", DD))
    assert DD + "/log" in logs, logs
    start, end = window_for(5, "20261209")
    assert is_f6_log("startf6_new_ora.20261208.log", start, end)
    assert is_f6_log("archive_f6_data.20261208", start, end)
    assert not is_f6_log("f6complete.list.Z", start, end)
    assert not is_f6_log("f6complete.list.bakk.Z", start, end)
    assert is_pms_data("DC-TRX.20261209.VH", start, end)
    assert is_pms_data("DC-TRX.20261205.VH.cnt", start, end)
    assert not is_pms_data("DC-TRX.20261204.VH", start, end)
    assert not is_pms_data("DC-TRX.20261209.VH.log", start, end)
    assert is_f6_log("f6post_ora.CPBR1F1.261209.log", start, end)
    assert is_f6_log("F6DATALOAD.20261209.CPBR1F1.log", start, end)
    assert not is_f6_log("f6post_ora.CPBR1F1.261204.log", start, end)
    assert is_f6_log("f6exceptN_ora.list", start, end)
    assert is_script_name("f6_ora.sh")
    assert is_script_name("ddf6intf_new_ora.sh")
    assert is_script_name("f6_load.ctl")
    assert not is_script_name("pbdayend_new.sh")
    assert sensitive(HOME + "/script/environment.CPBR1F1")
    assert hosts_for(None) == PROD_HOSTS
    assert hosts_for("cdcpbr02") == ("cdcpbr02",)
    log("self-test passed")


def main():
    parser = argparse.ArgumentParser(description="Read-only pull of F6 scripts, logs, and PMS dispense files.")
    parser.add_argument("--host", choices=list(PROD_HOSTS), help="One production server. The default is both.")
    parser.add_argument("--days", type=int, default=5, help="How many dates of PMS files and logs to keep, including today. The default is 5.")
    parser.add_argument("--dry-run", action="store_true", help="Log in, list the files, and do not save them.")
    parser.add_argument("--self-test", action="store_true", help="Check the script reader without logging in.")
    args = parser.parse_args()
    if args.days < 1:
        raise SystemExit("--days must be 1 or more")
    if args.self_test:
        self_test()
        return
    try:
        pull(args.days, args.dry_run, args.host)
    except AuthStop as exc:
        log(f"LOGIN FAILED {exc}. No retry.")
        sys.exit(2)
    except (ConnectionStop, socket.error, paramiko.SSHException, TimeoutError) as exc:
        log(f"LOGIN FAILED {exc}. No retry.")
        sys.exit(2)


if __name__ == "__main__":
    main()
