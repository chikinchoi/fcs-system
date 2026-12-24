(function () {
  var root = document.getElementById("view-regression-test");
  if (!root) return;

  var ENVS = ["sit", "uat", "fps", "prod"];
  var RUN_ALL = ["search", "mam", "reports"];
  var WAR_PATHS = [
    ["wls1 76a", "/appl/pbrcbar/temp/wls1_fcs_prd/FcsCorpPrd_eapsrv76a_32495/servers/FcsCorpPrd_eapsrv76a_32495/tmp/_WL_user/PBRC_EFCS_MAIN_APP_1.0.0/ja3jz3/war"],
    ["wls1 76b", "/appl/pbrcbar/temp/wls1_fcs_prd/FcsCorpPrd_eapsrv76b_32495/servers/FcsCorpPrd_eapsrv76b_32495/tmp/_WL_user/PBRC_EFCS_MAIN_APP_1.0.0/aro6m6/war"],
    ["wls2 78a", "/appl/pbrcbar/temp/wls2_fcs_prd/FcsCorpPrd_eapsrv78a_32495/servers/FcsCorpPrd_eapsrv78a_32495/tmp/_WL_user/PBRC_EFCS_MAIN_APP_1.0.0/o9yyjl/war"],
    ["wls2 78b", "/appl/pbrcbar/temp/wls2_fcs_prd/FcsCorpPrd_eapsrv78b_32495/servers/FcsCorpPrd_eapsrv78b_32495/tmp/_WL_user/PBRC_EFCS_MAIN_APP_1.0.0/o9yyjl/war"]
  ];
  var env = "sit";
  var active = null;
  var status = null;

  root.innerHTML =
    '<div class="health-page regression-test-page">' +
      '<div class="dash-top"><h1>Regression test</h1>' +
      "<p>Search case, check the receipt files, MAM reprint, check the receipt files again, then download reports. Watch the log while each script runs.</p></div>" +
      '<section class="self-card">' +
        '<div class="regtest-bar">' +
          '<div class="reg-fields">' +
            '<label>Environment<select id="regtest-env">' +
              ENVS.map(function (name) { return '<option value="' + name + '">' + name.toUpperCase() + "</option>"; }).join("") +
            "</select></label>" +
          "</div>" +
          '<button type="button" class="script-run primary" data-run="search">1. Search case</button>' +
          '<button type="button" class="script-run" data-run="mam">2. MAM reprint</button>' +
          '<button type="button" class="script-run" data-run="reports">3. Download reports</button>' +
          '<button type="button" class="script-run" data-run="all">Run all</button>' +
          '<button type="button" class="script-stop" id="regtest-stop" hidden>Stop</button>' +
        "</div>" +
        '<p class="script-live-state" id="regtest-state">Choose an environment, then start with Search case.</p>' +
      "</section>" +
      '<section class="self-card regtest-log-card"><h2>Log</h2><pre class="script-live-log" id="regtest-log"></pre></section>' +
      '<section class="self-card"><h2>1. Search case</h2><div id="regtest-search"></div></section>' +
      '<section class="self-card"><h2>2. MAM reprint</h2><div id="regtest-mam"></div></section>' +
      '<section class="self-card"><h2>3. Download reports</h2><div id="regtest-reports"></div></section>' +
    "</div>";

  root.querySelector("#regtest-env").addEventListener("change", function (e) {
    env = e.target.value;
    loadStatus();
  });
  root.addEventListener("click", function (e) {
    var run = e.target.closest("[data-run]");
    if (run) start(run.getAttribute("data-run"));
    if (e.target.id === "regtest-stop" && active) active.ctrl.abort();
  });

  loadStatus();

  function loadStatus() {
    fetch("/regression-status?env=" + encodeURIComponent(env)).then(function (res) { return res.json(); }).then(function (body) {
      status = body || {};
      renderSteps();
    }).catch(function () {
      status = { error: "The regression status could not be read." };
      renderSteps();
    });
  }

  function renderSteps() {
    if (!status || status.error) {
      var message = "<p>" + esc(status && status.error ? status.error : "No result.") + "</p>";
      root.querySelector("#regtest-search").innerHTML = message;
      root.querySelector("#regtest-mam").innerHTML = message;
      root.querySelector("#regtest-reports").innerHTML = message;
      return;
    }
    var latest = status.latest || {};
    var searchLast = stampFromFolder(latest.search && latest.search.folder) || "";
    var mamLast = stampFromFolder(latest.mam && latest.mam.folder) || "";
    var reportLast = stampFromFolder(latest.reports && latest.reports.folder) || "";
    root.querySelector("#regtest-search").innerHTML = stepBlock(
      status.searchFile,
      searchRows(latest.search, status.search, searchLast)
    );
    root.querySelector("#regtest-mam").innerHTML = stepBlock(
      status.mamFile,
      mamRows(latest.mam, status.mam, mamLast)
    );
    var reportData = latest.reports && latest.reports.data ? latest.reports.data : status.search;
    var day = reportData && reportData.reportDate ? reportData.reportDate : "yesterday";
    root.querySelector("#regtest-reports").innerHTML = stepBlock(
      status.searchFile,
      reportRows(latest.reports, reportLast),
      "Report date " + day + ". User ID and Workstation ID ALL.",
      true
    );
  }

  function stepBlock(file, rows, note, hideData) {
    return '<p class="regtest-meta">' +
      (file ? 'JSON: <span class="mono">' + esc(file) + "</span>" : "") +
      (note ? (file ? "<br>" : "") + esc(note) : "") + "</p>" +
      table(rows, hideData);
  }

  function table(rows, hideData) {
    if (!rows.length) return "<p>No rows.</p>";
    return '<div class="dash-table-wrap regtest-table-wrap"><table class="dash-table regtest-table">' +
      "<thead><tr><th>Flow</th>" + (hideData ? "" : "<th>Data</th>") + "<th>Last run</th><th>Result</th></tr></thead><tbody>" +
      rows.map(function (row) {
        return "<tr><td>" + esc(row.flow) + "</td>" + (hideData ? "" : '<td class="regtest-data">' + esc(row.data) + "</td>") +
          "<td>" + esc(row.lastRun) + "</td>" +
          '<td class="' + resultClass(row.result) + '">' + esc(row.result) + "</td></tr>";
      }).join("") +
      "</tbody></table></div>";
  }

  function searchRows(run, data, lastRun) {
    var found = resultMap(run && run.result);
    var rows = [];
    var reprints = [];
    ((data && data.groups) || []).forEach(function (group) {
      (group.searches || []).forEach(function (step) {
        var file = step.file || "";
        var key = (step.hospital || "") + " " + (step.key || "");
        rows.push(row(searchFlowName(file), key, lastRun, found[file]));
        if (step.orderList) {
          rows.push(row("Unsettle list", key, lastRun, found[file.replace(/\.png$/, "-unsettle.png")]));
          rows.push(row("Settle list", key, lastRun, found[file.replace(/\.png$/, "-settle.png")]));
        }
        if (step.reprint) reprints.push(step);
      });
    });
    reprints.forEach(function (step) {
      var file = step.file || "";
      var key = (step.hospital || "") + " " + (step.key || "");
      rows.push(row("Payment list", key, lastRun, found[file.replace(/\.png$/, "-payment-list.png")]));
      rows.push(row("Reprint receipt", key, lastRun, found[step.key]));
    });
    rows.push(receiptCheckRow("After search-case reprint, check the war folder on the server"));
    rows.push(row("Save receipt", "A1234563 for TKO hospital. Select a random OPAS specialty and unit, like MED/GEN, add 1U, then Save.", "", "Manual"));
    rows.push(row("Cancel receipt", "A1234563", "", "Manual"));
    return rows;
  }

  function mamRows(run, data, lastRun) {
    var found = resultMap(run && run.result);
    var rows = [];
    ((data && data.searches) || []).forEach(function (step) {
      if (step.caseNo) rows.push(row("Search by case no and receipt no", (step.hospital || "") + " case " + step.caseNo + " receipt " + (step.receiptNo || ""), lastRun, found[step.file]));
      else if (step.moeOrderNo) rows.push(row("Search by MOE order no", (step.hospital || "") + " MOE " + step.moeOrderNo, lastRun, found[step.file]));
    });
    if (data && data.reprintSerial) {
      if (data.reprintFile) rows.push(row("Reprint dialog", data.reprintSerial, lastRun, found[data.reprintFile]));
      rows.push(row("Reprint serial", data.reprintSerial, lastRun, found[data.reprintSerial]));
    }
    rows.push(receiptCheckRow("After MAM reprint, check the war folder on the server"));
    return rows;
  }

  function receiptCheckRow(flow) {
    return row(flow, WAR_PATHS.map(function (item) {
      return item[0] + " " + item[1];
    }).join("\nor\n"), "", "Manual");
  }

  function reportRows(run, lastRun) {
    if (!run || !run.result) return [row("All FCS reports", "", lastRun, "Not run")];
    return String(run.result).split(/\r?\n/).filter(Boolean).map(function (line) {
      var parsed = parseResultLine(line);
      return row(parsed.name, "", lastRun, parsed.result + (parsed.detail ? " " + parsed.detail : ""));
    });
  }

  function row(flow, data, lastRun, result) {
    return { flow: flow, data: data || "", lastRun: lastRun || "", result: result || "Not run" };
  }

  function resultMap(text) {
    var map = {};
    String(text || "").split(/\r?\n/).filter(Boolean).forEach(function (line) {
      var parsed = parseResultLine(line);
      map[parsed.name] = parsed.result + (parsed.detail ? " " + parsed.detail : "");
    });
    return map;
  }

  function stampFromFolder(folder) {
    var match = String(folder || "").match(/(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/);
    if (!match) return "";
    return match[1] + "-" + match[2] + "-" + match[3] + " " + match[4] + ":" + match[5] + ":" + match[6];
  }

  function parseResultLine(line) {
    var text = String(line).trim();
    var match = text.match(/^(.*?)\s+(MATCH|DIFFERS|NO HEALTHY|FAIL|PASS|SAVED|REPRINT)(?:\s+(.*))?$/);
    if (!match) return { name: text, result: text, detail: "" };
    return { name: match[1], result: match[2], detail: match[3] || "" };
  }

  function searchFlowName(name) {
    var file = String(name).replace(/\.png$/, "");
    if (/hkid/.test(file)) return "Search by HKID";
    if (/case-no/.test(file)) return "Search by case no";
    if (/moe-order-no/.test(file)) return "Search by MOE order no";
    if (/receipt-no/.test(file)) return "Search by receipt no";
    if (/sfi-no/.test(file)) return "Search by SFI no";
    return name;
  }

  function resultClass(result) {
    if (/^(MATCH|PASS|SAVED)\b/.test(result)) return "mark-go";
    if (/^(FAIL|DIFFERS)\b/.test(result)) return "mark-diff";
    if (/^NO HEALTHY\b/.test(result)) return "mark-review";
    return "";
  }

  function start(which) {
    if (active) return;
    var jobs = which === "all" ? RUN_ALL.slice() : [which];
    var ctrl = new AbortController();
    active = { ctrl: ctrl };
    setBusy(true);
    root.querySelector("#regtest-stop").hidden = false;
    root.querySelector("#regtest-log").textContent = "";
    setState("Running " + env.toUpperCase(), false);
    runNext(jobs, 0, ctrl);
  }

  function runNext(jobs, index, ctrl) {
    if (index >= jobs.length) {
      finish("Finished.", false);
      loadStatus();
      return;
    }
    var script = jobs[index];
    appendLog("=== " + env.toUpperCase() + " " + script + " ===\n");
    fetch("/script-run", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
      body: JSON.stringify({ id: "reg-" + script + "-" + env }),
      signal: ctrl.signal
    }).then(function (res) {
      var type = res.headers.get("content-type") || "";
      if (type.indexOf("text/event-stream") === -1) {
        return res.json().then(function (body) {
          finish(body && body.error ? body.error : "The script did not start.", true);
        });
      }
      return readStream(res).then(function (code) {
        loadStatus();
        if (code !== 0) {
          finish("Stopped after " + script + " with exit code " + code + ".", true);
          return;
        }
        runNext(jobs, index + 1, ctrl);
      });
    }).catch(function (err) {
      if (err && err.name === "AbortError") finish("Stopped.", false);
      else finish("The run could not be read.", true);
    });
  }

  function readStream(res) {
    var reader = res.body.getReader();
    var dec = new TextDecoder();
    var buf = "";
    var code = 1;
    function pump() {
      return reader.read().then(function (part) {
        if (part.done) return code;
        buf += dec.decode(part.value, { stream: true });
        var blocks = buf.split("\n\n");
        buf = blocks.pop();
        blocks.forEach(function (block) {
          var line = block.replace(/^data:\s*/, "");
          if (!line) return;
          var msg;
          try { msg = JSON.parse(line); }
          catch (e) { return; }
          if (typeof msg.command === "string") appendLog(msg.command + "\n");
          if (typeof msg.line === "string") appendLog(msg.line + "\n");
          if (msg.done) code = msg.code;
        });
        return pump();
      });
    }
    return pump();
  }

  function finish(state, failed) {
    active = null;
    setBusy(false);
    root.querySelector("#regtest-stop").hidden = true;
    setState(state, failed);
  }

  function setBusy(busy) {
    root.querySelectorAll(".script-run").forEach(function (btn) { btn.disabled = busy; });
    root.querySelector("#regtest-env").disabled = busy;
  }

  function setState(text, failed) {
    var node = root.querySelector("#regtest-state");
    node.textContent = text;
    node.classList.toggle("bad", !!failed);
  }

  function appendLog(text) {
    var log = root.querySelector("#regtest-log");
    log.textContent += text;
    if (log.textContent.length > 120000) log.textContent = "[earlier output trimmed]\n" + log.textContent.slice(-100000);
    log.scrollTop = log.scrollHeight;
  }

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
})();
