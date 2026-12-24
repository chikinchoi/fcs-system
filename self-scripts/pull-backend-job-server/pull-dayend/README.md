# pull-dayend

Read-only copy of the drug-interface day-end jobs. SIT, AAT, and FPS are on cdcdev04. Production is on cdcpbr01 and cdcpbr02. The application servers, such as eaptst72a, are not used.

The script reads `crontab -l`. On cdcdev04 it keeps `drug_interface_sit.sh`, `drug_interface_aat.sh`, or `drug_interface_vh.sh`. On cdcpbr01 and cdcpbr02 it keeps the live `pbdayend_new.sh` lines. That script starts `process_queue_by_job_new.sh` for `DRUGINTF`, which runs `pbrc_drugintf_new.sh`. An `ORA` row in `fcs.server_new.list` then runs `fcs_drugintf_new_ora.sh`. Any other server type runs `fcs_drugintf_new.sh`. The pull follows the lists, ini files, jars, and Perl files those drug scripts name, plus their environment files. Commented lines, and SFI, SDC, monitor, cutoff, and restart lines, stay on the server. Logs are the names those scripts write under `drugintf/log`.

It does not upload, delete, rename, or run a job. `crontab -l` is the only remote command. The script connects once per server. A missing password does not log in. A failed password, a refused connection, a timeout, or a dropped session stops the run and does not try the other server.

## Login

`self-scripts/pull-backend-job-server/servers.local.json` holds the SFTP host, username, and password. That file is gitignored. It is not the login file used by the application-log pull.

## Run

From the `fcs-system` folder:

```text
py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py sit
py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py aat
py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py fps
py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py prod
py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py prod --host cdcpbr01
py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py prod --host cdcpbr02
```

`sit`, `aat`, or `fps` chooses that job on cdcdev04. `prod` reads cdcpbr01 and then cdcpbr02. `--host` limits production to one of those servers. `--days` is how many dates of logs to copy, including today. The default is 5.

Production files go to `out_prod/cdcpbr01` and `out_prod/cdcpbr02`, each with a `YYYYMMDD_HHMMSS` folder. The hospital split comes from that server's crontab and the `fcs.server` list the scripts name.

## Output

Files go to `D:\FCS\self-scripts-output\pull-backend-job-server\pull-dayend`. SIT goes to `out_sit`. AAT goes to `out_aat`. The VH job on cdcdev04 is the FPS environment, so it goes to `out_fps`. Production goes to `out_prod/cdcpbr01` and `out_prod/cdcpbr02`. Each run adds a folder named `YYYYMMDD_HHMMSS`, and the scripts and `log` folder are inside it. `crontab.txt` is the crontab lines that were followed. `manifest.json` lists the remote paths. These output files are gitignored.
