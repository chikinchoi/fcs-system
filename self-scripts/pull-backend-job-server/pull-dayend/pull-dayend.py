"""Download drug-interface day-end scripts and logs. Read-only.

SIT, AAT, and FPS run on cdcdev04. Production runs on cdcpbr01 and cdcpbr02.
Login is read from self-scripts/pull-backend-job-server/servers.local.json.
A missing password does not log in. A failed login stops at once and is not
tried again, and the other production server is not contacted.

On cdcdev04 the run keeps drug_interface_sit.sh, drug_interface_aat.sh, or
drug_interface_vh.sh. On cdcpbr01 and cdcpbr02 the live crontab starts
pbdayend_new.sh. That script starts process_queue_by_job_new.sh for DRUGINTF,
which runs pbrc_drugintf_new.sh. An ORA row then runs fcs_drugintf_new_ora.sh,
and any other server type runs fcs_drugintf_new.sh. The pull keeps those
scripts, the ini files, server lists, jars, and Perl files they name, and the
environment files and logs.
SFI, SDC, monitor, cutoff, and restart lines are left on the server.

SIT files go to out_sit. AAT files go to out_aat. FPS files go to out_fps.
Production files go to out_prod/cdcpbr01 or out_prod/cdcpbr02. Each run adds a
timestamp folder.

The script opens one TCP connection per server and sends the password once.
It does not try another address, another login, or keyboard-interactive auth.
Nothing is uploaded, deleted, renamed, or executed on the server.

  py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py sit
  py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py aat
  py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py fps
  py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py prod
  py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py prod --host cdcpbr01
"""

import argparse
import json
import os
import re
import socket
import stat
import sys
from datetime import datetime, timedelta
from pathlib import Path

import paramiko

HOST = "cdcdev04"
PROD_HOSTS = ("cdcpbr01", "cdcpbr02")
USER = "pbrcadm"
PORT = 22
DRUG = "/appl/pbrc/home/pbrcadm/drugintf"
SCRIPT = "/appl/pbrc/home/pbrcadm/script"
PROFILE = "/appl/pbrc/home/pbrcadm/.profile"
HOME = "/appl/pbrc/home/pbrcadm"
ALLOWED_ROOT = "/appl/pbrc/home/pbrcadm"
CONNECT_TIMEOUT = 20
MAX_FILES = 80
DAYEND_JOBS = ("drug_interface_vh.sh", "drug_interface_aat.sh", "drug_interface_sit.sh")
ENV_JOBS = {
    "sit": "drug_interface_sit.sh",
    "aat": "drug_interface_aat.sh",
    "fps": "drug_interface_vh.sh",
}

HERE = Path(__file__).resolve().parent
OUT = Path(r"D:\FCS\self-scripts-output\pull-backend-job-server\pull-dayend")
SERVERS_PATH = HERE.parent / "servers.local.json"

KSH_RE = re.compile(
    r"(?:^|[\s;])ksh\s+(\$DRUGPATH/[^\s;#]+\.sh|\$HOME/drugintf/[^\s;#]+\.sh|/[^\s;#]+\.sh|[A-Za-z0-9_.-]+\.sh)"
)
ENV_RE = re.compile(r"(?:^|\s)\.\s+\$ENVDIR/(environment\.[A-Za-z0-9_]+)")
INI_RE = re.compile(r"iniFileName\s+([A-Za-z0-9_.-]+\.ini)")
LIST_RE = re.compile(r"(\$DRUGPATH|\$HOME/drugintf)?/?([A-Za-z0-9_.-]*fcs\.server[A-Za-z0-9_.-]*\.list)")
JAR_RE = re.compile(r"(?:\$DRUGPATH|\.)/([A-Za-z0-9_.-]+\.jar)")
PL_RE = re.compile(r"(/appl/pbrc/home/pbrcadm/drugintf/[A-Za-z0-9_.-]+\.pl)")
LOG_ASSIGN_RE = re.compile(
    r"^(?:LOGFILE|EXCEPTLIST|COMPLETELIST)=(\$DRUGPATH|\$HOME/drugintf)/log/(\S+)"
)
ENVDIR_RE = re.compile(r"^ENVDIR=(\S+)")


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


def typed_passwords():
    raw = os.environ.get("DAYEND_PASSWORDS", "")
    if not raw:
        return None
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise SystemExit("DAYEND_PASSWORDS is not an object")
    return data


