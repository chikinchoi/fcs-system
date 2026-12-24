(function () {
  var HOSP_KEY = "fcs-system:dhp-medd:hospital";
  var CONNECT_KEY = "fcs-system:health:connect";
  var USER_KEY = "fcs-system:health:user";
  var root = document.getElementById("view-dhp-medd");
  var hospital = localStorage.getItem(HOSP_KEY) || "HHH";
  var connect = localStorage.getItem(CONNECT_KEY) || "";
  var user = localStorage.getItem(USER_KEY) || "fcs_app";
  var running = false;
  var stopCtrl = null;

  render();
  root.addEventListener("input", onInput);
  root.addEventListener("click", onClick);

  function onInput(e) {
    var id = e.target.id;
    if (id === "medd-hospital") hospital = e.target.value;
    if (id === "medd-connect") connect = e.target.value;
    if (id === "medd-user") user = e.target.value;
    localStorage.setItem(HOSP_KEY, hospital);
    localStorage.setItem(CONNECT_KEY, connect);
    localStorage.setItem(USER_KEY, user);
  }

  function onClick(e) {
    var toggle = e.target.closest ? e.target.closest(".sql-toggle") : null;
    if (toggle) {
      var panel = toggle.closest("section");
      var block = panel ? panel.querySelector(".sql-block") : null;
      if (!block) return;
      block.hidden = !block.hidden;
      toggle.setAttribute("aria-expanded", block.hidden ? "false" : "true");
      return;
    }
    var range = e.target.getAttribute && e.target.getAttribute("data-range");
    if (range) {
      applyRange(range);
      run();
      return;
    }
    if (e.target.id === "medd-stop") {
      stop();
      return;
    }
    if (e.target.id !== "medd-run") return;
    run();
  }

  function applyRange(kind) {
    var day = new Date();
    if (kind === "yesterday") day.setDate(day.getDate() - 1);
    setClock("medd-start", day, "00:00");
    setClock("medd-end", day, "23:59");
  }

  function setClock(id, date, clock) {
    document.getElementById(id + "-date").value = datePart(date);
    document.getElementById(id + "-time").value = clock;
  }

  function datePart(date) {
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return date.getFullYear() + "-" + p(date.getMonth() + 1) + "-" + p(date.getDate());
  }

  function readStamp(id) {
    var day = document.getElementById(id + "-date").value;
    var clock = document.getElementById(id + "-time").value.trim();
    if (!day && !clock) return "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) return null;
    return day + "T" + clock;
  }

  function render() {
    root.innerHTML =
      '<div class="health-page">' +
      '<div class="dash-top"><h1>MEDD DHP rollout</h1><p class="src">This page is for fcs-medd-generic-wss. The DHP before and after page only counts rows that contain _logSource. This service does not write that marker. LegacySoapService does insert WS_TRANSACTION_LOG on an Oracle hospital: ws_key SOPD or OPAS, user FCS_USER. The DHP REST calls in OpasService do not insert a row. A Sybase hospital writes the Sybase log, which this page does not read. Password is used for this check and is not stored. The database read does not write.</p></div>' +
      callerTable() +
      '<div class="reg-fields">' +
      connectField("medd-connect", connect) +
      '<label>Username<input id="medd-user" spellcheck="false" autocomplete="off" value="' + escapeAttr(user) + '"></label>' +
      '<label>Password<input id="medd-pass" type="password" autocomplete="off"></label>' +
      '<label>Hospital<input id="medd-hospital" class="short" maxlength="10" spellcheck="false" value="' + escapeAttr(hospital) + '"></label>' +
      '<label>Start date<input id="medd-start-date" type="date"></label>' +
      '<label>Start time<input id="medd-start-time" class="clock" inputmode="numeric" maxlength="5" spellcheck="false" placeholder="HH:MM" autocomplete="off"></label>' +
      '<label>End date<input id="medd-end-date" type="date"></label>' +
      '<label>End time<input id="medd-end-time" class="clock" inputmode="numeric" maxlength="5" spellcheck="false" placeholder="HH:MM" autocomplete="off"></label>' +
      '<button type="button" data-range="yesterday">Yesterday</button>' +
      '<button type="button" data-range="today">Today</button>' +
      '<button type="button" id="medd-run" class="primary">Connect and load</button>' +
      '<button type="button" id="medd-stop" class="danger" disabled>Disconnect</button>' +
      '</div>' +
      '<p id="medd-msg" class="need" role="status"></p>' +
      '<div id="medd-out"></div>' +
      '</div>';
    document.getElementById("medd-out").innerHTML = '<p class="muted">Enter the database login and press Connect and load. Today is 00:00 through 23:59. The end minute is included.</p>';
    applyRange("today");
  }

  function callerTable() {
    var rows = [
      ["saveMeddPaymentPayha, saveMeddPaymentPms", "SOAP doCallWSOPAS and doCallWSOPAS_EIS", "REST findAppointment and findEisProfile", "SOAP writes a row. REST does not."],
      ["retrieveMeddReceipt", "SOAP doCallWSPatientInfo", "Still SOAP on dev-ops-to-api", "Writes a row. The MEDD flag does not switch this call."],
      ["checkClearanceTicketing, checkDrugPaymentTicketing, checkDrugClearanceByPms", "REST getFcsAppointment", "REST findAppointment", "Neither call writes a row."],
      ["opsRemoteFcsPikey, opsRemotePbrcGetApptOut, opsRemotePbrcOthersD", "OPAS remote procedure", "REST findAppointment or payment detail", "Neither call writes a row."]
    ].map(function (item) {
      return "<tr><td>" + escapeText(item[0]) + "</td><td>" + escapeText(item[1]) + "</td><td>" + escapeText(item[2]) + "</td><td>" + escapeText(item[3]) + "</td></tr>";
    }).join("");
    return '<section class="health-panel"><h2>What writes the log</h2><p class="src">The switch is USE_DHP_NEW_ENDPOINT_MEDD on dev-ops-to-api. The shared flag USE_DHP_NEW_ENDPOINT is what the other DHP page reads.</p><div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>API</th><th>Flag not Y</th><th>Flag Y</th><th>WS_TRANSACTION_LOG</th></tr></thead><tbody>' + rows + "</tbody></table></div></section>";
  }

  function run() {
    if (running) return;
    connect = document.getElementById("medd-connect").value;
    user = document.getElementById("medd-user").value;
    hospital = document.getElementById("medd-hospital").value;
    var start = readStamp("medd-start");
    var end = readStamp("medd-end");
    localStorage.setItem(HOSP_KEY, hospital);
    localStorage.setItem(CONNECT_KEY, connect);
    localStorage.setItem(USER_KEY, user);
    var pass = document.getElementById("medd-pass").value;
    var problems = [];
    if (!connect.trim() || !user.trim() || !pass) problems.push("Connection string, username, and password are required.");
    if (start == null || end == null) problems.push("Choose a date. Time is 24-hour HH:MM, from 00:00 to 23:59.");
    else if ((start && !end) || (!start && end)) problems.push("Enter both a start and an end.");
    var msg = document.getElementById("medd-msg");
    msg.textContent = problems.join(" ");
    if (problems.length) return;
    if (location.protocol === "file:") {
      msg.textContent = "Open http://127.0.0.1:8770/ after node regression-proxy.js. A file page cannot reach the database.";
      return;
    }
    running = true;
    document.getElementById("medd-run").disabled = true;
    document.getElementById("medd-stop").disabled = false;
    msg.textContent = "Reading. The session is read only.";
    stopCtrl = new AbortController();
    fetch("/dhp-medd", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        connectString: connect.trim(),
        user: user.trim(),
        password: pass,
        hospital: hospital.trim(),
        start: start,
        end: end
      }),
      signal: stopCtrl.signal
    }).then(function (res) {
      return res.json().then(function (body) { return { ok: res.ok, body: body }; });
    }).then(function (result) {
      if (!result.ok) throw new Error(result.body && result.body.error || "The check failed.");
      paint(result.body);
      msg.textContent = "";
    }).catch(function (err) {
      if (err && err.name === "AbortError") msg.textContent = "Disconnected.";
      else msg.textContent = err.message || "The check failed.";
    }).then(function () {
      running = false;
      stopCtrl = null;
      var btn = document.getElementById("medd-run");
      var stopBtn = document.getElementById("medd-stop");
      if (btn) btn.disabled = false;
      if (stopBtn) stopBtn.disabled = true;
    });
  }

  function stop() {
    if (stopCtrl) stopCtrl.abort();
    fetch("/dhp-medd/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: "{}"
    }).catch(function () {});
  }

  function paint(data) {
    var warnings = (data.warnings || []).map(function (text) {
      return '<p class="need">' + escapeText(text) + "</p>";
    }).join("");
    var rows = (data.rows || []).map(function (item) {
      return "<tr><td>" + escapeText(item.at) + "</td><td>" + escapeText(item.wsKey) + "</td><td>" + escapeText(item.user) + "</td><td>" + escapeText(item.responseCode) + "</td><td>" + escapeText(item.id) + "</td></tr>";
    }).join("");
    var table = (data.rows || []).length
      ? '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>When</th><th>WS key</th><th>User</th><th>Code</th><th>Id</th></tr></thead><tbody>' + rows + "</tbody></table></div>"
      : '<p class="muted">No FCS_USER SOAP row for this hospital in the rows read.</p>';
    document.getElementById("medd-out").innerHTML =
      '<div class="health-cards">' +
      '<article class="health-card"><div class="k">USE_DHP_NEW_ENDPOINT</div><div class="v">' + escapeText(data.flag || "blank") + "</div><div class=\"s\">" + escapeText(data.hospital || "") + "</div></article>" +
      '<article class="health-card"><div class="k">USE_DHP_NEW_ENDPOINT_MEDD</div><div class="v">' + escapeText(data.meddColumn ? (data.flagMedd || "blank") : "missing") + "</div><div class=\"s\">column this service reads</div></article>" +
      '<article class="health-card"><div class="k">FCS_USER SOAP rows</div><div class="v">' + escapeText(data.soapCount == null ? "" : data.soapCount) + "</div><div class=\"s\">other SOAP without _logSource: " + escapeText(data.otherSoapCount == null ? "" : data.otherSoapCount) + "</div></article>" +
      "</div>" +
      '<p class="src">' + escapeText(data.verdict || "") + "</p>" +
      warnings +
      '<p class="src">' + escapeText((data.start || "") + " to " + (data.end || "") + " · " + (data.coverage || "") + " · database " + (data.now || "")) + "</p>" +
      '<section class="health-panel"><h2>SOAP rows matching this service</h2><p class="src">These are Oracle WS_TRANSACTION_LOG rows for the hospital, ws_key SOPD or OPAS, user FCS_USER, and no _logSource. That is what LegacySoapService writes. Another caller with the same user and key is included. The request parameters are not shown.</p>' + table + "</section>" +
      '<section class="health-panel"><div class="panel-head"><h2>SQL</h2><button type="button" class="sql-toggle" aria-expanded="false">SQL</button></div><pre class="sql-block" hidden>' + escapeText((data.sql || []).join("\n\n")) + "</pre></section>";
  }

  function escapeText(value) {
    return String(value == null ? "" : value).replace(/[&<>]/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch];
    });
  }

  function escapeAttr(value) {
    return escapeText(value).replace(/"/g, "&quot;");
  }

  function connectField(id, value) {
    var list = [
      "jdbc:oracle:thin:@//pbroratst12c-vip:29801/CPBR0P1",
      "jdbc:oracle:thin:@//pbroratst11a-vip:29803/PAYHATS2",
      "jdbc:oracle:thin:@//pbrc-fcsds21-vip:20110/FCSAPP"
    ];
    if (value && list.indexOf(value) < 0) list.unshift(value);
    var options = '<option value="">Choose</option>' + list.map(function (item) {
      return '<option value="' + escapeAttr(item) + '"' + (item === value ? " selected" : "") + ">" + escapeText(item) + "</option>";
    }).join("");
    return '<label class="wide">Connection string<select id="' + id + '">' + options + "</select></label>";
  }
})();
