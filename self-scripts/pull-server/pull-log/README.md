# pull-log

Read-only download of FCS application logs. It replaces the FileZilla copy into `D:\FCS\remote-log`.

WinSCP lists the configured directories and downloads the named files. It does not upload, delete, rename, or change anything on the server. Reconnect is off. A failed password stops the run at once and is not tried again.

## Setup

`paramiko` is already used by `pull-sit-receipt-png`. If import fails:

```text
py -3 -m pip install paramiko
```

The scheduled job and the commands below use these three files. Login for every host is `self-scripts/pull-server/servers.local.json`, shared with the receipt pull. These three files are gitignored.

```text
self-scripts/pull-server/pull-log/sit.json
self-scripts/pull-server/pull-log/uat.json
self-scripts/pull-server/pull-log/prod.json
```

Paths match the log4j locations: `/appl/pbrcbar/log/fcs`, `/appl/pbrcbar/log/kiosk`, and `/appl/pbrcbar/log/fcshapay`. Hosts are `eaptst72a`, `eaptst72e`, `eapsrv76a`, `eapsrv76b`, `eapsrv78a`, and `eapsrv78b`.

An empty password is refused before any login. A host with no password of its own uses `servers.local.json`.

## Run

From the `fcs-system` folder:

```text
py -3 self-scripts/pull-server/pull-log/pull-log-winscp.py sit
py -3 self-scripts/pull-server/pull-log/pull-log-winscp.py uat
py -3 self-scripts/pull-server/pull-log/pull-log-winscp.py prod --primary 76
py -3 self-scripts/pull-server/pull-log/pull-log-winscp.py prod --primary 78
py -3 self-scripts/pull-server/pull-log/pull-log-winscp.py prod --all
```

`--dry-run` logs in once, lists the matching files, and does not download.

Run one environment at a time. `prod --primary 76` pulls 76a and 76b. `prod --primary 78` pulls 78a and 78b. `prod --all` pulls 76a, 76b, 78a, and 78b. The weekday task runs `pull-all.bat`, which pulls SIT, UAT, and `prod --all`. If a login fails, the run stops and the remaining hosts are not contacted. If a host does not answer, that host is reported and the next selected host is tried once.

## What it downloads

Each `files` entry is one current log. `rotated_days` also takes siblings in the same directory whose names start with that file plus a dot, when the remote modification time is inside the window. For one rotated day, the `.gz` is saved and the plain rotated names for that day are left on the server. A plain rotated file is saved only when that day has no `.gz` yet. The scheduled pull uses 14 so a file still on the server is copied before the server deletes it. A run from the FCS-system page passes `--days 1`, which overrides the json for that run. `pull-all.bat` does not pass `--days`, so the weekday task still uses 14. `0` downloads the current file only. At most 30 rotated siblings are taken per file. A local file of the same size is left in place. Files the server later removes stay on disk. Files already in the output folder are not deleted.

A rotated file keeps the local name and adds the remote suffix.

## Output

SIT goes to `D:\FCS\self-scripts-output\pull-server\pull-log\sit`. UAT goes to `D:\FCS\self-scripts-output\pull-server\pull-log\uat`. Production goes to `D:\FCS\self-scripts-output\pull-server\pull-log\prod`, with one folder per server:

```text
D:\FCS\self-scripts-output\pull-server\pull-log\prod\76a\
D:\FCS\self-scripts-output\pull-server\pull-log\prod\76b\
D:\FCS\self-scripts-output\pull-server\pull-log\prod\78a\
D:\FCS\self-scripts-output\pull-server\pull-log\prod\78b\
```

Each environment folder has `fcs`, `kiosk`, and `payha`. `fcs` holds `fcs_app.log` and `fcs_api.log`. `kiosk` holds `kiosk.log`. `payha` holds `fcshapay.log`. Rotated names stay in the same folder. The server folder is the only thing that distinguishes 76a from 76b. Change `local_dir` in the json to use another folder.

A download prints a line when it starts, about every 5 seconds while bytes are moving, and again when that file is saved. It is written to a `.partial` file and renamed only after it finishes. Ctrl+C deletes that partial file and does not log in again. The remote file is left untouched. `_pull_manifest.json` in the output folder lists what was saved. Passwords are not written there.

## Login

One password attempt per host. Key agent and key files are not used. A bad password exits with code 2 and the text `AUTHENTICATION FAILED`. The script does not reconnect that host and does not continue to the next host. A connection failure is also logged once as `No retry` and that host is not contacted again.