def login_for_host(host):
    if not SERVERS_PATH.is_file():
        raise SystemExit(f"Missing {SERVERS_PATH}")
    data = json.loads(SERVERS_PATH.read_text(encoding="utf-8"))
    account = data.get(host) if isinstance(data, dict) else None
    if not isinstance(account, dict):
        raise MissingPassword(host)
    username = str(account.get("username") or "").strip()
    port = int(account.get("port", PORT))
    typed = typed_passwords()
    if typed is not None:
        password = typed.get(host, "")
    else:
        password = account.get("password", "")
    password = password.strip() if isinstance(password, str) else ""
    if not username or not password:
        raise MissingPassword(host)
    return username, password, port


def hosts_for(environment, only_host):
    if environment == "prod":
        if only_host and only_host not in PROD_HOSTS:
            raise SystemExit("--host must be cdcpbr01 or cdcpbr02")
        return (only_host,) if only_host else PROD_HOSTS
    if only_host:
        raise SystemExit("--host is only used with prod")
    return (HOST,)


def live_lines(text):
    lines = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        lines.append(line)
    return lines


def resolve_drug(token):
    if token.startswith("$DRUGPATH/"):
        return DRUG + token[len("$DRUGPATH"):]
    if token.startswith("$HOME/drugintf/"):
        return DRUG + token[len("$HOME/drugintf"):]
    if token.startswith("/"):
        return token
    return DRUG + "/" + token


def check_remote(path):
    if not path.startswith(ALLOWED_ROOT + "/") and path != PROFILE:
        raise SystemExit(f"refusing a path outside {ALLOWED_ROOT}: {path}")
    if ".." in Path(path).parts:
        raise SystemExit(f"refusing a parent path: {path}")
    return path


def references_in(text):
    """Scripts, lists, ini files, environment files, and log names in one script."""
    scripts = []
    lists = []
    inis = []
    envs = []
    logs = []
    for line in live_lines(text):
        for match in KSH_RE.finditer(line):
            scripts.append(resolve_drug(match.group(1)))
        for match in ENV_RE.finditer(line):
            envs.append(match.group(1))
        for match in INI_RE.finditer(line):
            inis.append(resolve_drug(match.group(1)))
        if "pbrc.drugintf_ora." in line and "iniFileName" not in line:
            inis.append(resolve_drug("DrugIntfOra.ini"))
        elif "pbrc.drugintf." in line and "iniFileName" not in line:
            inis.append(resolve_drug("DrugIntf.ini"))
        for match in LIST_RE.finditer(line):
            prefix, name = match.group(1), match.group(2)
            lists.append(resolve_drug((prefix + "/" if prefix else "") + name))
        for match in JAR_RE.finditer(line):
            scripts.append(DRUG + "/" + match.group(1))
        for match in PL_RE.finditer(line):
            scripts.append(check_remote(match.group(1)))
        body = line.split("#", 1)[0]
        match = LOG_ASSIGN_RE.match(body.strip())
        if match:
            logs.append(match.group(2))
    return scripts, lists, inis, envs, logs


def chain_next(remote, text, environment):
    """Production follows only the DRUGINTF queue. Other jobs stay on the server."""
    if environment != "prod":
        return references_in(text)
    name = Path(remote).name
    if name == "pbdayend_new.sh":
        for line in live_lines(text):
            if "DRUGINTF" in line and "process_queue_by_job_new.sh" in line:
                return [SCRIPT + "/process_queue_by_job_new.sh"], [], [], [], []
        return [], [], [], [], []
    if name == "process_queue_by_job_new.sh":
        armed = False
        for line in live_lines(text):
            if 'JOBID = "DRUGINTF"' in line or "JOBID = 'DRUGINTF'" in line:
                armed = True
                continue
            if armed and line.startswith("if "):
                break
            if armed and "pbrc_drugintf_new.sh" in line:
                return [DRUG + "/pbrc_drugintf_new.sh"], [], [], [], []
        return [], [], [], [], []
    return references_in(text)


def jobs_for(environment):
    if not environment:
        return DAYEND_JOBS
    return (ENV_JOBS[environment],)


def crontab_scripts(text, environment=""):
    if environment == "prod":
        found = []
        for line in live_lines(text):
            body = line.split("#", 1)[0]
            for match in re.finditer(r"(/appl/pbrc/home/pbrcadm/script/pbdayend_new\.sh)\b", body):
                path = check_remote(match.group(1))
                if path not in found:
                    found.append(path)
        return found
    found = []
    for line in live_lines(text):
        for name in DAYEND_JOBS:
            if line.endswith(name) or f"/{name}" in line.split("#", 1)[0]:
                for match in re.finditer(r"(/appl/pbrc/home/pbrcadm/\S+\.sh)", line):
                    if match.group(1).endswith(name):
                        found.append(check_remote(match.group(1)))
    return found


