(function () {
  var CONNECT_KEY = "fcs-system:health:connect";
  var USER_KEY = "fcs-system:health:user";
  var root = document.getElementById("view-f6-health");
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
    if (id === "f6-health-connect") connect = e.target.value;
    if (id === "f6-health-user") user = e.target.value;
    localStorage.setItem(CONNECT_KEY, connect);
    localStorage.setItem(USER_KEY, user);
  }

  function onClick(e) {
    if (e.target.id === "f6-health-stop") {
      stop();
      return;
    }
    if (e.target.id !== "f6-health-run") return;
    run();
  }

  function render() {
    root.innerHTML =
      '<div class="health-page">' +
      '<div class="dash-top"><h1>F6 healthness</h1><p class="src">Password is used for this check and is not stored. One database session is opened and closed when the load finishes. Disconnect closes it sooner. Each read stops after 8 seconds. The session is read only. Leave the date blank to use the newest fc_f6_control batch. A chosen date reads that batch only. The dispense date and the status counts come from fc_f6_data for those batch numbers.</p></div>' +
      '<div class="reg-fields">' +
      connectField("f6-health-connect", connect) +
      '<label>Batch date<input id="f6-health-day" type="date"></label>' +
      '<label>Username<input id="f6-health-user" spellcheck="false" autocomplete="off" value="' + escapeAttr(user) + '"></label>' +
      '<label>Password<input id="f6-health-pass" type="password" autocomplete="off"></label>' +
      '<button type="button" id="f6-health-run" class="primary">Connect and load</button>' +
      '<button type="button" id="f6-health-stop" class="danger" disabled>Disconnect</button>' +
      '</div>' +
      '<p id="f6-health-msg" class="need" role="status"></p>' +
      '<div id="f6-health-out"></div>' +
      '</div>';
    document.getElementById("f6-health-out").innerHTML = '<p class="muted">Enter the database login and press Connect and load.</p>' + legend();
  }

  function run() {
    if (running) return;
    connect = document.getElementById("f6-health-connect").value;
    user = document.getElementById("f6-health-user").value;
    localStorage.setItem(CONNECT_KEY, connect);
    localStorage.setItem(USER_KEY, user);
    var pass = document.getElementById("f6-health-pass").value;
    var day = document.getElementById("f6-health-day").value;
    var problems = [];
    if (!connect.trim() || !user.trim() || !pass) problems.push("Connection string, username, and password are required.");
    var msg = document.getElementById("f6-health-msg");
    msg.textContent = problems.join(" ");
    if (problems.length) return;
    if (location.protocol === "file:") {
      msg.textContent = "Open http://127.0.0.1:8770/ after node regression-proxy.js. A file page cannot reach the database.";
      return;
    }
    running = true;
    document.getElementById("f6-health-run").disabled = true;
    document.getElementById("f6-health-stop").disabled = false;
    msg.textContent = "Reading. Disconnect closes this session if it runs too long. A query also stops after 8 seconds.";
    stopCtrl = new AbortController();
    fetch("/f6-health", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      signal: stopCtrl.signal,
      body: JSON.stringify({
        connectString: connect.trim(),
        user: user.trim(),
        password: pass,
        day: day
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
      var btn = document.getElementById("f6-health-run");
      var stopBtn = document.getElementById("f6-health-stop");
      if (btn) btn.disabled = false;
      if (stopBtn) stopBtn.disabled = true;
    });
  }

  function stop() {
    if (!running) return;
    var msg = document.getElementById("f6-health-msg");
    if (msg) msg.textContent = "Disconnecting. The database session is being closed.";
    if (stopCtrl) stopCtrl.abort();
    fetch("/f6-health/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: "{}"
    }).catch(function () {});
  }

  function paint(data) {
    var picked = document.getElementById("f6-health-day").value;
    var expected = compact(data.yesterday);
    var maxDisp = data.maxDisp || "";
    var rows = data.rows || [];
    var body = rows.map(function (row) {
      var cls = row.dispDate === expected ? "mark-go" : "mark-old";
      return "<tr><td>" + escapeText(row.hospital || "—") + "</td><td class=\"" + cls + "\">" + escapeText(showDay(row.dispDate) || "—") + "</td><td>" + escapeText(row.rows) + "</td><td>" + escapeText(row.n) + "</td><td>" + escapeText(row.y) + "</td><td>" + escapeText(row.e) + "</td><td>" + escapeText(row.x) + "</td></tr>";
    }).join("");
    var headline = maxDisp
      ? (picked ? "Batch " : "Newest batch ") + (data.batchDay || "—") + ". Max dispense date " + showDay(maxDisp) + " across " + (data.hospitals || 0) + " hospitals."
      : "No fc_f6_control batch was found.";
    document.getElementById("f6-health-out").innerHTML =
      '<p class="src">' + escapeText(data.now ? "database " + data.now + ". " : "") + escapeText(headline) + "</p>" +
      (body ? '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Hospital</th><th>Max dispense date</th><th>Rows</th><th>N</th><th>Y</th><th>E</th><th>X</th></tr></thead><tbody>' + body + "</tbody></table></div>" : "") +
      '<p class="src">Green means the max dispense date is yesterday, ' + escapeText(showDay(expected) || "—") + '. Yellow means it is any other day. The batch date only chooses which day to read.</p>' +
      legend() +
      '<section class="health-panel"><h2>SQL</h2><pre class="sql-block">' + escapeText((data.sql || []).join("\n\n")) + "</pre></section>";
  }

  function legend() {
    return '<section class="health-panel"><h2>process_status</h2><div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Status</th><th>Meaning</th></tr></thead><tbody>' +
      "<tr><td>N</td><td>The 06:00 load wrote the line. The charge job has not finished it.</td></tr>" +
      "<tr><td>Y</td><td>The charge job finished the line. A pay flag X skip is also marked Y, and no charge is created for that skip.</td></tr>" +
      "<tr><td>E</td><td>The charge job failed. The error is also written to fc_f6_data_exception.</td></tr>" +
      "<tr><td>X</td><td>The row already has this status. The current charge job writes Y or E, not X.</td></tr>" +
      "</tbody></table></div></section>";
  }

  function compact(day) {
    return String(day || "").replace(/-/g, "");
  }

  function showDay(value) {
    var text = String(value || "");
    if (/^\d{8}$/.test(text)) return text.slice(0, 4) + "-" + text.slice(4, 6) + "-" + text.slice(6);
    return text;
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
