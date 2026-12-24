(function () {
  var CONNECT_KEY = "fcs-system:health:connect";
  var USER_KEY = "fcs-system:health:user";
  var root = document.getElementById("view-payha-path");
  if (!root) return;
  var connect = localStorage.getItem(CONNECT_KEY) || "";
  var user = localStorage.getItem(USER_KEY) || "fcs_app";
  var running = false;
  var stopCtrl = null;

  render();
  root.addEventListener("input", onInput);
  root.addEventListener("change", onInput);
  root.addEventListener("click", onClick);

  function onInput(e) {
    var id = e.target.id;
    if (id === "payha-path-connect") connect = e.target.value;
    if (id === "payha-path-user") user = e.target.value;
    localStorage.setItem(CONNECT_KEY, connect);
    localStorage.setItem(USER_KEY, user);
  }

  function onClick(e) {
    if (e.target.id === "payha-path-stop") {
      stop();
      return;
    }
    if (e.target.id !== "payha-path-run") return;
    run();
  }

  function render() {
    root.innerHTML =
      '<div class="health-page">' +
      '<div class="dash-top"><h1>PayHa path healthness</h1><p class="src">Password is used for this check and is not stored. One database session is opened for this page and closed when the load finishes. Disconnect closes it sooner. Each read stops after 8 seconds. The session is read only, and it is not the CMS path session. Each read is the newest or oldest row for the whole table, so there is no hospital filter. The index read uses an index that starts with process_ind and system_dtm. Closed is the newest process_ind Y. Open is the oldest process_ind N. Charging reads the newest push_dtm when an index starts with that column. A time on today means that step wrote today. None waiting is an empty open queue. A waiting row from before today has not been taken by the create loop. The hospital column is the hospital on that row.</p></div>' +
      '<div class="reg-fields">' +
      connectField("payha-path-connect", connect) +
      '<label>Username<input id="payha-path-user" spellcheck="false" autocomplete="off" value="' + escapeAttr(user) + '"></label>' +
      '<label>Password<input id="payha-path-pass" type="password" autocomplete="off"></label>' +
      '<button type="button" id="payha-path-run" class="primary">Connect and load</button>' +
      '<button type="button" id="payha-path-stop" class="danger" disabled>Disconnect</button>' +
      '</div>' +
      '<p id="payha-path-msg" class="need" role="status"></p>' +
      '<div id="payha-path-out"></div>' +
      '</div>';
    document.getElementById("payha-path-out").innerHTML = '<p class="muted">Enter the database login and press Connect and load.</p>';
  }

  function run() {
    if (running) return;
    connect = document.getElementById("payha-path-connect").value;
    user = document.getElementById("payha-path-user").value;
    localStorage.setItem(CONNECT_KEY, connect);
    localStorage.setItem(USER_KEY, user);
    var pass = document.getElementById("payha-path-pass").value;
    var problems = [];
    if (!connect.trim() || !user.trim() || !pass) problems.push("Connection string, username, and password are required.");
    var msg = document.getElementById("payha-path-msg");
    msg.textContent = problems.join(" ");
    if (problems.length) return;
    if (location.protocol === "file:") {
      msg.textContent = "Open http://127.0.0.1:8770/ after node regression-proxy.js. A file page cannot reach the database.";
      return;
    }
    running = true;
    document.getElementById("payha-path-run").disabled = true;
    document.getElementById("payha-path-stop").disabled = false;
    msg.textContent = "Reading. Disconnect closes this session if it runs too long. A query also stops after 8 seconds.";
    stopCtrl = new AbortController();
    fetch("/payha-path", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      signal: stopCtrl.signal,
      body: JSON.stringify({
        connectString: connect.trim(),
        user: user.trim(),
        password: pass
      })
    }).then(function (res) {
      return res.json().then(function (body) { return { ok: res.ok, body: body }; });
    }).then(function (pack) {
      if (!pack.ok) throw new Error(pack.body && pack.body.error || "The check failed.");
      paint(pack.body);
      msg.textContent = "";
    }).catch(function (err) {
      if (err && err.name === "AbortError") msg.textContent = "Disconnected. The database session was closed.";
      else msg.textContent = err && err.message ? err.message : "The runner did not answer. Start node regression-proxy.js and open http://127.0.0.1:8770/.";
    }).then(function () {
      running = false;
      stopCtrl = null;
      var btn = document.getElementById("payha-path-run");
      var stopBtn = document.getElementById("payha-path-stop");
      if (btn) btn.disabled = false;
      if (stopBtn) stopBtn.disabled = true;
    });
  }

  function stop() {
    if (!running) return;
    var msg = document.getElementById("payha-path-msg");
    if (msg) msg.textContent = "Disconnecting. The database session is being closed.";
    if (stopCtrl) stopCtrl.abort();
    fetch("/payha-path/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: "{}"
    }).catch(function () {});
  }

  function paint(data) {
    var today = String(data.now || "").slice(0, 10);
    var rows = data.rows || [];
    var body = rows.map(function (row) {
      return "<tr><td>" + escapeText(row.label) + "</td><td>" + escapeText(row.table) + "</td><td class=\"" + mark(row, today) + "\">" + escapeText(whenText(row)) + "</td><td>" + escapeText(row.ran ? (row.hospital || "—") : "—") + "</td><td>" + escapeText(row.ran ? (row.detail || "—") : "—") + "</td></tr>";
    }).join("");
    var notes = rows.filter(function (row) { return row.reason; }).map(function (row) {
      return '<p class="need">' + escapeText(row.label + ": " + row.reason) + "</p>";
    }).join("");
    document.getElementById("payha-path-out").innerHTML =
      '<p class="src">' + escapeText(data.now ? "database " + data.now : "") + "</p>" +
      notes +
      (body ? '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Step</th><th>Table</th><th>Time</th><th>Hospital</th><th>Case or order</th></tr></thead><tbody>' + body + "</tbody></table></div>" : "") +
      '<section class="health-panel"><h2>SQL</h2><pre class="sql-block">' + escapeText((data.sql || []).join("\n\n")) + "</pre></section>";
  }

  function whenText(row) {
    if (!row.ran) return "Not read";
    if (row.kind === "waiting" && !row.at) return "None waiting";
    return row.at || "No rows";
  }

  function mark(row, today) {
    if (!row.ran || !row.at) {
      if (row.ran && row.kind === "waiting" && !row.at) return "mark-go";
      return "";
    }
    var same = today && row.at.slice(0, 10) === today;
    if (row.kind === "waiting") return same ? "mark-review" : "mark-diff";
    return same ? "mark-go" : "mark-stop";
  }

  function escapeText(text) {
    return String(text == null ? "" : text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function escapeAttr(text) {
    return escapeText(text).replace(/"/g, "&quot;");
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