def bucket_for(path, environment=""):
    if environment == "prod":
        return "out_prod"
    name = Path(path).name
    if "_sit" in name or name in ("environment.CPBR0P1", "DrugIntfOra_sit.ini"):
        return "out_sit"
    if "_aat" in name or name in ("environment.PAYHATS2", "DrugIntfOra_aat.ini"):
        return "out_aat"
    return "out_fps"


def envdir_from_profile(text):
    for line in live_lines(text):
        match = ENVDIR_RE.match(line.split(";", 1)[0].strip())
        if match:
            value = match.group(1).strip("'\"")
            if value.startswith("$HOME"):
                value = HOME + value[len("$HOME"):]
            return value
    return ""


def hospital_named(name, hospital):
    if not hospital:
        return True
    return re.search(r"(^|[._])" + re.escape(hospital) + r"([._]|$)", name) is not None


def log_targets(patterns, names, today, days, hospital=""):
    """Map each log name to the environment folder of the script that names it.

    A longer prefix wins, so drugintf. does not also take drugintf_ora_sit.
    """
    start = datetime.strptime(today, "%Y%m%d") - timedelta(days=days - 1)
    end = datetime.strptime(today, "%Y%m%d")
    chosen = {}
    for name in names:
        if name in (".", "..") or not hospital_named(name, hospital):
            continue
        scores = {}
        for pattern, bucket in patterns:
            score = 0
            if "$" not in pattern and name == pattern:
                score = 1000
            elif "$" in pattern:
                prefix = pattern.split("$", 1)[0]
                dates = re.findall(r"(20\d{6})", name)
                in_window = any(start <= datetime.strptime(item, "%Y%m%d") <= end for item in dates)
                if prefix and name.startswith(prefix) and in_window:
                    score = len(prefix)
            if score:
                scores[bucket] = max(scores.get(bucket, 0), score)
        if not scores:
            continue
        top = max(scores.values())
        buckets = [bucket for bucket, score in scores.items() if score == top]
        if set(buckets) == {"out_aat", "out_fps"}:
            if name.startswith("drugintf.") and not name.startswith("drugintf_"):
                buckets = ["out_aat"]
        chosen[name] = buckets
    return chosen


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


def read_crontab(client):
    stdin, stdout, stderr = client.exec_command("crontab -l")
    stdin.close()
    text = stdout.read().decode("utf-8", "replace")
    err = stderr.read().decode("utf-8", "replace").strip()
    code = stdout.channel.recv_exit_status()
    if code != 0:
        raise SystemExit(f"crontab -l failed ({code}): {err}")
    return text


def output_dir(bucket, host, stamp):
    folder = OUT / bucket
    if bucket == "out_prod":
        folder = folder / host
    return folder / stamp


def local_for(bucket, stamp, remote, kind, host):
    root = output_dir(bucket, host, stamp).resolve()
    name = Path(remote).name
    relative = Path("log") / name if kind == "log" else Path(name)
    dest = (root / relative).resolve()
    if dest != root and root not in dest.parents:
        raise SystemExit(f"local path escapes the output folder: {remote}")
    return dest


def save_bytes(dest, data):
    dest.parent.mkdir(parents=True, exist_ok=True)
    partial = dest.with_name(dest.name + ".partial")
    partial.write_bytes(data)
    partial.replace(dest)


def pull(days, dry_run, environment, only_host, hospital=""):
    hosts = hosts_for(environment, only_host)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    ready = []
    for host in hosts:
        try:
            username, password, port = login_for_host(host)
        except MissingPassword:
            log(f"NO PASSWORD for {host}. Login was not attempted.")
            continue
        ready.append((host, username, password, port))
    if not ready:
        raise SystemExit("No server had a password. Nothing was contacted.")
    for host, username, password, port in ready:
        pull_host(host, username, password, port, days, dry_run, environment, stamp, hospital)


