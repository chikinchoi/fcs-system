(function () {
  var root = document.getElementById("view-dayend");
  var healthRoot = document.getElementById("view-dayend-health");
  var healthProdRoot = document.getElementById("view-dayend-health-prod");
  if (!root || !healthRoot || !healthProdRoot) return;

  var envs = [
    {
      id: "sit", bucket: "out_sit", name: "SIT", time: "18:20",
      wrapper: "drug_interface_sit.sh",
      wrapperLog: function (name) { return name.indexOf("drug_interface_sit.") === 0; },
      parent: "pbrc_drugintf_new_sit.sh",
      parentLog: function (name) { return name.indexOf("pbrc_drugintf_new_sit.") === 0; },
      list: "fcs.server_new_sit.list",
      hospitals: [["VH", "ORA", "18:20"]],
      cron: "20 18 * * * ksh /appl/pbrc/home/pbrcadm/drugintf/drug_interface_sit.sh",
      showOra: true,
      showOther: false,
      ora: "fcs_drugintf_new_ora_sit.sh",
      oraLog: function (name) { return name.indexOf("drugintf_ora_sit.") === 0; },
      oraLists: ["complete_sit.list", "except_sit.list"],
      other: "fcs_drugintf_new_sit.sh",
      otherLog: function (name) { return name.indexOf("drugintf.") === 0 && name.indexOf("drugintf_") !== 0; },
      ini: "DrugIntfOra_sit.ini",
      db: "CPBR0P1"
    },
    {
      id: "aat", bucket: "out_aat", name: "AAT", time: "18:15",
      wrapper: "drug_interface_aat.sh",
      wrapperLog: function (name) { return name.indexOf("drug_interface_aat.") === 0; },
      parent: "pbrc_drugintf_new_aat.sh",
      parentLog: function (name) { return name.indexOf("pbrc_drugintf_new_aat.") === 0; },
      list: "fcs.server_new_aat.list",
      hospitals: [["QEH", "SD6", "18:15"], ["PMH", "SD6", "18:15"]],
      cron: "15 18 * * * ksh /appl/pbrc/home/pbrcadm/drugintf/drug_interface_aat.sh",
      showOra: false,
      showOther: true,
      ora: "fcs_drugintf_new_ora_aat.sh",
      oraLog: function (name) { return name.indexOf("drugintf_ora_aat.") === 0; },
      otherLists: ["complete.list", "except.list"],
      other: "fcs_drugintf_new_aat.sh",
      otherLog: function (name) { return name.indexOf("drugintf.") === 0 && name.indexOf("drugintf_") !== 0; },
      ini: "DrugIntfOra_aat.ini",
      db: "PAYHATS2"
    },
    {
      id: "fps", bucket: "out_fps", name: "FPS", time: "18:00",
      wrapper: "drug_interface_vh.sh",
      wrapperLog: function (name) { return name.indexOf("drug_interface_vh.") === 0; },
      parent: "pbrc_drugintf_new.sh",
      parentLog: function (name) { return /^pbrc_drugintf_new\.\d/.test(name); },
      list: "fcs.server_new.list",
      hospitals: [["VH", "not on the list", "18:00"]],
      cron: "00 18 * * * ksh /appl/pbrc/home/pbrcadm/drugintf/drug_interface_vh.sh",
      showOra: true,
      showOther: false,
      ora: "fcs_drugintf_new_ora.sh",
      oraLog: function (name) { return name.indexOf("drugintf_ora.") === 0; },
      oraLists: ["complete.list", "except.list"],
      other: "fcs_drugintf_new.sh",
      otherLog: function (name) { return name.indexOf("drugintf.") === 0 && name.indexOf("drugintf_") !== 0; },
      ini: "DrugIntfOra.ini",
      db: "FCS_SERVICE_1F1"
    }
  ];

  var runs = [];
  var prodRuns = [];
  var selected = "";
  var selectedProd = "";
  var selectedLogDate = "";
  var savedChecks = {};
  var loadingLogDate = "";
  var pullBusy = false;
  var pullMemory = { nonprod: "", prod01: "", prod02: "", nonprodHosp: "", prodHosp: "", nonprodStatus: "", prodStatus: "" };

  root.addEventListener("click", function (event) {
    var link = event.target.closest ? event.target.closest("a[href^='#dayend-']") : null;
    if (!link) return;
    var section = document.getElementById(link.getAttribute("href").slice(1));
    if (!section) return;
    event.preventDefault();
    section.scrollIntoView({ block: "start" });
  });

  [healthRoot, healthProdRoot].forEach(function (page) {
    page.addEventListener("input", rememberPassword);
    page.addEventListener("click", function (event) {
      if (event.target.id === "dayend-nonprod-pull") runPull("nonprod");
      if (event.target.id === "dayend-prod-pull") runPull("prod");
    });
  });

  healthRoot.addEventListener("change", function (event) {
    if (event.target.id === "dayend-stamp") {
      selected = event.target.value;
      paintHealth();
      return;
    }
    if (event.target.id === "dayend-prod-stamp") {
      selectedProd = event.target.value;
      selectedLogDate = "";
      paintHealth();
      return;
    }
    if (event.target.id === "dayend-prod-logdate") {
      selectedLogDate = event.target.value;
      paintHealth();
    }
  });

  document.addEventListener("click", function (event) {
    var button = event.target.closest ? event.target.closest("[data-module='dayend'], [data-module='dayend-health'], [data-module='dayend-health-prod']") : null;
    if (button) load();
  });

  load();

  function load() {
    fetch("/dayend-pulls").then(function (res) {
      if (!res.ok) throw new Error("status " + res.status);
      return res.json();
    }).then(function (data) {
      runs = data && Array.isArray(data.stamps) ? data.stamps : [];
      prodRuns = data && Array.isArray(data.prodStamps) ? data.prodStamps : [];
      if (!selected || !runByStamp(selected)) selected = runs.length ? runs[0].stamp : "";
      if (!selectedProd || !prodByStamp(selectedProd)) selectedProd = prodRuns.length ? prodRuns[0].stamp : "";
      rememberProdChecks(prodRuns);
      paint();
      paintHealth();
    }).catch(function () {
      var message = healthShell("Day-end", "The pull list could not be read. Start the page with node regression-proxy.js.", "");
      healthRoot.innerHTML = message;
      healthProdRoot.innerHTML = message;
    });
  }

  function paint() {
    var jumps = envs.map(function (env) {
      return '<a href="#dayend-' + env.id + '">' + esc(env.name) + " " + esc(env.time) + "</a>";
    }).join("") + '<a href="#dayend-prod">Production</a>';
    root.innerHTML = '<div class="health-page dayend-page">' +
      '<div class="dash-top"><h1>Day-end</h1>' +
      '<p class="src">The script chain for cdcdev04 and for production. The extract dropdown and the exception check are on Day-end (non-prod) and Day-end (prod).</p></div>' +
      '<nav class="dayend-jump" aria-label="Environments">' + jumps + "</nav>" +
      envs.map(rulesSession).join("") +
      prodRules() +
      "</div>";
  }

  var prodHospitals = [
    ["AHN", "ORA", "21:01"],
    ["BBH", "ORA", "18:05"],
    ["BH", "ORA", "18:30"],
    ["CHC", "ORA", "21:46"],
    ["CHS", "ORA", "18:06"],
    ["CMC", "ORA", "22:00"],
    ["CPH", "ORA", "19:01"],
    ["DKC", "ORA", "18:31"],
    ["FYK", "ORA", "18:32"],
    ["GH", "ORA", "18:34"],
    ["HCH", "ORA", "20:00"],
    ["HHH", "ORA", "18:35"],
    ["HKE", "ORA", "20:00"],
    ["KCH", "ORA", "19:45"],
    ["KH", "ORA", "18:39"],
    ["KTH", "ORA", "21:04"],
    ["KWH", "ORA", "20:35"],
    ["ML", "ORA", "18:37"],
    ["NDH", "ORA", "21:06"],
    ["NLT", "ORA", "22:10"],
    ["OLM", "ORA", "21:50"],
    ["PMH", "ORA", "21:47"],
    ["POH", "ORA", "19:03"],
    ["PWH", "ORA", "21:23"],
    ["PYN", "ORA", "21:30"],
    ["QEH", "ORA", "21:09"],
    ["QMH", "ORA", "21:35"],
    ["RH", "ORA", "21:51"],
    ["SH", "ORA", "19:05"],
    ["SJH", "ORA", "19:31"],
    ["TKO", "ORA", "21:30"],
    ["TMH", "ORA", "19:31"],
    ["TPH", "ORA", "19:05"],
    ["TSH", "ORA", "19:06"],
    ["TWE", "ORA", "20:21"],
    ["TWH", "ORA", "20:01"],
    ["UCH", "ORA", "21:16"],
    ["WCH", "ORA", "18:38"],
    ["WTS", "ORA", "19:06"],
    ["YCH", "ORA", "21:51"]
  ];
  var prodStarted = {
    AHN: "21:01:03", BBH: "18:05:13", BH: "18:30:12", CHC: "21:46:18", CHS: "18:06:14",
    CMC: "22:00:07", CPH: "19:01:09", DKC: "18:31:40", FYK: "18:32:41", GH: "18:34:19",
    HCH: "20:00:35", HHH: "18:35:56", HKE: "20:00:34", KCH: "19:45:18", KH: "18:39:45",
    KTH: "21:04:16", KWH: "20:35:18", ML: "18:37:10", NDH: "21:06:20", NLT: "22:10:26",
    OLM: "21:50:34", PMH: "21:47:16", POH: "19:03:12", PWH: "21:23:41", PYN: "21:30:52",
    QEH: "21:09:49", QMH: "21:35:10", RH: "21:51:51", SH: "19:05:29", SJH: "19:31:21",
    TKO: "21:30:07", TMH: "19:31:55", TPH: "19:05:12", TSH: "19:06:38", TWE: "20:21:47",
    TWH: "20:01:37", UCH: "21:16:58", WCH: "18:38:29", WTS: "19:06:12", YCH: "21:51:38"
  };
  prodHospitals.forEach(function (row) { row[2] = prodStarted[row[0]] || row[2]; });
  prodHospitals.sort(function (a, b) {
    if (a[2] < b[2]) return -1;
    if (a[2] > b[2]) return 1;
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  });

  function checksByHospital(checks) {
    var byHosp = {};
    (checks || []).forEach(function (item) {
      var hosp = (/\.([A-Z0-9]+)\.\d{8}\.log(?:\.Z)?$/.exec(item.file) || [])[1];
      if (hosp) byHosp[hosp] = item;
    });
    return byHosp;
  }

  function hospitalLogTable(hospitals, checks, timeLabel, timeNote, runOn, waiting) {
    if (!hospitals || !hospitals.length) return "";
    var byHosp = checksByHospital(checks);
    var date = "";
    (checks || []).some(function (item) {
      date = (/\.(\d{8})\.log/.exec(item.file) || [])[1] || "";
      return !!date;
    });
    var when = date.length === 8 ? date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6) : "";
    var rows = hospitals.map(function (row) {
      var item = byHosp[row[0]];
      var cells = [row[0], row[1]];
      if (runOn) cells.push(runOn[row[0]] || "—");
      cells.push(row[2]);
      if (waiting && !item) cells.push("reading", "—", "—");
      else cells.push(item ? item.file : "not in this extract", item ? item.steps : "—", item ? item.problem : "—");
      return cells;
    });
    var columns = ["Hospital", "FCS server"];
    if (runOn) columns.push("Runs on");
    columns.push(timeLabel, "Log", "Steps", "Exception or error");
    var note = (when ? "Log date " + when + ". " : "") + (waiting ? "Reading this log date. " : "") + (timeNote || "");
    return '<p class="dayend-extra">' + esc(note) + "All steps means FINALIZE was written.</p>" +
      hospitalTable(columns, rows);
  }

  function hospitalTable(columns, rows) {
    if (!rows.length) return "";
    var problemCol = columns.indexOf("Exception or error");
    return '<table class="dayend-table"><thead><tr>' +
      columns.map(function (name) { return "<th>" + esc(name) + "</th>"; }).join("") +
      "</tr></thead><tbody>" +
      rows.map(function (row) {
        return "<tr>" + row.map(function (cell, index) {
          var bad = (index === problemCol && isProblem(cell)) || (columns[index] === "Steps" && String(cell).indexOf("Missing") === 0);
          return "<td" + (bad ? ' class="dayend-bad"' : "") + ">" + esc(cell) + "</td>";
        }).join("") + "</tr>";
      }).join("") +
      "</tbody></table>";
  }

  function isProblem(text) {
    return text && text !== "none" && text !== "—" && text !== "reading";
  }

  function prodByStamp(stamp) {
    for (var i = 0; i < prodRuns.length; i++) {
      if (prodRuns[i].stamp === stamp) return prodRuns[i];
    }
    return null;
  }

  function rememberPassword(event) {
    if (event.target.id === "dayend-nonprod-password") pullMemory.nonprod = event.target.value;
    if (event.target.id === "dayend-prod-password-01") pullMemory.prod01 = event.target.value;
    if (event.target.id === "dayend-prod-password-02") pullMemory.prod02 = event.target.value;
    if (event.target.id === "dayend-nonprod-hospital") pullMemory.nonprodHosp = event.target.value;
    if (event.target.id === "dayend-prod-hospital") pullMemory.prodHosp = event.target.value;
    var nonprodCmd = document.getElementById("dayend-nonprod-cmd");
    var prodCmd = document.getElementById("dayend-prod-cmd");
    if (nonprodCmd) nonprodCmd.textContent = nonprodCommand();
    if (prodCmd) prodCmd.textContent = prodCommand();
  }

  function runPull(scope) {
    if (pullBusy) return;
    var passwords = scope === "prod"
      ? { cdcpbr01: fieldValue("dayend-prod-password-01", "prod01"), cdcpbr02: fieldValue("dayend-prod-password-02", "prod02") }
      : { cdcdev04: fieldValue("dayend-nonprod-password", "nonprod") };
    pullBusy = true;
    setPullStatus(scope, scope === "prod" ? "Pulling production." : "Pulling SIT, AAT, and FPS from cdcdev04.");
    paintHealth();
    fetch("/dayend-run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope: scope,
        passwords: passwords,
        hospital: fieldValue(scope === "prod" ? "dayend-prod-hospital" : "dayend-nonprod-hospital", scope === "prod" ? "prodHosp" : "nonprodHosp")
      })
    }).then(function (res) {
      return res.json().then(function (body) { return { ok: res.ok, body: body }; });
    }).then(function (result) {
      pullBusy = false;
      var body = result.body || {};
      var text = body.error || body.summary || "The pull ended.";
      if (!result.ok || body.ok === false) text = body.error || body.summary || "The pull did not finish.";
      setPullStatus(scope, text);
      if (body.ok) {
        if (scope === "prod") selectedProd = "";
        else selected = "";
      }
      load();
    }).catch(function () {
      pullBusy = false;
      setPullStatus(scope, "The pull could not be started.");
      paintHealth();
    });
  }

  function fieldValue(id, key) {
    var el = document.getElementById(id);
    if (el) pullMemory[key] = el.value;
    return pullMemory[key];
  }

  function setPullStatus(scope, text) {
    if (scope === "prod") pullMemory.prodStatus = text;
    else pullMemory.nonprodStatus = text;
  }

  function passwordField(id, labelText, value) {
    return '<label class="dayend-pick">' + esc(labelText) +
      ' <input type="password" id="' + id + '" autocomplete="new-password" spellcheck="false" value="' + esc(value) + '"></label>';
  }

  function textField(id, labelText, value, placeholder) {
    return '<label class="dayend-pick">' + esc(labelText) +
      ' <input type="text" id="' + id + '" maxlength="6" spellcheck="false" placeholder="' + esc(placeholder) + '" value="' + esc(value) + '"></label>';
  }

  var pullScript = "py -3 self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py";

  function withHospital(command, code) {
    var hosp = String(code || "").trim().toUpperCase();
    return hosp ? command + " --hospital " + hosp : command;
  }

  function nonprodCommand() {
    return withHospital(pullScript, pullMemory.nonprodHosp);
  }

  function prodCommand() {
    var hosts = [];
    if (pullMemory.prod01) hosts.push("cdcpbr01");
    if (pullMemory.prod02) hosts.push("cdcpbr02");
    var command = pullScript + " prod";
    if (hosts.length === 1) command += " --host " + hosts[0];
    return withHospital(command, pullMemory.prodHosp);
  }

  function pullBar(buttonId, buttonText, status, fields, command, commandId) {
    return '<div class="dayend-picks dayend-run">' + fields +
      '<button type="button" id="' + buttonId + '"' + (pullBusy ? " disabled" : "") + ">" + esc(buttonText) + "</button>" +
      '<p class="dayend-cmd" id="' + commandId + '">' + esc(command) + "</p></div>" +
      (status ? '<p class="dayend-state">' + esc(status) + "</p>" : "");
  }

  function paintHealth() {
    var run = runByStamp(selected);
    var nonProdOptions = runs.map(function (item) {
      return '<option value="' + esc(item.stamp) + '"' + (item.stamp === selected ? " selected" : "") + ">" + esc(label(item.stamp)) + "</option>";
    }).join("");
    var nonProdPicker = runs.length
      ? '<label class="dayend-pick">Extract <select id="dayend-stamp">' + nonProdOptions + "</select></label>"
      : '<p class="dayend-note">No cdcdev04 extract yet.</p>';
    var nonProdBody = run ? envs.map(function (env) {
      var bucket = run.buckets[env.bucket];
      var inner = bucket
        ? hospitalLogTable(env.hospitals || [], bucket.logChecks, "Crontab")
        : '<p class="dayend-state">This extract has no ' + esc(env.bucket) + " folder.</p>";
      return '<section class="dayend-session"><header><h2>' + esc(env.name) + '</h2><p class="when">' + esc(env.time) + "</p></header>" + inner + "</section>";
    }).join("") : "";

    var prod = prodByStamp(selectedProd);
    var prodOptions = prodRuns.map(function (item) {
      return '<option value="' + esc(item.stamp) + '"' + (item.stamp === selectedProd ? " selected" : "") + ">" + esc(label(item.stamp)) + "</option>";
    }).join("");
    var dates = [];
    var runOn = {};
    var checks = [];
    var waiting = false;
    if (prod) {
      ["cdcpbr01", "cdcpbr02"].forEach(function (host) {
        var bucket = prod.hosts[host];
        if (!bucket) return;
        Object.keys(bucket.runHost || {}).forEach(function (hosp) { runOn[hosp] = bucket.runHost[hosp]; });
        (bucket.logDates || []).forEach(function (date) {
          if (dates.indexOf(date) < 0) dates.push(date);
        });
      });
      dates.sort();
      if (!selectedLogDate || dates.indexOf(selectedLogDate) < 0) {
        selectedLogDate = dates.length ? dates[dates.length - 1] : "";
      }
      ["cdcpbr01", "cdcpbr02"].forEach(function (host) {
        if (!prod.hosts[host]) return;
        var rows = savedChecks[prod.stamp + "|" + host + "|" + selectedLogDate];
        if (!rows) waiting = true;
        else checks = checks.concat(rows);
      });
      if (waiting) loadLogDate(prod.stamp, selectedLogDate);
    }
    var dateOptions = dates.map(function (date) {
      return '<option value="' + esc(date) + '"' + (date === selectedLogDate ? " selected" : "") + ">" + esc(dayLabel(date)) + "</option>";
    }).join("");
    var prodPicker = prodRuns.length
      ? '<div class="dayend-picks"><label class="dayend-pick">Extract <select id="dayend-prod-stamp">' + prodOptions + "</select></label>" +
        (dateOptions ? '<label class="dayend-pick">Log date <select id="dayend-prod-logdate">' + dateOptions + "</select></label>" : "") +
        "</div>"
      : '<p class="dayend-note">No production extract yet. Run pull-dayend.py prod.</p>';
    var prodBody = prod
      ? hospitalLogTable(prodHospitals, checks, "Started", "Started is the 3 Dec start time and stays the same for every log date. ", runOn, waiting)
      : "";
    healthRoot.innerHTML = healthShell(
      "Day-end (non-prod)",
      "cdcdev04. Choose an extract. A row is marked when the log has an exception or error, or a step is missing. The script chain is on Day-end.",
      pullBar(
        "dayend-nonprod-pull",
        "Pull SIT, AAT, FPS",
        pullMemory.nonprodStatus,
        passwordField("dayend-nonprod-password", "cdcdev04 password", pullMemory.nonprod) +
        textField("dayend-nonprod-hospital", "Hospital", pullMemory.nonprodHosp, "VH"),
        nonprodCommand(),
        "dayend-nonprod-cmd"
      ) +
      nonProdPicker + nonProdBody
    );
    healthProdRoot.innerHTML = healthShell(
      "Day-end (prod)",
      "cdcpbr01 and cdcpbr02. Choose an extract and a log date. A blank password is not used. The script chain is on Day-end.",
      pullBar(
        "dayend-prod-pull",
        "Pull",
        pullMemory.prodStatus,
        passwordField("dayend-prod-password-01", "cdcpbr01 password", pullMemory.prod01) +
        passwordField("dayend-prod-password-02", "cdcpbr02 password", pullMemory.prod02) +
        textField("dayend-prod-hospital", "Hospital", pullMemory.prodHosp, "QEH"),
        prodCommand(),
        "dayend-prod-cmd"
      ) +
      prodPicker + prodBody
    );
  }

  function healthShell(title, lead, inner) {
    return '<div class="health-page dayend-page">' +
      '<div class="dash-top"><h1>' + esc(title) + "</h1>" +
      '<p class="src">' + esc(lead) + "</p></div>" +
      inner + "</div>";
  }

  function rulesSession(env) {
    var hospitals = (env.hospitals || []).map(function (row) { return [row[0], row[1]]; });
    return '<section class="dayend-session" id="dayend-' + env.id + '">' +
      '<header><h2>' + esc(env.name) + '</h2><p class="when">' + esc(env.time) + "</p></header>" +
      '<p class="dayend-db"><span>Database</span> ' + esc(env.db) + "</p>" +
      '<ol class="dayend-steps">' +
      step(1, "Script", env.wrapper, "Log", env.wrapper.replace(".sh", ".YYYYMMDD.log"), "", "", [env.cron]) +
      step(2, "Script", env.parent, "Log", env.parent.replace(".sh", ".YYYYMMDD.log"), "List", env.list) +
      '<li><span class="n">3</span><div>' +
      (env.showOra ? ruleBranch("Oracle list row", env.ora, true, (env.oraLists || []).join(", ")) : "") +
      (env.showOther ? ruleBranch("Other server type", env.other, false, (env.otherLists || []).join(", ")) : "") +
      "</div></li></ol>" +
      hospitalTable(["Hospital", "FCS server"], hospitals) +
      (env.id === "fps" ? '<p class="dayend-extra">The VH job calls VH. fcs.server_new.list has TMH with FCS server ORA, and the job does not call TMH.</p>' : "") +
      "</section>";
  }

  function prodRules() {
    var hospitals = prodHospitals.map(function (row) { return [row[0], row[1], row[2]]; });
    var crons = [
      "cdcpbr01  30 18 * * * ksh /appl/pbrc/home/pbrcadm/script/pbdayend_new.sh SP2 NB1",
      "cdcpbr01  05 19 * * * ksh /appl/pbrc/home/pbrcadm/script/pbdayend_new.sh SP1 NB1",
      "cdcpbr02  05 18 * * * ksh /appl/pbrc/home/pbrcadm/script/pbdayend_new.sh SP3 NB1",
      "cdcpbr02  05 19 * * * ksh /appl/pbrc/home/pbrcadm/script/pbdayend_new.sh SP4 NB1"
    ];
    return '<section class="dayend-session" id="dayend-prod">' +
      '<header><h2>Production</h2><p class="when">cdcpbr01, cdcpbr02</p></header>' +
      '<p class="dayend-db"><span>Database</span> FCSORADB</p>' +
      '<ol class="dayend-steps">' +
      step(1, "Script", "pbdayend_new.sh", "Starts", "process_queue_by_job_new.sh DRUGINTF", "", "", crons) +
      step(2, "Script", "process_queue_by_job_new.sh", "Job", "DRUGINTF runs pbrc_drugintf_new.sh") +
      step(3, "Script", "pbrc_drugintf_new.sh", "Log", "pbrc_drugintf_new.YYYYMMDD.log", "List", "fcs.server_new.list") +
      '<li><span class="n">4</span><div class="dayend-branch"><p class="branch-title">ORA row</p>' +
      row("Script", "fcs_drugintf_new_ora.sh") +
      row("Jars", "drugintf.jar, drugintf_ora.jar, PBRCUtil.jar, PBRCEncryptionLib.jar") +
      row("Runs", "pbrc.drugintf_ora.DrugIntfProcA, then pbrc.drugintf_ora.OpasAttn") +
      row("List", "complete.list, except.list") +
      "</div></li></ol>" +
      '<p class="dayend-extra">Each server runs the hospitals named by its own fcs.server_new.list. Started is the 3 Dec start time.</p>' +
      hospitalTable(["Hospital", "FCS server", "Started"], hospitals) +
      "</section>";
  }

  function ruleBranch(title, script, ora, lists) {
    var jars = ora
      ? "drugintf.jar, drugintf_ora.jar, PBRCUtil.jar, PBRCEncryptionLib.jar. Runs pbrc.drugintf_ora.DrugIntfProcA, then pbrc.drugintf_ora.OpasAttn"
      : "drugintf.jar, PBRCUtil.jar, PBRCEncryptionLib.jar. Runs pbrc.drugintf.DrugIntfProcA, then pbrc.drugintf.OpasAttn";
    return '<div class="dayend-branch"><p class="branch-title">' + esc(title) + "</p>" +
      row("Script", script) +
      row("Jars", jars) +
      (lists ? row("List", lists) : "") +
      "</div>";
  }

  function step(number, scriptLabel, scriptValue, logLabel, logValue, listLabel, listValue, crons) {
    var cronRows = (crons || []).map(function (line) { return row("Crontab", line); }).join("");
    return '<li><span class="n">' + number + "</span><div>" +
      cronRows +
      row(scriptLabel, scriptValue) +
      row(logLabel, logValue) +
      (listLabel ? row(listLabel, listValue) : "") +
      "</div></li>";
  }

  function branch(title, files, script, logs, match, missing, lists) {
    var names = picked(logs, match);
    var live = names !== "none in this pull";
    var scriptText = present(files, script);
    if (scriptText === "not in this pull" && missing.indexOf(script) >= 0) scriptText = script + " (missing on the server)";
    var jars = title.indexOf("Other") === 0
      ? listed(files, ["drugintf.jar", "PBRCUtil.jar", "PBRCEncryptionLib.jar"]) + ". Runs pbrc.drugintf.DrugIntfProcA, then pbrc.drugintf.OpasAttn"
      : listed(files, ["drugintf.jar", "drugintf_ora.jar", "PBRCUtil.jar", "PBRCEncryptionLib.jar"]) + ". Runs pbrc.drugintf_ora.DrugIntfProcA, then pbrc.drugintf_ora.OpasAttn";
    return '<div class="dayend-branch' + (live ? " live" : "") + '">' +
      '<p class="branch-title">' + esc(title) + "</p>" +
      row("Script", scriptText) +
      row("Jars", jars) +
      (lists && lists.length ? row("List", listed(logs, lists)) : "") +
      "</div>";
  }

  function present(files, name) {
    return files.indexOf(name) >= 0 ? name : "not in this pull";
  }

  function listed(pool, names) {
    return names.map(function (name) {
      return pool.indexOf(name) >= 0 ? name : name + " (not in this pull)";
    }).join(", ");
  }

  function picked(logs, match) {
    var names = logs.filter(match);
    return names.length ? names.join(", ") : "none in this pull";
  }

  function mark(used, name) {
    if (name) used[name] = true;
  }

  function runByStamp(stamp) {
    for (var i = 0; i < runs.length; i++) {
      if (runs[i].stamp === stamp) return runs[i];
    }
    return null;
  }

  function rememberProdChecks(runs) {
    (runs || []).forEach(function (run) {
      ["cdcpbr01", "cdcpbr02"].forEach(function (host) {
        var bucket = run.hosts[host];
        if (!bucket || !bucket.logChecks || !bucket.logChecks.length) return;
        var grouped = {};
        bucket.logChecks.forEach(function (item) {
          var date = (/\.(\d{8})\.log/.exec(item.file) || [])[1] || "";
          if (!date) return;
          if (!grouped[date]) grouped[date] = [];
          grouped[date].push(item);
        });
        Object.keys(grouped).forEach(function (date) {
          savedChecks[run.stamp + "|" + host + "|" + date] = grouped[date];
        });
      });
    });
  }

  function loadLogDate(stamp, date) {
    var key = stamp + "|" + date;
    if (loadingLogDate === key) return;
    loadingLogDate = key;
    fetch("/dayend-pulls?logDate=" + encodeURIComponent(date) + "&stamp=" + encodeURIComponent(stamp)).then(function (res) {
      if (!res.ok) throw new Error("status " + res.status);
      return res.json();
    }).then(function (data) {
      (data.prodStamps || []).forEach(function (run) {
        if (run.stamp !== stamp) return;
        ["cdcpbr01", "cdcpbr02"].forEach(function (host) {
          var bucket = run.hosts[host];
          if (!bucket) return;
          savedChecks[stamp + "|" + host + "|" + date] = bucket.logChecks || [];
        });
      });
      loadingLogDate = "";
      if (selectedProd === stamp && selectedLogDate === date) paintHealth();
    }).catch(function () {
      loadingLogDate = "";
    });
  }

  function dayLabel(date) {
    return date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6);
  }

  function label(stamp) {
    return stamp.slice(0, 4) + "-" + stamp.slice(4, 6) + "-" + stamp.slice(6, 8) + " " +
      stamp.slice(9, 11) + ":" + stamp.slice(11, 13) + ":" + stamp.slice(13, 15);
  }

  function row(labelText, value) {
    return '<p class="dayend-row"><span class="k">' + esc(labelText) + '</span><span class="v">' + esc(value) + "</span></p>";
  }

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
