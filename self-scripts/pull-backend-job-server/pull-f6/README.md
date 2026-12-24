# pull-f6

Read-only copy of the F6 dispense job on cdcpbr01 and cdcpbr02. The application servers are not used.

F6 loads the PMS dispense file for each hospital into `fc_f6_data`, then posts each batch that is still unprocessed. The load script is under `ddintf`. The post script is under `drugintf`. PMS leaves `DC-TRX.<date>.<hospital>` and a matching `.cnt` file in `ddintf/data`.

The script reads `crontab -l` and keeps live lines that name `f6`, `ddf6`, or `DC-TRX`. F7 lines stay on the server. It also lists file names under `drugintf`, `ddintf`, and `script`, and runs one `grep -l` so a wrapper with another file name is still found. Paths named inside those scripts are copied when they belong to F6, including a hospital or server `.list` that an F6 script names. Commented crontab lines stay on the server. Environment files and `.profile` are not copied.

It does not upload, delete, rename, or run a job. `crontab -l` and one `grep -l` are the only remote commands. The script connects once per server. A missing password does not log in. A failed password, a refused connection, a timeout, or a dropped session stops the run and does not try the other server.

## Login

`self-scripts/pull-backend-job-server/servers.local.json` holds the host, username, and password. That file is gitignored. It is the same login file the day-end pull uses.

## Run

From the `fcs-system` folder:

```text
py -3 self-scripts/pull-backend-job-server/pull-f6/pull-f6.py
py -3 self-scripts/pull-backend-job-server/pull-f6/pull-f6.py --host cdcpbr01
py -3 self-scripts/pull-backend-job-server/pull-f6/pull-f6.py --host cdcpbr02
```

The default reads cdcpbr01 and then cdcpbr02. `--host` limits the run to one of those servers. `--days` is how many dates of PMS files and logs to copy, including today. The default is 5. A file larger than 30 MB is named in `manifest.json` and is not copied.

## Output

Files go to `D:\FCS\self-scripts-output\pull-backend-job-server\pull-f6`, under `out_prod/cdcpbr01` and `out_prod/cdcpbr02`. Each run adds a folder named `YYYYMMDD_HHMMSS`. Scripts keep their path under the `pbrcadm` home, so `ddintf` and `drugintf` stay apart. PMS files are under `ddintf/data`. Logs are under `ddintf/log` and `drugintf/log`. `crontab.txt` is the crontab lines that were followed. `manifest.json` lists the remote paths. These output files are gitignored. The PMS files contain dispense records and stay on this machine.