def pull_host(host, username, password, port, days, dry_run, environment, stamp, hospital=""):
    wanted = "out_prod" if environment == "prod" else ("out_" + environment if environment else "")
    jobs = jobs_for(environment) if environment != "prod" else ()
    log(f"login {username}@{host}" + (f" {environment}" if environment else ""))
    client = connect_once(host, username, password, port)
    log(f"LOGIN SUCCESS {username}@{host}")
    sftp = None
    saved = []
    try:
        crontab = read_crontab(client)
        scripts = crontab_scripts(crontab, environment)
        if environment != "prod":
            scripts = [path for path in scripts if any(path.endswith("/" + name) for name in jobs)]
        names_kept = {Path(path).name for path in scripts}
        kept = [line for line in live_lines(crontab) if any(name in line for name in names_kept)]
        if not scripts:
            if environment == "prod":
                raise SystemExit(f"crontab on {host} has no live pbdayend_new.sh")
            raise SystemExit(f"crontab on {host} has no drug-interface day-end script")
        tune = client.get_transport()
        if tune is not None:
            tune.default_window_size = 16 * 1024 * 1024
        sftp = ReadOnlySftp(client.open_sftp())
        pending = list(scripts)
        seen = set()
        missing = []
        log_patterns = []
        env_names = []
        while pending:
            remote = pending.pop(0)
            try:
                remote = check_remote(remote)
            except SystemExit as exc:
                log(f"skip {exc}")
                continue
            if remote in seen or remote in missing:
                continue
            if len(seen) >= MAX_FILES:
                raise SystemExit(f"stopping at {MAX_FILES} files")
            try:
                data = sftp.get_bytes(remote)
            except FileNotFoundError:
                missing.append(remote)
                log(f"missing {remote}")
                continue
            seen.add(remote)
            bucket = bucket_for(remote, environment)
            text = data.decode("utf-8", "replace")
            more, lists, inis, envs, logs = chain_next(remote, text, environment)
            pending.extend(more)
            pending.extend(lists)
            pending.extend(inis)
            env_names.extend(envs)
            log_patterns.extend((pattern, bucket) for pattern in logs)
            if not wanted or bucket == wanted:
                saved.append((remote, data, bucket))
                log(f"{bucket} script {remote}")
            else:
                log(f"skip {bucket} script {remote}")
        if environment == "prod" and DRUG + "/pbrc_drugintf_new.sh" not in seen:
            raise SystemExit(f"{host} day-end chain did not reach pbrc_drugintf_new.sh")
        profile = sftp.get_bytes(PROFILE)
        envdir = envdir_from_profile(profile.decode("utf-8", "replace"))
        if not envdir:
            raise SystemExit("ENVDIR was not found in .profile")
        for name in sorted(set(env_names)):
            remote = check_remote(envdir.rstrip("/") + "/" + name)
            if remote in seen:
                continue
            seen.add(remote)
            bucket = bucket_for(remote, environment)
            if wanted and bucket != wanted:
                log(f"skip {bucket} env {remote}")
                continue
            saved.append((remote, sftp.get_bytes(remote), bucket))
            log(f"{bucket} env {remote}")
        log_dir = DRUG + "/log"
        entries = sftp.listdir_attr(log_dir)
        names = []
        regular = {}
        for entry in entries:
            mode = entry.st_mode or 0
            try:
                is_file = stat.S_ISREG(mode) and not stat.S_ISLNK(mode)
            except OverflowError:
                is_file = False
            if not is_file:
                continue
            names.append(entry.filename)
            regular[entry.filename] = entry
        today = datetime.now().strftime("%Y%m%d")
        if wanted:
            log_patterns = [(pattern, bucket) for pattern, bucket in log_patterns if bucket == wanted]
        chosen = log_targets(log_patterns, names, today, days, hospital)
        for name, buckets in chosen.items():
            entry = regular[name]
            log(f"{','.join(buckets)} log {name} ({entry.st_size} bytes)")
        if dry_run:
            log(f"dry-run: {len(saved)} scripts and env files, {len(chosen)} logs not saved")
            return
        by_bucket = {}
        for remote, data, bucket in saved:
            save_bytes(local_for(bucket, stamp, remote, "script", host), data)
            by_bucket.setdefault(bucket, {"files": [], "logs": []})
            by_bucket[bucket]["files"].append(remote)
        for name, buckets in chosen.items():
            remote = check_remote(log_dir + "/" + name)
            for bucket in buckets:
                sftp.get(remote, local_for(bucket, stamp, remote, "log", host))
                by_bucket.setdefault(bucket, {"files": [], "logs": []})
                by_bucket[bucket]["logs"].append(remote)
        manifest = {
            "host": host,
            "pulled": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "stamp": stamp,
            "environment": environment or "sit, aat, fps",
            "days": days,
            "hospital": hospital,
            "missing": missing,
            "folders": by_bucket,
        }
        body = json.dumps(manifest, indent=2).encode("utf-8")
        cron_text = ("\n".join(kept) + "\n").encode("utf-8")
        for bucket in by_bucket:
            folder = output_dir(bucket, host, stamp)
            save_bytes(folder / "crontab.txt", cron_text)
            save_bytes(folder / "manifest.json", body)
        log(f"saved under {output_dir(next(iter(by_bucket)), host, stamp).parent}")
    finally:
        if sftp is not None:
            sftp.close()
        client.close()


