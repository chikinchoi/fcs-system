(function () {
  var pages = [
    {
      id: "script-magic",
      title: "Magic word",
      facts: [
        ["When", "The word changes"],
        ["Output", "The log on this page"],
        ["File", "None"]
      ],
      rows: [
        {
          job: "magic",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\magicword\npy .\\magicword.py",
          output: "The log on this page.\nNo file is written."
        }
      ]
    },
    {
      id: "script-log",
      title: "Pull all application log",
      scheduled: true,
      facts: [
        ["Schedule", "Weekdays 17:00, while logged on"],
        ["Missed run", "Once at the next logon. The task does not wake the PC."],
        ["Task", "pull-all.bat runs SIT, then UAT, then PROD --all"],
        ["Run from this page", "Current log, plus rotated files from the last 1 day"],
        ["Schedule copies", "Current log, plus rotated files from the last 14 days, including .gz"],
        ["sit, uat, or prod", "Which environment file to use"],
        ["--days N", "Days of rotated logs to copy. The current log is always copied. A Run on this page uses 1. The weekday task leaves this out and uses 14 from the json."],
        ["--primary 76 or 78", "That production pair only"],
        ["--all", "Every production server: 76a, 76b, 78a, and 78b"],
        ["--dry-run", "Log in once, list the matching files, and do not download"],
        ["Skip", "A file already saved at the same size"],
        ["Folders", "fcs, kiosk, and payha"],
        ["Login", "A bad password stops the run and is not tried again. A server that does not answer is reported, and the next server is tried once."],
        ["Transfer", "WinSCP lists and downloads. It does not upload, delete, rename, or change permissions. Reconnect is off."]
      ],
      rows: [
        {
          env: "SIT",
          job: "log-sit",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py sit --days 1",
          output: "D:\\FCS\\self-scripts-output\\pull-server\\pull-log\\sit\n\nRun log:\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\pull-sit.log",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\pull-log\\sit.json\nC:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\servers.local.json"
        },
        {
          env: "UAT",
          job: "log-uat",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py uat --days 1",
          output: "D:\\FCS\\self-scripts-output\\pull-server\\pull-log\\uat\n\nRun log:\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\pull-uat.log",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\pull-log\\uat.json\nC:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\servers.local.json"
        },
        {
          env: "PROD (76a, 76b)",
          job: "log-76",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py prod --primary 76 --days 1",
          output: "D:\\FCS\\self-scripts-output\\pull-server\\pull-log\\prod\\76a\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\prod\\76b\n\nRun log:\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\pull-prod.log",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\pull-log\\prod.json\nC:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\servers.local.json"
        },
        {
          env: "PROD (78a, 78b)",
          job: "log-78",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py prod --primary 78 --days 1",
          output: "D:\\FCS\\self-scripts-output\\pull-server\\pull-log\\prod\\78a\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\prod\\78b\n\nRun log:\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\pull-prod.log",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\pull-log\\prod.json\nC:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\servers.local.json"
        },
        {
          env: "PROD (all)",
          job: "log-all",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py prod --all --days 1",
          output: "D:\\FCS\\self-scripts-output\\pull-server\\pull-log\\prod\\76a\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\prod\\76b\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\prod\\78a\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\prod\\78b\n\nRun log:\nD:\\FCS\\self-scripts-output\\pull-server\\pull-log\\pull-prod.log",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\pull-log\\prod.json\nC:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\servers.local.json"
        }
      ]
    },
    {
      id: "script-dayend",
      title: "Pull dayend log/scripts",
      facts: [
        ["Schedule", "Not scheduled"],
        ["Password", "Saved login file. Day-end (non-prod) and Day-end (prod) can type a new password and save it."],
        ["Servers", "cdcdev04 for SIT, AAT, and FPS. cdcpbr01 and cdcpbr02 for production."],
        ["User", "pbrcadm"],
        ["Path", "/appl/pbrc/home/pbrcadm/drugintf"],
        ["Kind", "Job servers, not application servers such as eaptst72a"],
        ["Non-prod", "The named environment's drug-interface job on cdcdev04"],
        ["Production", "Live pbdayend_new.sh lines on cdcpbr01 and cdcpbr02"],
        ["Chain", "process_queue_by_job_new.sh for DRUGINTF, then pbrc_drugintf_new.sh"],
        ["Script", "ORA runs fcs_drugintf_new_ora.sh. Any other server type runs fcs_drugintf_new.sh."],
        ["Also copies", "Lists, ini files, jars, Perl files, environment files, and the logs those scripts name"],
        ["Days", "--days includes today. Default is 5."],
        ["Login", "A blank production password does not log in. A failed password or connection stops the run."],
        ["Health pages", "Day-end (non-prod) lists cdcdev04. Day-end (prod) lists cdcpbr01 and cdcpbr02."]
      ],
      rows: [
        {
          env: "SIT",
          job: "dayend-sit",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py sit",
          output: "D:\\FCS\\self-scripts-output\\pull-backend-job-server\\pull-dayend\\out_sit",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-backend-job-server\\servers.local.json"
        },
        {
          env: "AAT",
          job: "dayend-aat",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py aat",
          output: "D:\\FCS\\self-scripts-output\\pull-backend-job-server\\pull-dayend\\out_aat",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-backend-job-server\\servers.local.json"
        },
        {
          env: "FPS",
          job: "dayend-fps",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py fps",
          output: "D:\\FCS\\self-scripts-output\\pull-backend-job-server\\pull-dayend\\out_fps",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-backend-job-server\\servers.local.json"
        },
        {
          env: "PROD",
          job: "dayend-prod",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py prod",
          output: "D:\\FCS\\self-scripts-output\\pull-backend-job-server\\pull-dayend\\out_prod\\cdcpbr01\nD:\\FCS\\self-scripts-output\\pull-backend-job-server\\pull-dayend\\out_prod\\cdcpbr02",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-backend-job-server\\servers.local.json"
        },
        {
          env: "PROD (cdcpbr01)",
          job: "dayend-01",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py prod --host cdcpbr01",
          output: "D:\\FCS\\self-scripts-output\\pull-backend-job-server\\pull-dayend\\out_prod\\cdcpbr01",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-backend-job-server\\servers.local.json"
        },
        {
          env: "PROD (cdcpbr02)",
          job: "dayend-02",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py prod --host cdcpbr02",
          output: "D:\\FCS\\self-scripts-output\\pull-backend-job-server\\pull-dayend\\out_prod\\cdcpbr02",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-backend-job-server\\servers.local.json"
        }
      ]
    },
    {
      id: "script-db",
      title: "Pull database schema/sp/data",
      scheduled: true,
      facts: [
        ["Schedule", "Thursday 17:00, while logged on"],
        ["Run log", "D:\\FCS\\self-scripts-output\\pull-db-code\\pull-db-code.log"],
        ["Folder", "Each run adds a folder. The greatest name is the latest pull."]
      ],
      pulls: [
        ["Procedure, function, package, package body, trigger", "All"],
        ["Table schema", "All tables. Columns, keys, indexes, and comments."],
        ["Row data", "FCS_CONFIG_PARAMETER, FC_HOSPITAL_CODES, HOSP_STATION_MAPPING"]
      ],
      rows: [
        {
          env: "SIT",
          job: "db-sit",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\nnode self-scripts\\pull-db-code\\pull-db-code.js db.sit.json",
          output: "D:\\FCS\\self-scripts-output\\pull-db-code\\out_sit",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-db-code\\db.sit.json"
        },
        {
          env: "UAT",
          job: "db-uat",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\nnode self-scripts\\pull-db-code\\pull-db-code.js db.uat.json",
          output: "D:\\FCS\\self-scripts-output\\pull-db-code\\out_uat",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-db-code\\db.uat.json"
        },
        {
          env: "PROD",
          job: "db-prod",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\nnode self-scripts\\pull-db-code\\pull-db-code.js db.prod.json",
          output: "D:\\FCS\\self-scripts-output\\pull-db-code\\out_prod",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-db-code\\db.prod.json"
        }
      ]
    },
    {
      id: "script-page",
      title: "FCS-system page",
      facts: [
        ["Schedule", "Not scheduled"],
        ["Run", "This site is already that process"],
        ["Address", "http://127.0.0.1:8770/"]
      ],
      rows: [
        {
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\nnpm install\nnode regression-proxy.js",
          output: "http://127.0.0.1:8770/\nThe window keeps running until node is stopped."
        }
      ]
    },
    {
      id: "script-png",
      title: "Backup receipt png",
      scheduled: true,
      facts: [
        ["Schedule", "Every hour while logged on"],
        ["Task", "FCS pull war png"],
        ["Environment", "SIT, eaptst72a"]
      ],
      rows: [
        {
          env: "SIT",
          job: "png",
          command: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-sit-receipt-png\\pull-war-png.py",
          output: "D:\\FCS\\self-scripts-output\\pull-server\\pull-sit-receipt-png\nD:\\FCS\\self-scripts-output\\pull-server\\pull-sit-receipt-png\\pull.log",
          config: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\pull-sit-receipt-png\\sftp-png.local.json\nC:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pull-server\\servers.local.json"
        }
      ]
    },
    {
      id: "script-ear",
      title: "Backup production ear",
      facts: [
        ["Schedule", "Not scheduled"],
        ["6e", "eapvmc6e"],
        ["8e", "eapvmc8e"],
        ["Default", "8e"]
      ],
      rows: [
        {
          env: "PROD (6e)",
          job: "ear-6e",
          command: "cd C:\\Users\\CCK585\\Desktop\\Doc\\FCS\\fcs-deployment\n.\\backup-ear.ps1 -Target 6e",
          output: "D:\\FCS\\fcs-deployment\\YYYYMMDD\\backup(6e)"
        },
        {
          env: "PROD (8e)",
          job: "ear-8e",
          command: "cd C:\\Users\\CCK585\\Desktop\\Doc\\FCS\\fcs-deployment\n.\\backup-ear.ps1 -Target 8e",
          output: "D:\\FCS\\fcs-deployment\\YYYYMMDD\\backup(8e)"
        }
      ]
    },
    {
      id: "script-encrypt",
      title: "Password encryption (dayend)",
      facts: [
        ["Schedule", "Not scheduled"],
        ["Window", "The jar waits for input in its own window"]
      ],
      rows: [
        {
          command: "cd \\\\dc7shdns04b.corp.ha.org.hk\\HA5_PBRC\\PBRC_Password_Encryption\\Console_Jar\njava -jar .\\PBRCEncryption.jar",
          output: "Printed in that console window."
        }
      ]
    },
    {
      id: "script-pbrc",
      title: "PBRC maintenance scripts",
      facts: [
        ["Schedule", "Not scheduled"],
        ["Use", "Update the deployment time, then copy the file into the F12 console"]
      ],
      rows: [
        {
          env: "Blackout",
          commandLabel: "Script",
          command: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pbrc-maintenance\\prefill-blackout.js"
        },
        {
          env: "SOI",
          commandLabel: "Script",
          command: "C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\pbrc-maintenance\\prefill-soi.js"
        }
      ]
    }
  ];

  var active = null;

  pages.forEach(function (page) {
    var root = document.getElementById("view-" + page.id);
    if (!root) return;
    root.innerHTML =
      '<div class="health-page self-script-page">' +
      '<div class="dash-top"><h1>' + esc(page.title) + "</h1></div>" +
      '<section class="self-group' + (page.scheduled ? " scheduled" : "") + '">' +
      card(page) +
      "</section></div>";
    root.addEventListener("click", onClick);
  });
  loadLast();

  function liveSlot() {
    return '<section class="script-live hidden">' +
      '<div class="script-live-bar"><p class="script-live-state"></p>' +
      '<button type="button" class="script-stop" hidden>Stop</button></div>' +
      '<pre class="script-live-log"></pre></section>';
  }

  function card(page) {
    var notes = (page.facts || []).concat(page.pulls || []);
    return '<article class="self-card">' +
      factList(notes, page.scheduled) +
      groups(page.rows).map(group).join("") +
      "</article>";
  }

  function factList(list, scheduled) {
    if (!list || !list.length) return "";
    return '<dl class="script-facts">' + list.map(function (fact) {
      var value = String(fact[1]);
      var mono = /[\\/]/.test(value) || /^https?:/.test(value) ? " mono" : "";
      var sched = scheduled && fact[0] === "Schedule";
      return "<div" + (sched ? ' class="script-sched"' : "") + "><dt>" + esc(fact[0]) + "</dt><dd" + (mono ? ' class="mono"' : "") + ">" + esc(value) + "</dd></div>";
    }).join("") + "</dl>";
  }

  function groups(rows) {
    return rows.map(function (item) {
      return { shared: false, config: item.config || "", rows: [item] };
    });
  }

  function group(item) {
    if (!item.shared) return row(item.rows[0], true);
    var prd = item.rows.some(function (entry) { return isPrd(entry.env); });
    return '<div class="self-share">' +
      item.rows.map(function (entry, i) { return row(entry, false, i === 0); }).join("") +
      configBlock(item.config, prd) +
      "</div>";
  }

  function row(item, withConfig, leadGap) {
    var prd = isPrd(item.env);
    var name = '<div class="self-env-name">' + esc(item.env || item.commandLabel || "Command") +
      (item.job ? ' <span class="script-last" data-last="' + esc(item.job) + '"></span>' : "") + "</div>";
    var config = withConfig ? configBlock(item.config, prd) : "";
    var note = withConfig && prd && !config ? '<span class="self-pass">Remember to change the password.</span>' : "";
    var out = item.output
      ? '<div class="self-block out"><p class="self-label"><span>Output</span></p><pre>' + esc(item.output) + "</pre></div>"
      : "";
    var button = item.job
      ? '<button type="button" class="script-run primary" data-job="' + esc(item.job) + '">Run</button>'
      : "";
    var actions = button ? '<div class="self-env-actions">' + button + "</div>" : "";
    var live = item.job ? liveSlot() : "";
    var command = '<div class="self-block"><p class="self-label"><span>' + esc(item.commandLabel || "Command") + "</span></p><pre>" + esc(item.command) + "</pre></div>";
    var gap = leadGap ? '<div class="self-share-gap"></div>' : "";
    if (leadGap !== undefined) {
      return '<div class="self-env" data-job="' + esc(item.job || "") + '">' +
        '<div class="self-env-head"><div class="self-env-title">' + name + "</div>" + actions + "</div>" +
        gap + command + out + live + "</div>";
    }
    return '<div class="self-env" data-job="' + esc(item.job || "") + '">' +
      '<div class="self-env-head"><div class="self-env-title">' + name + note + "</div>" + actions + "</div>" +
      '<div class="self-split' + (config ? " three" : out ? "" : " one") + '">' +
      command + out + config +
      "</div>" + live + "</div>";
  }

  function configBlock(config, prd) {
    if (!config) return "";
    return '<div class="self-block cfg"><p class="self-label"><span>Config</span>' +
      (prd ? '<span class="self-pass">Remember to change the password</span>' : "") +
      "</p><pre>" + esc(config) + "</pre></div>";
  }

  function onClick(e) {
    var runBtn = e.target.closest(".script-run");
    if (runBtn) start(runBtn);
    var stopBtn = e.target.closest(".script-stop");
    if (stopBtn && active) active.ctrl.abort();
  }

  function start(btn) {
    if (active) return;
    var env = btn.closest(".self-env");
    var panel = env.querySelector(".script-live");
    var ctrl = new AbortController();
    var logText = "";
    active = { ctrl: ctrl, panel: panel, env: env, btn: btn, logText: "" };
    setBusy(true);
    document.querySelectorAll(".script-live").forEach(function (node) {
      node.classList.add("hidden");
    });
    panel.classList.remove("hidden");
    var state = panel.querySelector(".script-live-state");
    state.textContent = "Running";
    state.classList.remove("bad");
    panel.querySelector(".script-stop").hidden = false;
    panel.querySelector(".script-live-log").textContent = "";
    env.classList.add("script-on");
    btn.textContent = "Running";
    fetch("/script-run", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
      body: JSON.stringify({ id: btn.getAttribute("data-job") }),
      signal: ctrl.signal
    }).then(function (res) {
      var type = res.headers.get("content-type") || "";
      if (type.indexOf("text/event-stream") === -1) {
        return res.json().then(function (body) {
          finishUi(body && body.error ? body.error : "The script did not start.", true);
        });
      }
      return readStream(res, function (text) { logText = text; });
    }).catch(function (err) {
      if (err && err.name === "AbortError") finishUi("Stopped.", false);
      else finishUi("The run could not be read.", true);
    });

    function readStream(res, keep) {
      var reader = res.body.getReader();
      var dec = new TextDecoder();
      var buf = "";
      function pump() {
        return reader.read().then(function (part) {
          if (part.done) return;
          buf += dec.decode(part.value, { stream: true });
          var blocks = buf.split("\n\n");
          buf = blocks.pop();
          blocks.forEach(function (block) {
            var line = block.replace(/^data:\s*/, "");
            if (!line) return;
            var msg;
            try { msg = JSON.parse(line); }
            catch (e) { return; }
            if (typeof msg.line === "string") {
              logText += msg.line + "\n";
              if (logText.length > 120000) logText = "[earlier output trimmed]\n" + logText.slice(-100000);
              var log = panel.querySelector(".script-live-log");
              log.textContent = logText;
              log.scrollTop = log.scrollHeight;
              keep(logText);
            }
            if (msg.done) {
              var code = msg.code;
              finishUi(code === 0 ? "Finished." : "Finished with exit code " + code + ".", code !== 0);
            }
          });
          return pump();
        });
      }
      return pump();
    }
  }

  function finishUi(state, failed) {
    if (!active) return;
    var panel = active.panel;
    var env = active.env;
    var btn = active.btn;
    active = null;
    setBusy(false);
    if (env) env.classList.remove("script-on");
    if (btn) {
      btn.textContent = "Run";
      var job = btn.getAttribute("data-job");
      if (job === "magic") saveLast(job);
      else loadLast();
    }
    if (!panel) return;
    var stop = panel.querySelector(".script-stop");
    if (stop) stop.hidden = true;
    var node = panel.querySelector(".script-live-state");
    node.textContent = state;
    node.classList.toggle("bad", !!failed);
  }

  var outputLast = {};

  function loadLast() {
    fetch("/script-last").then(function (res) { return res.json(); }).then(function (body) {
      outputLast = body && typeof body === "object" ? body : {};
      document.querySelectorAll(".script-last").forEach(showLast);
    }).catch(function () {
      document.querySelectorAll(".script-last").forEach(showLast);
    });
  }

  function lastStore() {
    try { return JSON.parse(localStorage.getItem("fcs-script-last") || "{}"); }
    catch (e) { return {}; }
  }

  function showLast(node) {
    var job = node.getAttribute("data-last");
    var stamp = job === "magic" ? lastStore().magic : outputLast[job];
    node.textContent = stamp ? "(last run at " + stamp + ")" : "";
  }

  function saveLast(job) {
    if (job !== "magic") return;
    var all = lastStore();
    var now = new Date();
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    all.magic = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) +
      " " + pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());
    localStorage.setItem("fcs-script-last", JSON.stringify(all));
    document.querySelectorAll('.script-last[data-last="magic"]').forEach(showLast);
  }

  function setBusy(busy) {
    document.querySelectorAll(".script-run").forEach(function (btn) {
      btn.disabled = busy;
    });
  }

  function isPrd(env) {
    return /^prod\b/i.test(env || "");
  }

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
})();