def self_test():
    sample = """
# ksh skipped.sh
ksh pbrc_drugintf_new.sh VH
ksh $DRUGPATH/fcs_drugintf_new_ora.sh $PBRCHOSP
ksh /appl/pbrc/home/pbrcadm/drugintf/sdcCreation_restart.sh
. $ENVDIR/environment.FCSORADB
grep P $DRUGPATH/fcs.server_new.list
LOGFILE=$DRUGPATH/log/drugintf_ora.$FCSHOSP.$BATCHDATE.log
EXCEPTLIST=$DRUGPATH/log/except.list
CLASSPATH=$DRUGPATH/drugintf.jar:$DRUGPATH/drugintf_ora.jar:./PBRCEncryptionLib.jar:$HOME/java/lib/ojdbc8.jar
PERL_SCRIPT="/appl/pbrc/home/pbrcadm/drugintf/fcsPUBatchGenRcpt.pl"
java -iniFileName DrugIntfOra.ini
java pbrc.drugintf_ora.DrugIntfProcA
java pbrc.drugintf.DrugIntfProcA
"""
    scripts, lists, inis, envs, logs = references_in(sample)
    assert scripts == [
        DRUG + "/pbrc_drugintf_new.sh",
        DRUG + "/fcs_drugintf_new_ora.sh",
        DRUG + "/sdcCreation_restart.sh",
        DRUG + "/drugintf.jar",
        DRUG + "/drugintf_ora.jar",
        DRUG + "/PBRCEncryptionLib.jar",
        DRUG + "/fcsPUBatchGenRcpt.pl",
    ], scripts
    assert lists == [DRUG + "/fcs.server_new.list"], lists
    assert inis == [DRUG + "/DrugIntfOra.ini", DRUG + "/DrugIntfOra.ini", DRUG + "/DrugIntf.ini"], inis
    assert envs == ["environment.FCSORADB"], envs
    assert logs == ["drugintf_ora.$FCSHOSP.$BATCHDATE.log", "except.list"], logs
    cron = """
# 00 18 * * * ksh /appl/pbrc/home/pbrcadm/drugintf/skipped.sh
00 18 * * * ksh /appl/pbrc/home/pbrcadm/drugintf/drug_interface_vh.sh
10 05 * * * ksh /appl/pbrc/home/pbrcadm/drugintf/sfi_dayend.sh
"""
    assert crontab_scripts(cron) == [DRUG + "/drug_interface_vh.sh"]
    prod_cron = """
#30 18 * * * ksh /appl/pbrc/home/pbrcadm/script/pbdayend_new.sh SP9 NB9
30 18 * * * ksh /appl/pbrc/home/pbrcadm/script/pbdayend_new.sh SP2 NB1
05 19 * * * ksh /appl/pbrc/home/pbrcadm/script/pbdayend_new.sh SP1 NB1
00 07 * * * ksh /appl/pbrc/home/pbrcadm/drugintf/drugintf_monitor.sh
"""
    assert crontab_scripts(prod_cron, "prod") == [SCRIPT + "/pbdayend_new.sh"]
    dayend = """
ksh $SCRPATH/process_queue_by_job_new.sh $SVR $NSVR $BATDATE OPASINTF &
ksh $SCRPATH/process_queue_by_job_new.sh $SVR $NSVR $BATDATE DRUGINTF &
ksh $SCRPATH/process_queue_by_job_new.sh $SVR $NSVR $BATDATE AEINTF &
"""
    assert chain_next(SCRIPT + "/pbdayend_new.sh", dayend, "prod")[0] == [
        SCRIPT + "/process_queue_by_job_new.sh"
    ]
    queue = """
if [ $JOBID = "OPASINTF" ]
then
  $OPASPATH/opasintf_java8.sh $SVR
fi
if [ $JOBID = "DRUGINTF" ]
then
  ##$DRUGPATH/pbrc_drugintf.sh $HOSP $BATCHDATE
  $DRUGPATH/pbrc_drugintf_new.sh $HOSP $BATCHDATE
fi
if [ $JOBID = "AEINTF" ]
then
  $AEPATH/aeintf_java8.sh $SVR
fi
"""
    assert chain_next(SCRIPT + "/process_queue_by_job_new.sh", queue, "prod")[0] == [
        DRUG + "/pbrc_drugintf_new.sh"
    ]
    names = log_targets(
        [
            ("drugintf_ora.$FCSHOSP.$BATCHDATE.log", "out_fps"),
            ("drugintf_ora_sit.$FCSHOSP.$BATCHDATE.log", "out_sit"),
            ("drugintf.$FCSHOSP.$BATCHDATE.log", "out_aat"),
            ("drugintf.$FCSHOSP.$BATCHDATE.log", "out_fps"),
            ("except.list", "out_fps"),
        ],
        [
            "drugintf_ora.VH.20261124.log",
            "drugintf_ora_sit.VH.20261124.log",
            "drugintf.QEH.20261124.log",
            "except.list",
            "other.log",
        ],
        "20261125",
        14,
    )
    assert names["drugintf_ora_sit.VH.20261124.log"] == ["out_sit"], names
    assert names["drugintf.QEH.20261124.log"] == ["out_aat"], names
    assert names["drugintf_ora.VH.20261124.log"] == ["out_fps"], names
    assert names["except.list"] == ["out_fps"], names
    only_qeh = log_targets(
        [("drugintf.$FCSHOSP.$BATCHDATE.log", "out_aat"), ("except.list", "out_fps")],
        ["drugintf.QEH.20261124.log", "drugintf.PMH.20261124.log", "except.list"],
        "20261125",
        14,
        "QEH",
    )
    assert list(only_qeh) == ["drugintf.QEH.20261124.log"], only_qeh
    assert "other.log" not in names
    assert bucket_for(DRUG + "/drug_interface_vh.sh") == "out_fps"
    assert bucket_for(DRUG + "/drug_interface_sit.sh") == "out_sit"
    assert bucket_for("environment.FCSORADB", "prod") == "out_prod"
    assert hosts_for("prod", None) == PROD_HOSTS
    assert hosts_for("prod", "cdcpbr02") == ("cdcpbr02",)
    assert hosts_for("sit", None) == (HOST,)
    assert jobs_for("sit") == ("drug_interface_sit.sh",)
    assert jobs_for("fps") == ("drug_interface_vh.sh",)
    assert jobs_for("") == DAYEND_JOBS
    assert envdir_from_profile("ENVDIR=$HOME/env; export ENVDIR\n") == HOME + "/env"
    log("self-test passed")


def main():
    parser = argparse.ArgumentParser(description="Read-only pull of drug-interface day-end scripts and logs.")
    parser.add_argument("environment", nargs="?", choices=["sit", "aat", "fps", "prod"], help="sit, aat, fps, or prod. Omit to pull SIT, AAT, and FPS.")
    parser.add_argument("--host", choices=list(PROD_HOSTS), help="One production server. Used only with prod.")
    parser.add_argument("--days", type=int, default=5, help="How many dates of logs to keep, including today. The default is 5.")
    parser.add_argument("--hospital", default="", help="Only logs for this hospital code, for example QEH.")
    parser.add_argument("--dry-run", action="store_true", help="Log in, list the files, and do not save them.")
    parser.add_argument("--self-test", action="store_true", help="Check the script reader without logging in.")
    args = parser.parse_args()
    if args.days < 1:
        raise SystemExit("--days must be 1 or more")
    hospital = args.hospital.strip().upper()
    if hospital and not re.fullmatch(r"[A-Z0-9]{2,6}", hospital):
        raise SystemExit("--hospital must be a hospital code such as QEH")
    if args.self_test:
        self_test()
        return
    try:
        pull(args.days, args.dry_run, args.environment, args.host, hospital)
    except AuthStop as exc:
        log(f"LOGIN FAILED {exc}. No retry.")
        sys.exit(2)
    except (ConnectionStop, socket.error, paramiko.SSHException, TimeoutError) as exc:
        log(f"LOGIN FAILED {exc}. No retry.")
        sys.exit(2)


if __name__ == "__main__":
    main()
