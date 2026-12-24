var http = require("http");
var https = require("https");
var fs = require("fs");
var path = require("path");
var readline = require("readline");
var zlib = require("zlib");
var spawn = require("child_process").spawn;
var url = require("url");
var healthDb = require("./health-db");
var dayCount = require("./day-count-db");
var medPath = require("./med-path-db");
var payhaPath = require("./payha-path-db");
var f6Health = require("./f6-health-db");
var dhpDb = require("./dhp-db");
var dhpMeddDb = require("./dhp-medd-db");
var prodCr = require("./prod-cr");

var PORT = 8770;
var dayendBusy = false;
var scriptBusy = false;
var scriptChild = null;
var ROOT = __dirname;
var TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
var WRITE = [
  "savedrug", "savesfi", "inserthkid", "savemedd", "updatemedd",
  "fcspupayha", "batchgenrcpt", "syncsdc", "fcspuprocess", "fcspuf6",
  "updpatient", "unconfirm", "amendorder", "createsfi", "payhacreatesfi",
  "recheckdispense", "drugpayment131", "webpudrug", "batchupload",
  "renameticket", "pharmticket", "drugmachinestatus", "savepayment",
  "saveattend", "cancelreceipt", "/cutoff", "reprint"
];

var server = http.createServer(function (req, res) {
  cors(res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  var route = req.url.split("?")[0];
  if (route === "/proxy" && req.method === "POST") {
    readBody(req, function (raw) {
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      forward(msg, res);
    });
    return;
  }
  if (route === "/health/disconnect" && req.method === "POST") {
    healthDb.disconnect(function (status, body) { send(res, status, body); });
    return;
  }
  if (route === "/med-path/disconnect" && req.method === "POST") {
    medPath.disconnect(function (status, body) { send(res, status, body); });
    return;
  }
  if (route === "/med-path" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 8000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      medPath.run(msg, function (status, body) { send(res, status, body); }, res);
    });
    return;
  }
  if (route === "/f6-health/disconnect" && req.method === "POST") {
    f6Health.disconnect(function (status, body) { send(res, status, body); });
    return;
  }
  if (route === "/f6-health" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 8000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      f6Health.run(msg, function (status, body) { send(res, status, body); }, res);
    });
    return;
  }
  if (route === "/payha-path/disconnect" && req.method === "POST") {
    payhaPath.disconnect(function (status, body) { send(res, status, body); });
    return;
  }
  if (route === "/payha-path" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 8000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      payhaPath.run(msg, function (status, body) { send(res, status, body); }, res);
    });
    return;
  }
  if (route === "/dhp/disconnect" && req.method === "POST") {
    dhpDb.disconnect(function (status, body) { send(res, status, body); });
    return;
  }
  if (route === "/dhp-medd/disconnect" && req.method === "POST") {
    dhpMeddDb.disconnect(function (status, body) { send(res, status, body); });
    return;
  }
  if (route === "/dhp-medd" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 8000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      dhpMeddDb.run(msg, function (status, body) { send(res, status, body); }, res);
    });
    return;
  }
  if (route === "/dhp" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 350000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      dhpDb.run(msg, function (status, body) { send(res, status, body); }, res);
    });
    return;
  }
  if (route === "/prod-cr" && req.method === "GET") {
    fs.readFile(path.join(ROOT, "prod-cr.html"), function (err, data) {
      if (err) {
        res.writeHead(404, { "Cache-Control": "no-store" });
        res.end("missing");
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(data);
    });
    return;
  }
  if (route === "/prod-cr-data" && req.method === "GET") {
    prodCr.sendData(res);
    return;
  }
  if (route === "/prod-cr-pairs" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 200000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      prodCr.sendPairs(msg, res);
    });
    return;
  }
  if (route === "/prod-cr-file" && req.method === "GET") {
    prodCr.sendFile(req, res);
    return;
  }
  if (route === "/day-count/disconnect" && req.method === "POST") {
    dayCount.disconnect(function (status, body) { send(res, status, body); });
    return;
  }
  if (route === "/day-count" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 8000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      dayCount.run(msg, function (status, body) { send(res, status, body); }, res);
    });
    return;
  }
  if (route === "/notes/pay-flag" && req.method === "GET") {
    fs.readFile(path.join(ROOT, "notes", "pay-flag.json"), "utf8", function (err, text) {
      if (err) return send(res, 200, { saved: false, rows: null });
      try { send(res, 200, JSON.parse(text)); }
      catch (e) { send(res, 200, { saved: false, rows: null }); }
    });
    return;
  }
  if (route === "/notes/pay-flag" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 40000) return send(res, 413, { error: "The table is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      var rows = msg && msg.rows;
      if (!Array.isArray(rows) || rows.length > 40) return send(res, 400, { error: "The table rows are not valid." });
      var clean = [];
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i] || {};
        var cells = row.cells;
        if (!Array.isArray(cells) || cells.length !== 5) return send(res, 400, { error: "Each row needs five cells." });
        var stored = [];
        for (var c = 0; c < cells.length; c++) {
          var text = cells[c] == null ? "" : String(cells[c]);
          if (text.length > 500) return send(res, 400, { error: "A cell is too long." });
          stored.push(text);
        }
        var hit = row.hit == null ? "" : String(row.hit);
        if (hit.length > 40) return send(res, 400, { error: "A row mark is too long." });
        clean.push({ hit: hit, obsolete: row.obsolete === true, cells: stored });
      }
      var dir = path.join(ROOT, "notes");
      fs.mkdir(dir, function () {
        var body = JSON.stringify({ saved: true, rows: clean }, null, 2);
        fs.writeFile(path.join(dir, "pay-flag.json"), body, "utf8", function (err) {
          if (err) return send(res, 500, { error: "The table could not be saved." });
          send(res, 200, { saved: true, rows: clean.length });
        });
      });
    });
    return;
  }
  if (route === "/notes/email-support" && req.method === "GET") {
    fs.readFile(path.join(ROOT, "notes", "email-support.json"), "utf8", function (err, text) {
      if (err) return send(res, 200, { saved: false, items: null });
      try { send(res, 200, JSON.parse(text)); }
      catch (e) { send(res, 200, { saved: false, items: null }); }
    });
    return;
  }
  if (route === "/notes/email-support" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 120000) return send(res, 413, { error: "The page is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      var items = msg && msg.items;
      if (!Array.isArray(items) || items.length > 40) return send(res, 400, { error: "The mail list is not valid." });
      var clean = [];
      for (var i = 0; i < items.length; i++) {
        var item = items[i] || {};
        var title = item.title == null ? "" : String(item.title);
        var sqlNote = item.sqlNote == null ? "" : String(item.sqlNote);
        var sql = item.sql == null ? "" : String(item.sql);
        if (title.length > 300 || sqlNote.length > 1000 || sql.length > 60000) return send(res, 400, { error: "A mail field is too long." });
        var points = item.points;
        if (!Array.isArray(points) || points.length > 40) return send(res, 400, { error: "The points are not valid." });
        var stored = [];
        for (var p = 0; p < points.length; p++) {
          var point = points[p] == null ? "" : String(points[p]);
          if (point.length > 2000) return send(res, 400, { error: "A point is too long." });
          stored.push(point);
        }
        clean.push({ title: title, points: stored, sqlNote: sqlNote, sql: sql });
      }
      var dir = path.join(ROOT, "notes");
      fs.mkdir(dir, function () {
        var body = JSON.stringify({ saved: true, items: clean }, null, 2);
        fs.writeFile(path.join(dir, "email-support.json"), body, "utf8", function (err) {
          if (err) return send(res, 500, { error: "The page could not be saved." });
          send(res, 200, { saved: true, items: clean.length });
        });
      });
    });
    return;
  }
  if (route === "/dayend-pulls" && req.method === "GET") {
    sendDayendPulls(req, res);
    return;
  }
  if (route === "/dayend-run" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 4000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      startDayendPull(msg, res);
    });
    return;
  }
  if (route === "/script-run" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 2000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      startScriptRun(msg, res);
    });
    return;
  }
  if (route === "/script-last" && req.method === "GET") {
    scriptLastTimes(function (times) { send(res, 200, times); });
    return;
  }
  if (route === "/regression-status" && req.method === "GET") {
    var statusUrl = new URL(req.url, "http://127.0.0.1");
    send(res, 200, regressionStatus(statusUrl.searchParams.get("env") || ""));
    return;
  }
  if (route === "/incident-scan" && req.method === "GET") {
    var scanUrl = new URL(req.url, "http://127.0.0.1");
    var pair = scanUrl.searchParams.get("pair") || "all";
    var day = scanUrl.searchParams.get("day") || "";
    incidentScan(pair, day, function (body) { send(res, 200, body); });
    return;
  }
  if (route === "/incident-days" && req.method === "GET") {
    incidentDays(function (body) { send(res, 200, body); });
    return;
  }
  if (route === "/incident-noise" && req.method === "GET") {
    send(res, 200, { rows: INCIDENT_NOISE });
    return;
  }
  if (route === "/health" && req.method === "POST") {
    readBody(req, function (raw) {
      if (raw.length > 8000) return send(res, 413, { error: "The request is too large." });
      var msg;
      try { msg = JSON.parse(raw || "{}"); }
      catch (e) { return send(res, 400, { error: "Request is not JSON." }); }
      healthDb.run(msg, function (status, body) { send(res, status, body); }, res);
    });
    return;
  }
  serveFile(req, res);
});

server.listen(PORT, "127.0.0.1", function () {
  console.log("Regression runner at http://127.0.0.1:" + PORT + "/");
});

function forward(msg, res) {
  var target;
  try { target = new URL(msg.url); }
  catch (e) { return send(res, 400, { error: "The address is not a URL." }); }
  if (target.protocol !== "http:" && target.protocol !== "https:") {
    return send(res, 400, { error: "Only http and https addresses can be called." });
  }
  var pathName = target.pathname.toLowerCase();
  for (var i = 0; i < WRITE.length; i++) {
    if (pathName.indexOf(WRITE[i]) >= 0) {
      return send(res, 403, { error: "This page does not send a call that writes." });
    }
  }
  var lib = target.protocol === "https:" ? https : http;
  var body = JSON.stringify(msg.body == null ? {} : msg.body);
  var out = lib.request({
    protocol: target.protocol,
    hostname: target.hostname,
    port: target.port,
    path: target.pathname + target.search,
    method: msg.method || "POST",
    headers: {
      "Accept": "application/json",
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(body)
    },
    timeout: 20000
  }, function (up) {
    var chunks = [];
    up.on("data", function (c) { chunks.push(c); });
    up.on("end", function () {
      send(res, 200, { status: up.statusCode, body: Buffer.concat(chunks).toString("utf8") });
    });
  });
  out.on("timeout", function () { out.destroy(new Error("The host did not answer in time.")); });
  out.on("error", function (err) {
    send(res, 502, { error: "The runner could not reach the host. " + err.message });
  });
  out.end(body);
}

var EAR_DIR = "C:\\Users\\CCK585\\Desktop\\Doc\\FCS\\fcs-deployment";
var SCRIPT_JOBS = {
  png: pyJob(
    "self-scripts/pull-server/pull-sit-receipt-png/pull-war-png.py",
    [],
    "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-sit-receipt-png\\pull-war-png.py"
  ),
  "log-sit": pyJob(
    "self-scripts/pull-server/pull-log/pull-log-winscp.py",
    ["sit", "--days", "1"],
    "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py sit --days 1"
  ),
  "log-uat": pyJob(
    "self-scripts/pull-server/pull-log/pull-log-winscp.py",
    ["uat", "--days", "1"],
    "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py uat --days 1"
  ),
  "log-76": pyJob(
    "self-scripts/pull-server/pull-log/pull-log-winscp.py",
    ["prod", "--primary", "76", "--days", "1"],
    "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py prod --primary 76 --days 1"
  ),
  "log-78": pyJob(
    "self-scripts/pull-server/pull-log/pull-log-winscp.py",
    ["prod", "--primary", "78", "--days", "1"],
    "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py prod --primary 78 --days 1"
  ),
  "log-all": pyJob(
    "self-scripts/pull-server/pull-log/pull-log-winscp.py",
    ["prod", "--all", "--days", "1"],
    "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\npy -3 self-scripts\\pull-server\\pull-log\\pull-log-winscp.py prod --all --days 1"
  ),
  "db-sit": nodeJob("db.sit.json"),
  "db-uat": nodeJob("db.uat.json"),
  "db-prod": nodeJob("db.prod.json"),
  magic: {
    cmd: "py",
    args: ["-3", "magicword.py"],
    cwd: path.join(ROOT, "self-scripts", "magicword"),
    display: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\magicword\npy .\\magicword.py",
    redact: false,
    timeout: 60 * 1000
  },
  "ear-6e": earJob("6e"),
  "ear-8e": earJob("8e"),
  "dayend-sit": dayendJob(["sit"], "py -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py sit"),
  "dayend-aat": dayendJob(["aat"], "py -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py aat"),
  "dayend-fps": dayendJob(["fps"], "py -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py fps"),
  "dayend-prod": dayendJob(["prod"], "py -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py prod"),
  "dayend-01": dayendJob(["prod", "--host", "cdcpbr01"], "py -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py prod --host cdcpbr01"),
  "dayend-02": dayendJob(["prod", "--host", "cdcpbr02"], "py -3 self-scripts\\pull-backend-job-server\\pull-dayend\\pull-dayend.py prod --host cdcpbr02"),
  "reg-search-sit": regressionJob("search-case.js", "sit"),
  "reg-search-uat": regressionJob("search-case.js", "uat"),
  "reg-search-fps": regressionJob("search-case.js", "fps"),
  "reg-search-prod": regressionJob("search-case.js", "prod"),
  "reg-reports-sit": regressionJob("download-reports.js", "sit"),
  "reg-reports-uat": regressionJob("download-reports.js", "uat"),
  "reg-reports-fps": regressionJob("download-reports.js", "fps"),
  "reg-reports-prod": regressionJob("download-reports.js", "prod"),
  "reg-mam-sit": regressionJob("mam-reprint.js", "sit"),
  "reg-mam-uat": regressionJob("mam-reprint.js", "uat"),
  "reg-mam-fps": regressionJob("mam-reprint.js", "fps"),
  "reg-mam-prod": regressionJob("mam-reprint.js", "prod")
};

function pyJob(scriptRel, args, display) {
  return {
    cmd: "py",
    args: ["-3", scriptRel].concat(args),
    cwd: ROOT,
    display: display,
    timeout: 45 * 60 * 1000
  };
}

function nodeJob(configName) {
  return {
    cmd: "node",
    args: ["self-scripts/pull-db-code/pull-db-code.js", configName],
    cwd: ROOT,
    display: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\nnode self-scripts\\pull-db-code\\pull-db-code.js " + configName,
    timeout: 45 * 60 * 1000
  };
}

function regressionJob(scriptName, envName) {
  return {
    cmd: "node",
    args: ["self-scripts/fcs-regression-scripts/" + scriptName, envName],
    cwd: ROOT,
    display: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\\self-scripts\\fcs-regression-scripts\nnode " + scriptName + " " + envName,
    timeout: 45 * 60 * 1000
  };
}

function dayendJob(args, shown) {
  return {
    cmd: "py",
    args: ["-3", "self-scripts/pull-backend-job-server/pull-dayend/pull-dayend.py"].concat(args),
    cwd: ROOT,
    display: "cd C:\\Users\\CCK585\\Desktop\\workspace\\fcs-system\n" + shown,
    timeout: 45 * 60 * 1000
  };
}

function earJob(target) {
  return {
    cmd: "powershell.exe",
    args: [
      "-NoProfile",
      "-ExecutionPolicy", "Bypass",
      "-Command",
      "& { & '.\\backup-ear.ps1' -Target '" + target + "' *>&1 | ForEach-Object { $_.ToString() } }"
    ],
    cwd: EAR_DIR,
    display: "cd C:\\Users\\CCK585\\Desktop\\Doc\\FCS\\fcs-deployment\n.\\backup-ear.ps1 -Target " + target,
    redactFile: path.join(EAR_DIR, "backup-ear.ps1"),
    timeout: 45 * 60 * 1000
  };
}

function startScriptRun(msg, res) {
  var id = msg && typeof msg.id === "string" ? msg.id : "";
  var job = SCRIPT_JOBS[id];
  if (!job) return send(res, 400, { error: "Unknown script." });
  if (scriptBusy) return send(res, 409, { error: "A script is already running." });
  scriptBusy = true;
  var finished = false;
  var pending = "";
  var child = spawn(job.cmd, job.args, {
    cwd: job.cwd,
    windowsHide: true,
    env: Object.assign({}, process.env, { PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" })
  });
  scriptChild = child;
  var secrets = job.redact === false ? [] : loadScriptSecrets(job);
  var timer = setTimeout(function () { stopScriptChild(child); }, job.timeout || 45 * 60 * 1000);
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    "Connection": "keep-alive"
  });
  function emit(obj) {
    if (finished) return;
    try { res.write("data: " + JSON.stringify(obj) + "\n\n"); }
    catch (e) { finish(1); }
  }
  function take(chunk) {
    pending += redact(chunk.toString("utf8"), secrets);
    var bits = pending.split(/\r\n|\n|\r/);
    pending = bits.pop();
    bits.forEach(function (line) { emit({ line: cleanScriptLine(line) }); });
  }
  function finish(code) {
    if (finished) return;
    clearTimeout(timer);
    if (pending) emit({ line: cleanScriptLine(pending) });
    pending = "";
    finished = true;
    try { res.write("data: " + JSON.stringify({ done: true, code: code == null ? 1 : code }) + "\n\n"); }
    catch (e) { /* the browser already left */ }
    scriptBusy = false;
    if (scriptChild === child) scriptChild = null;
    try { res.end(); } catch (e) { /* already closed */ }
  }
  emit({ command: job.display });
  child.stdout.on("data", take);
  child.stderr.on("data", take);
  child.on("error", function (err) {
    emit({ line: "The script could not start. " + err.message });
    finish(1);
  });
  child.on("close", function (code) { finish(code); });
  res.on("close", function () {
    if (!finished) stopScriptChild(child);
  });
}

function stopScriptChild(child) {
  if (!child || !child.pid) return;
  if (process.platform === "win32") {
    var killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
    killer.on("error", function () {
      try { child.kill(); } catch (e) { /* already gone */ }
    });
    return;
  }
  try { child.kill(); } catch (e) { /* already gone */ }
}

function cleanScriptLine(line) {
  var text = String(line).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  if (text.length > 4000) text = text.slice(0, 4000) + " …";
  return text;
}

function loadScriptSecrets(job) {
  var secrets = [];
  var files = [
    path.join(ROOT, "self-scripts", "pull-server", "servers.local.json"),
    path.join(ROOT, "self-scripts", "pull-backend-job-server", "servers.local.json"),
    path.join(ROOT, "self-scripts", "pull-server", "pull-sit-receipt-png", "sftp-png.local.json"),
    path.join(ROOT, "self-scripts", "pull-db-code", "db.sit.json"),
    path.join(ROOT, "self-scripts", "pull-db-code", "db.uat.json"),
    path.join(ROOT, "self-scripts", "pull-db-code", "db.prod.json"),
    path.join(ROOT, "self-scripts", "fcs-regression-scripts", "sit", "login.local.json"),
    path.join(ROOT, "self-scripts", "fcs-regression-scripts", "uat", "login.local.json"),
    path.join(ROOT, "self-scripts", "fcs-regression-scripts", "fps", "login.local.json"),
    path.join(ROOT, "self-scripts", "fcs-regression-scripts", "prod", "login.local.json")
  ];
  if (job.redactFile) files.push(job.redactFile);
  files.forEach(function (file) {
    var text;
    try { text = fs.readFileSync(file, "utf8"); }
    catch (e) { return; }
    if (/\.ps1$/i.test(file)) {
      var re = /Password\s*=\s*'([^']+)'/g;
      var found;
      while ((found = re.exec(text))) pushScriptSecret(secrets, found[1]);
      return;
    }
    try { walkScriptSecrets(JSON.parse(text), secrets); }
    catch (e) { /* a missing or broken login file is skipped */ }
  });
  return secrets;
}

function walkScriptSecrets(node, secrets) {
  if (!node || typeof node !== "object") return;
  Object.keys(node).forEach(function (key) {
    var value = node[key];
    if (/pass|pwd|secret/i.test(key) && typeof value === "string") pushScriptSecret(secrets, value);
    else if (value && typeof value === "object") walkScriptSecrets(value, secrets);
  });
}

function pushScriptSecret(secrets, value) {
  if (value && value.length >= 4 && secrets.indexOf(value) < 0) secrets.push(value);
}

function startDayendPull(msg, res) {
  if (dayendBusy) return send(res, 409, { error: "A pull is already running." });
  var scope = msg && msg.scope;
  var given = msg && msg.passwords && typeof msg.passwords === "object" ? msg.passwords : {};
  var script = path.join(ROOT, "self-scripts", "pull-backend-job-server", "pull-dayend", "pull-dayend.py");
  var args = ["-3", script];
  var passwords = {};
  if (scope === "nonprod") {
    var devPassword = cleanPassword(given.cdcdev04);
    if (!devPassword) return send(res, 400, { error: "Enter the cdcdev04 password." });
    passwords.cdcdev04 = devPassword;
  } else if (scope === "prod") {
    args.push("prod");
    ["cdcpbr01", "cdcpbr02"].forEach(function (host) {
      var value = cleanPassword(given[host]);
      if (value) passwords[host] = value;
    });
    var hosts = Object.keys(passwords);
    if (!hosts.length) return send(res, 400, { error: "Enter a password for cdcpbr01 or cdcpbr02." });
    if (hosts.length === 1) args.push("--host", hosts[0]);
  } else {
    return send(res, 400, { error: "Choose non-production or production." });
  }
  var hospital = cleanHospital(msg && msg.hospital);
  if (msg && msg.hospital && !hospital) return send(res, 400, { error: "Hospital code looks wrong." });
  if (hospital) args.push("--hospital", hospital);
  dayendBusy = true;
  var sent = false;
  function finish(status, body) {
    if (sent) return;
    sent = true;
    dayendBusy = false;
    send(res, status, body);
  }
  var child = spawn("py", args, {
    cwd: ROOT,
    windowsHide: true,
    env: Object.assign({}, process.env, { DAYEND_PASSWORDS: JSON.stringify(passwords) })
  });
  var output = "";
  function keep(chunk) {
    output += chunk.toString("utf8");
    if (output.length > 20000) output = output.slice(-20000);
  }
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  var timer = setTimeout(function () {
    child.kill();
  }, 20 * 60 * 1000);
  child.on("close", function (code) {
    clearTimeout(timer);
    var secrets = Object.keys(passwords).map(function (host) { return passwords[host]; });
    var lines = redact(output, secrets).trim().split(/\r?\n/).filter(Boolean);
    var summary = lines.length ? lines[lines.length - 1] : "The pull ended.";
    if (code !== 0) return finish(200, { ok: false, summary: summary });
    saveDayendPasswords(passwords, function (err, saved) {
      var note = err
        ? " The password was not saved."
        : " Password saved for " + saved.join(", ") + ".";
      finish(200, { ok: true, summary: summary + note });
    });
  });
  child.on("error", function (err) {
    clearTimeout(timer);
    finish(500, { error: "The pull could not start. " + err.message });
  });
}

function saveDayendPasswords(passwords, done) {
  var file = path.join(ROOT, "self-scripts", "pull-backend-job-server", "servers.local.json");
  fs.readFile(file, "utf8", function (err, raw) {
    if (err) return done(err);
    var data;
    try { data = JSON.parse(raw); }
    catch (e) { return done(e); }
    if (!data || typeof data !== "object") return done(new Error("login file"));
    var saved = [];
    Object.keys(passwords).forEach(function (host) {
      if (!data[host] || typeof data[host] !== "object") return;
      data[host].password = passwords[host];
      saved.push(host);
    });
    if (!saved.length) return done(new Error("no host"));
    fs.writeFile(file, JSON.stringify(data, null, 2) + "\n", "utf8", function (writeErr) {
      done(writeErr, saved);
    });
  });
}

function cleanHospital(value) {
  var text = value == null ? "" : String(value).trim().toUpperCase();
  if (!text) return "";
  return /^[A-Z0-9]{2,6}$/.test(text) ? text : "";
}

function cleanPassword(value) {
  var text = value == null ? "" : String(value);
  if (text.length > 200) return "";
  return text;
}

function redact(text, secrets) {
  var out = String(text);
  secrets.forEach(function (secret) {
    if (secret) out = out.split(secret).join("");
  });
  return out;
}

function sendDayendPulls(req, res) {
  var query = new URL(req.url, "http://127.0.0.1").searchParams;
  var logDate = query.get("logDate") || "";
  var onlyStamp = query.get("stamp") || "";
  if (!/^\d{8}$/.test(logDate)) logDate = "";
  if (!/^\d{8}_\d{6}$/.test(onlyStamp)) onlyStamp = "";
  var base = DAYEND;
  var buckets = ["out_sit", "out_aat", "out_fps"];
  var seen = {};
  buckets.forEach(function (bucket) {
    var names = readDir(path.join(base, bucket));
    names.forEach(function (name) {
      if (!/^\d{8}_\d{6}$/.test(name)) return;
      var full = path.join(base, bucket, name);
      try {
        if (fs.statSync(full).isDirectory()) seen[name] = true;
      } catch (e) { /* skip a name that disappears while listing */ }
    });
  });
  var stamps = Object.keys(seen).sort().reverse().map(function (stamp) {
    var item = { stamp: stamp, buckets: {} };
    buckets.forEach(function (bucket) {
      item.buckets[bucket] = readDayendBucket(base, bucket, stamp, logDate ? "none" : "newest");
    });
    return item;
  });
  send(res, 200, { stamps: stamps, prodStamps: prodStamps(base, logDate, onlyStamp) });
}

function prodStamps(base, logDate, onlyStamp) {
  var hosts = ["cdcpbr01", "cdcpbr02"];
  var seen = {};
  hosts.forEach(function (host) {
    readDir(path.join(base, "out_prod", host)).forEach(function (name) {
      if (/^\d{8}_\d{6}$/.test(name)) seen[name] = true;
    });
  });
  return Object.keys(seen).sort().reverse().map(function (stamp) {
    var item = { stamp: stamp, hosts: {} };
    hosts.forEach(function (host) {
      var mode = !logDate ? "newest" : (!onlyStamp || onlyStamp === stamp) ? logDate : "none";
      item.hosts[host] = readDayendBucket(base, path.join("out_prod", host), stamp, mode);
    });
    return item;
  });
}

function readDayendBucket(base, bucket, stamp, mode) {
  var dir = path.resolve(base, bucket, stamp);
  var root = path.resolve(base);
  if (dir.indexOf(root + path.sep) !== 0) return null;
  var names = readDir(dir);
  if (!names.length && !fs.existsSync(dir)) return null;
  var files = [];
  var logs = [];
  names.forEach(function (name) {
    if (name === "crontab.txt" || name === "manifest.json" || name === "log") return;
    var full = path.join(dir, name);
    try {
      if (fs.statSync(full).isFile()) files.push(name);
    } catch (e) { /* skip */ }
  });
  readDir(path.join(dir, "log")).forEach(function (name) {
    try {
      if (fs.statSync(path.join(dir, "log", name)).isFile()) logs.push(name);
    } catch (e) { /* skip */ }
  });
  files.sort();
  logs.sort();
  return {
    files: files,
    logs: logs,
    logDates: dayendLogDates(logs),
    logChecks: dayendLogChecks(path.join(dir, "log"), logs, mode || "newest"),
    runHost: readProdRunHost(path.join(dir, "fcs.server_new.list")),
    crontab: readCrontab(path.join(dir, "crontab.txt")),
    wallets: readWallets(dir, files),
    missing: readMissing(path.join(dir, "manifest.json"))
  };
}

var dayendLogCache = {};
var DAYEND_LOG_NAME = /^(drugintf(?:_ora(?:_sit|_aat)?)?)\.([A-Za-z0-9]+)\.(\d{8})\.log(?:\.Z)?$/;
var PROD_QUEUE_HOST = { SP1: "cdcpbr01", SP2: "cdcpbr01", SP3: "cdcpbr02", SP4: "cdcpbr02" };
var DAYEND_ORA_STEPS = [
  ["start", "START DRUGINTF"],
  ["waiver", "WAIVER ADJ"],
  ["cutoff", "SYS CUTOFF"],
  ["attendance", "OPAS ATTN INTF"],
  ["receipt", "GEN RECEIPT complete"],
  ["serving institution", "GEN SERVING INST"],
  ["incomplete SFI", "HANDLE SFI INCOMPLETE"],
  ["drug interface", "END INTERFACE"],
  ["finalize", "FINALIZE"]
];
var DAYEND_OTHER_STEPS = [
  ["start", "START DRUGINTF"],
  ["waiver", "WAIVER ADJ"],
  ["cutoff", "SYS CUTOFF"],
  ["attendance", "OPAS ATTN INTF"],
  ["receipt", "GEN RECEIPT"],
  ["serving institution", "GEN SERVING INST"],
  ["incomplete SFI", "HANDLE SFI INCOMPLETE"],
  ["drug interface", "END INTERFACE"],
  ["finalize", "FINALIZE"]
];

function dayendLogDates(logs) {
  var seen = {};
  logs.forEach(function (name) {
    var match = DAYEND_LOG_NAME.exec(name);
    if (match) seen[match[3]] = true;
  });
  return Object.keys(seen).sort();
}

function dayendLogChecks(logDir, logs, mode) {
  if (mode === "none") return [];
  var plain = [];
  var newest = "";
  logs.forEach(function (name) {
    var match = DAYEND_LOG_NAME.exec(name);
    if (!match) return;
    plain.push({ name: name, ora: match[1].indexOf("_ora") >= 0, date: match[3] });
    if (match[3] > newest) newest = match[3];
  });
  var want = mode && mode !== "newest" ? mode : newest;
  plain = plain.filter(function (item) { return item.date === want; });
  if (!plain.length) return [];
  var key = logDir + "\n" + want + "\n" + plain.map(function (item) { return item.name; }).join("\n");
  if (dayendLogCache[key]) return dayendLogCache[key];
  var checks = plain.map(function (item) { return readDayendLog(path.join(logDir, item.name), item); });
  dayendLogCache[key] = checks;
  return checks;
}

function readProdRunHost(file) {
  var text = readSmall(file, 20000);
  var map = {};
  if (!text) return map;
  text.split(/\r?\n/).forEach(function (line) {
    var parts = line.trim().split(/\s+/);
    if (parts.length < 3 || !PROD_QUEUE_HOST[parts[2]]) return;
    map[parts[0]] = PROD_QUEUE_HOST[parts[2]];
  });
  return map;
}

function readDayendLog(file, item) {
  var steps = item.ora ? DAYEND_ORA_STEPS : DAYEND_OTHER_STEPS;
  var seen = {};
  var rejected = false;
  var problems = [];
  var text = "";
  try {
    text = readLogText(file);
  } catch (e) {
    return { file: item.name, steps: "not read", problem: "could not read this log" };
  }
  text.split(/\r?\n/).forEach(function (line) {
    var s = line.trim();
    if (!s) return;
    steps.forEach(function (step) {
      if (s.indexOf(step[1]) >= 0) seen[step[0]] = true;
    });
    if (s.indexOf("REQUEST REJECTED") >= 0 || s.indexOf("already been processed") >= 0) rejected = true;
    var problem = /ERROR|Error:|Exception|Fail to call|GEN RECEIPT no status/.exec(s);
    if (problem && problems.length < 3) {
      problems.push(s.slice(problem.index, problem.index + 160));
    }
  });
  var missing = steps.filter(function (step) { return !seen[step[0]]; }).map(function (step) { return step[0]; });
  var stepText = rejected ? "Already processed" : (missing.length ? "Missing " + missing.join(", ") : "All steps");
  return {
    file: item.name,
    steps: stepText,
    problem: problems.length ? problems.join(" | ") : "none"
  };
}

function readLogText(file) {
  var buf = fs.readFileSync(file);
  if (/\.Z$/.test(file)) return unlzw(buf).toString("utf8");
  return buf.toString("utf8");
}

function unlzw(buf) {
  if (buf.length < 3 || buf[0] !== 0x1f || buf[1] !== 0x9d) throw new Error('not a .Z file');
  var maxbits = buf[2] & 0x1f;
  var blockMode = (buf[2] & 0x80) !== 0;
  if (maxbits < 9 || maxbits > 16) throw new Error('bad maxbits');
  var maxmaxcode = 1 << maxbits;
  var prefix = new Int32Array(maxmaxcode);
  var suffix = new Uint8Array(maxmaxcode);
  var i;
  for (i = 0; i < 256; i++) suffix[i] = i;
  var nBits = 9;
  var maxcode = (1 << nBits) - 1;
  var freeEnt = blockMode ? 257 : 256;
  var clearFlg = 0;
  var pos = 3;
  var block = Buffer.alloc(16);
  var blockBits = 0;
  var bitOffset = 0;
  function getcode() {
    if (clearFlg || bitOffset >= blockBits || freeEnt > maxcode) {
      if (freeEnt > maxcode) {
        nBits++;
        if (nBits === maxbits) maxcode = maxmaxcode;
        else maxcode = (1 << nBits) - 1;
      }
      if (clearFlg) {
        nBits = 9;
        maxcode = (1 << nBits) - 1;
        clearFlg = 0;
      }
      if (pos >= buf.length) return -1;
      var got = Math.min(nBits, buf.length - pos);
      if (got <= 0) return -1;
      buf.copy(block, 0, pos, pos + got);
      pos += got;
      bitOffset = 0;
      blockBits = (got << 3) - (nBits - 1);
      if (blockBits <= 0) return -1;
    }
    var code = 0;
    var bits = 0;
    var o = bitOffset;
    while (bits < nBits) {
      var take = Math.min(8 - (o & 7), nBits - bits);
      code |= ((block[o >> 3] >> (o & 7)) & ((1 << take) - 1)) << bits;
      bits += take;
      o += take;
    }
    bitOffset += nBits;
    return code;
  }
  var oldcode = -1;
  var finchar = 0;
  var stack = new Uint8Array(maxmaxcode);
  var out = [];
  while (true) {
    var code = getcode();
    if (code < 0) break;
    if (code === 256 && blockMode) {
      clearFlg = 1;
      freeEnt = 256;
      code = getcode();
      if (code < 0) break;
    }
    var incode = code;
    var stacktop = 0;
    if (code >= freeEnt) {
      if (oldcode < 0) throw new Error('bad code');
      stack[stacktop++] = finchar;
      code = oldcode;
    }
    while (code >= 256) {
      stack[stacktop++] = suffix[code];
      code = prefix[code];
      if (code < 0 || stacktop >= stack.length) throw new Error('bad chain');
    }
    finchar = suffix[code];
    stack[stacktop++] = finchar;
    while (stacktop > 0) out.push(stack[--stacktop]);
    if (oldcode >= 0 && freeEnt < maxmaxcode) {
      prefix[freeEnt] = oldcode;
      suffix[freeEnt] = finchar;
      freeEnt++;
    }
    oldcode = incode;
  }
  return Buffer.from(out);
}

function readDir(dir) {
  try { return fs.readdirSync(dir); }
  catch (e) { return []; }
}

function readCrontab(file) {
  var text = readSmall(file, 4000);
  if (!text) return [];
  return text.split(/\r?\n/).map(function (line) {
    return line.trim();
  }).filter(function (line) {
    return line && line.indexOf("#") !== 0 &&
      (line.indexOf("drug_interface_") >= 0 || line.indexOf("pbdayend_new.sh") >= 0);
  }).slice(0, 10);
}

function readWallets(dir, files) {
  var found = [];
  files.forEach(function (name) {
    if (name.indexOf("environment.") !== 0) return;
    var text = readSmall(path.join(dir, name), 20000);
    if (!text) return;
    text.split(/\r?\n/).forEach(function (line) {
      var match = /^(WALLET_FCS_SERVICE|WALLET_HKHA_[A-Z0-9_]+)=\/@([A-Za-z0-9_]+)/.exec(line.trim());
      if (match && found.indexOf(match[2]) < 0 && found.length < 8) found.push(match[2]);
    });
  });
  return found;
}

function readMissing(file) {
  var text = readSmall(file, 200000);
  if (!text) return [];
  try {
    var data = JSON.parse(text);
    if (!data || !Array.isArray(data.missing)) return [];
    return data.missing.map(function (item) {
      return path.basename(String(item));
    }).filter(Boolean).slice(0, 20);
  } catch (e) {
    return [];
  }
}

var OUTPUT_ROOT = "D:\\FCS\\self-scripts-output";
var DAYEND = path.join(OUTPUT_ROOT, "pull-backend-job-server", "pull-dayend");
var DB_PULL = path.join(OUTPUT_ROOT, "pull-db-code");
var LOG_PULL = path.join(OUTPUT_ROOT, "pull-server", "pull-log");
var PNG_PULL = path.join(OUTPUT_ROOT, "pull-server", "pull-sit-receipt-png");

function regressionStatus(envName) {
  var env = String(envName || "").toLowerCase();
  if (["sit", "uat", "fps", "prod"].indexOf(env) < 0) return { error: "Pass sit, uat, fps, or prod." };
  var folder = path.join(ROOT, "self-scripts", "fcs-regression-scripts", env);
  var searchFile = path.join(folder, "data.json");
  var mamFile = path.join(folder, "mam.json");
  var out = path.join("D:\\FCS\\self-scripts-output\\fcs-regression-scripts", "out_" + env);
  return {
    env: env,
    searchFile: searchFile,
    mamFile: fs.existsSync(mamFile) ? mamFile : "",
    search: readJsonFile(searchFile),
    mam: readJsonFile(mamFile),
    latest: {
      search: latestRegressionRun(out, "search"),
      reports: latestRegressionRun(out, "reports"),
      mam: latestRegressionRun(path.join(out, "mam"), "mam")
    }
  };
}

function readJsonFile(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { return null; }
}

function latestRegressionRun(dir, kind) {
  var names = [];
  try { names = fs.readdirSync(dir); }
  catch (e) { return {}; }
  names = names.filter(function (name) { return /^\d{8}_\d{6}$/.test(name); }).sort().reverse();
  for (var i = 0; i < names.length; i++) {
    var folder = path.join(dir, names[i]);
    if (!fs.existsSync(path.join(folder, "result.txt")) && !fs.existsSync(path.join(folder, "data-used.json"))) continue;
    var reports = fs.existsSync(path.join(folder, "reports"));
    if (kind === "reports" && !reports) continue;
    if (kind === "search" && reports) continue;
    return {
      folder: folder,
      result: readTextFile(path.join(folder, "result.txt")),
      data: readJsonFile(path.join(folder, "data-used.json"))
    };
  }
  return {};
}

function readTextFile(file) {
  try { return fs.readFileSync(file, "utf8"); }
  catch (e) { return ""; }
}

function scriptLastTimes(done) {
  var out = {};
  var jobs = [
    ["log-sit", function (cb) { readPulledAt(path.join(LOG_PULL, "sit", "_pull_manifest.json"), cb); }],
    ["log-uat", function (cb) { readPulledAt(path.join(LOG_PULL, "uat", "_pull_manifest.json"), cb); }],
    ["log-76", function (cb) { readPulledAt(path.join(LOG_PULL, "prod", "_pull_manifest.json"), cb); }],
    ["log-78", function (cb) { readPulledAt(path.join(LOG_PULL, "prod", "_pull_manifest.json"), cb); }],
    ["log-all", function (cb) { readPulledAt(path.join(LOG_PULL, "prod", "_pull_manifest.json"), cb); }],
    ["dayend-sit", function (cb) { newestStampDir(path.join(DAYEND, "out_sit"), cb); }],
    ["dayend-aat", function (cb) { newestStampDir(path.join(DAYEND, "out_aat"), cb); }],
    ["dayend-fps", function (cb) { newestStampDir(path.join(DAYEND, "out_fps"), cb); }],
    ["dayend-prod", function (cb) {
      newestOf([path.join(DAYEND, "out_prod", "cdcpbr01"), path.join(DAYEND, "out_prod", "cdcpbr02")], cb);
    }],
    ["dayend-01", function (cb) { newestStampDir(path.join(DAYEND, "out_prod", "cdcpbr01"), cb); }],
    ["dayend-02", function (cb) { newestStampDir(path.join(DAYEND, "out_prod", "cdcpbr02"), cb); }],
    ["db-sit", function (cb) { newestStampDir(path.join(DB_PULL, "out_sit"), cb); }],
    ["db-uat", function (cb) { newestStampDir(path.join(DB_PULL, "out_uat"), cb); }],
    ["db-prod", function (cb) { newestStampDir(path.join(DB_PULL, "out_prod"), cb); }],
    ["png", function (cb) { fileMtime(path.join(PNG_PULL, "pull.log"), cb); }],
    ["ear-6e", function (cb) { newestEar("6e", cb); }],
    ["ear-8e", function (cb) { newestEar("8e", cb); }]
  ];
  var left = jobs.length;
  jobs.forEach(function (pair) {
    pair[1](function (stamp) {
      if (stamp) out[pair[0]] = stamp;
      if (--left === 0) done(out);
    });
  });
}

function cleanStamp(text) {
  var match = String(text || "").match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
  return match ? match[1] + " " + match[2] : "";
}

var INCIDENT_FILES = [
  ["Frontend", "fcs", "fcs_app.log"],
  ["API", "fcs", "fcs_api.log"],
  ["Kiosk", "kiosk", "kiosk.log"],
  ["PayHA", "payha", "fcshapay.log"]
];

function incidentScan(pair, day, done) {
  var ids = pair === "76" ? ["76a", "76b"] : pair === "78" ? ["78a", "78b"] : ["76a", "76b", "78a", "78b"];
  var dated = /^\d{4}-\d{2}-\d{2}$/.test(day || "");
  readPulledAt(path.join(LOG_PULL, "prod", "_pull_manifest.json"), function (pulledAt) {
    var jobs = [];
    ids.forEach(function (id) {
      INCIDENT_FILES.forEach(function (file) {
        jobs.push({ id: id, app: file[0], dir: path.join(LOG_PULL, "prod", id, file[1]), base: file[2] });
      });
    });
    var files = [];
    runPool(jobs, 2, function (job, next) {
      resolveIncidentFile(job, dated ? day : "", function (file) {
        var finish = function (hit) {
          hit.server = job.id;
          hit.app = job.app;
          hit.copy = file ? path.basename(file) : "";
          files.push(hit);
          next();
        };
        if (!file) return finish({ missing: true, matches: 0, noise: 0, top: [], samples: [] });
        if (dated) scanLogStream(file, finish);
        else scanLogTail(file, finish);
      });
    }, function () {
      files.sort(function (a, b) {
        if (a.server < b.server) return -1;
        if (a.server > b.server) return 1;
        if (a.app < b.app) return -1;
        if (a.app > b.app) return 1;
        return 0;
      });
      done({ pulledAt: pulledAt, day: dated ? day : "", files: files });
    });
  });
}

function runPool(jobs, limit, worker, done) {
  var next = 0;
  var left = jobs.length;
  var active = 0;
  if (!left) return done();
  function kick() {
    while (active < limit && next < jobs.length) {
      var job = jobs[next];
      next += 1;
      active += 1;
      worker(job, function () {
        active -= 1;
        left -= 1;
        if (left === 0) done();
        else kick();
      });
    }
  }
  kick();
}

function resolveIncidentFile(job, day, cb) {
  if (!day) return cb(path.join(job.dir, job.base));
  fs.readdir(job.dir, function (err, names) {
    if (err) return cb("");
    var prefix = job.base + "." + day;
    var hits = (names || []).filter(function (name) {
      return name === prefix || name.indexOf(prefix + ".") === 0;
    });
    var gz = hits.filter(function (name) { return name.slice(-3) === ".gz"; });
    var plain = hits.filter(function (name) { return name.slice(-3) !== ".gz"; });
    var pick = gz[0] || plain[0] || "";
    cb(pick ? path.join(job.dir, pick) : "");
  });
}

function incidentDays(done) {
  var servers = ["76a", "76b", "78a", "78b"];
  var folders = ["fcs", "kiosk", "payha"];
  var days = {};
  var left = servers.length * folders.length;
  servers.forEach(function (id) {
    folders.forEach(function (folder) {
      fs.readdir(path.join(LOG_PULL, "prod", id, folder), function (err, names) {
        (names || []).forEach(function (name) {
          var match = name.match(/\.(\d{4}-\d{2}-\d{2})(?:\.|$)/);
          if (match) days[match[1]] = true;
        });
        if (--left === 0) done({ days: Object.keys(days).sort().reverse() });
      });
    });
  });
}

function scanLogTail(file, cb) {
  fs.stat(file, function (err, stat) {
    if (err || !stat.isFile()) return cb({ missing: true, matches: 0, top: [], samples: [] });
    var take = Math.min(stat.size, 1500000);
    var start = stat.size - take;
    fs.open(file, "r", function (openErr, fd) {
      if (openErr) return cb({ missing: true, matches: 0, top: [], samples: [], written: formatMtime(stat.mtime) });
      var buf = Buffer.alloc(take);
      fs.read(fd, buf, 0, take, start, function (readErr, bytes) {
        fs.close(fd, function () {});
        if (readErr) return cb({ missing: true, matches: 0, top: [], samples: [], written: formatMtime(stat.mtime) });
        cb(summarizeLog(buf.toString("utf8", 0, bytes), start > 0, formatMtime(stat.mtime)));
      });
    });
  });
}

var INCIDENT_NOISE = [
  { text: "Any DEBUG line", where: "All modules", why: "A debug trace names a class or bean that contains Exception. It is startup and handler mapping, not a failed call.", match: "" },
  { text: "INFO handler mapping", where: "API and Kiosk", why: "Startup maps a URL onto a handler. The class name contains Exception.", match: "" },
  { text: "Returning handler method", where: "Kiosk and API", why: "Spring debug while choosing a handler. The line mentions NamingException.", match: "Returning handler method" },
  { text: "Returning cached instance", where: "API and Kiosk", why: "Spring debug for a bean whose name contains Exception.", match: "Returning cached instance" },
  { text: "Rejected bean name", where: "API and Kiosk", why: "Spring debug: a bean has no URL. The bean name contains Exception.", match: "Rejected bean name" },
  { text: "Creating instance of bean", where: "API and Kiosk", why: "Spring debug while creating a bean whose name contains Exception.", match: "Creating instance of bean" },
  { text: "no URL paths identified", where: "API and Kiosk", why: "Same startup mapping line as a rejected bean.", match: "no URL paths identified" },
  { text: "spring.liveBeansView.mbeanDomain", where: "API and Kiosk", why: "Spring looks up a JNDI name it does not use. The failure is NameNotFoundException at debug.", match: "spring.liveBeansView.mbeanDomain" },
  { text: "Resolving exception from handler", where: "API", why: "Spring debug that an exception resolver looked at a handler. The call itself is not the failure.", match: "Resolving exception from handler" },
  { text: "Suspending current transaction", where: "API", why: "Debug for the method addFcF6DataException. The word Exception is the method name.", match: "Suspending current transaction" },
  { text: "REPORT EXIST", where: "Frontend", why: "A report title contains Exception, such as the exceptional drug report. The line is debug that the report exists.", match: "REPORT EXIST" },
  { text: "simpleJdbcCallResult", where: "PayHA", why: "Debug of an empty cursor. It repeats on ordinary days.", match: "simpleJdbcCallResult" },
  { text: "User Exception, send back to the page", where: "Frontend", why: "Login debug that sends a user message back to the page.", match: "User Exception, send back to the page" },
  { text: "DrugPaymentServlet - null", where: "Frontend", why: "Drug payment logs a null error on ordinary days, with a NullPointerException stack under it.", match: "DrugPaymentServlet - null" },
  { text: "fcsHaIcon", where: "Frontend", why: "Drug payment logs a null icon lookup on ordinary days.", match: "fcsHaIcon" },
  { text: "No such command", where: "Frontend", why: "The browser sent a command the servlet does not know, usually ulid.", match: "No such command" },
  { text: "SfiPaymentServlet - null", where: "Frontend", why: "SFI payment logs a null error on ordinary days.", match: "SfiPaymentServlet - null" },
  { text: "Record Not Found", where: "Frontend", why: "The user looked up a record that is not there.", match: "Record Not Found" },
  { text: "Invalid case number", where: "Frontend", why: "The case number failed the usual check.", match: "Invalid case number" },
  { text: "Wrong MOE Order prefix", where: "Frontend", why: "The MOE order prefix failed the usual check.", match: "Wrong MOE Order prefix" },
  { text: "Receipt remarks must be input", where: "Frontend", why: "Deferred payment was saved without the required remark.", match: "Receipt remarks must be input" },
  { text: "associated with another MOE order", where: "Frontend", why: "An OPAS appointment sequence is already tied to another MOE order.", match: "associated with another MOE order" },
  { text: "location_id format incorrect", where: "Frontend", why: "The workstation location id is not AAnnnnnn. The SOAP fault repeats the same text.", match: "location_id format incorrect" },
  { text: "Invalid Patient Identification", where: "Frontend", why: "The patient id sent to PAS failed the usual check.", match: "Invalid Patient Identification" },
  { text: "Patient record not found", where: "Frontend", why: "findAppointment returned no patient for the typed value.", match: "Patient record not found" },
  { text: "Input invalid", where: "Frontend", why: "findAppointment rejected the typed value.", match: "Input invalid" },
  { text: "JSONObject not found", where: "Frontend", why: "A pharmacy ticket has no JSON object. It repeats on ordinary days.", match: "JSONObject" },
  { text: "Unparseable date", where: "Frontend", why: "A date string on the page could not be parsed.", match: "Unparseable date" },
  { text: "strDiscountItemList", where: "PayHA", why: "Building the discount list failed. It repeats on ordinary days.", match: "strDiscountItemList" },
  { text: "returnList is empty", where: "PayHA", why: "There is no row to put on the PDF.", match: "returnList is empty" },
  { text: "writePdf_SFI", where: "PayHA", why: "SFI PDF generation failed. It repeats on ordinary days, often with a short-string error.", match: "writePdf_SFI" },
  { text: "userId invalid", where: "Frontend", why: "The signed-in user id failed the SFI check.", match: "userId invalid" },
  { text: "Cannot find connection cache", where: "Frontend", why: "SQLHelper logs a missing connection cache on ordinary days.", match: "Cannot find connection cache" },
  { text: "doPost --- null", where: "Frontend", why: "Drug payment doPost logs null for CC79396 or CC79394 on ordinary days.", match: "doPost --- null" },
  { text: "Broken pipe", where: "API", why: "The caller closed the connection while the API was writing.", match: "Broken pipe" },
  { text: "FcsRptServlet - null", where: "Frontend", why: "The report servlet logs null on ordinary days.", match: "FcsRptServlet - null" },
  { text: "missing expression", where: "Frontend", why: "Medd payment logs ORA missing expression on ordinary days.", match: "missing expression" },
  { text: "addFcF6DataException", where: "API", why: "The F6 batch method name contains Exception. The debug line is the transaction suspend.", match: "addFcF6DataException" },
  { text: "java.lang.String - null", where: "Frontend", why: "The logger prints a null string. It repeats on ordinary days under the same payment errors.", match: "java.lang.String - null" },
  { text: "java.lang.String - error", where: "Frontend", why: "The SOAP fault is echoed again as the word error.", match: "java.lang.String - error" },
  { text: "java.lang.String - ns0:", where: "Frontend and PayHA", why: "The SOAP fault is echoed as ns0:Server or ns0:WebServiceException.", match: "java.lang.String - ns0:" },
  { text: "Invalid web service input", where: "PayHA", why: "A required web-service field was missing.", match: "Invalid web service input" },
  { text: "UserException message", where: "Frontend", why: "A message returned to the user, such as an expired prescription or a pay-code check. The wording changes by case, and these lines are present on days with no incident.", match: "hk.org.ha.fcsys.exception.UserException -" },
  { text: "Invalid MEDD Payment QR Code", where: "Frontend", why: "A MEDD payment QR code failed the usual check. It appears on days with no incident.", match: "Invalid MEDD Payment QR Code" },
  { text: "is not registered at server", where: "Frontend", why: "The workstation PC is not registered. It appears on days with no incident.", match: "is not registered at server" },
  { text: "Previous payment", where: "Frontend", why: "The user has to cancel an earlier payment before changing the pay code.", match: "Previous payment" },
  { text: "Fail to do Shroff Cut", where: "Frontend", why: "The day-end cutoff was already interfaced, so the shroff cut was refused.", match: "Fail to do Shroff Cut" },
  { text: "The SFI Invoice has been updated", where: "Frontend", why: "Someone else updated the SFI invoice. It is a user message, not the switchover receipt failure.", match: "The SFI Invoice has been updated" },
  { text: "JspException", where: "Frontend", why: "A payment page threw a JSP exception. The same line appears on days with no incident.", match: "javax.servlet.jsp.JspException" },
  { text: "Required Paramter is missing", where: "Frontend", why: "A report was opened without its parameter. The same words on AmendChargeableUnitServlet stay red.", match: "" },
  { text: "Invalid syncSdcDataFromCms input", where: "API", why: "CMS sent a charge header the sync check refused. It appears on days with no incident.", match: "Invalid syncSdcDataFromCms input" },
  { text: "Incorrect result size: expected 1, actual 0", where: "PayHA", why: "A lookup expected one row and found none. It appears on days with no incident.", match: "Incorrect result size: expected 1, actual 0" },
  { text: "HTTP error code: 500", where: "PayHA", why: "One downstream HTTP 500. It also appears on days with no incident.", match: "HTTP error code: 500" },
  { text: "cannot insert NULL", where: "PayHA", why: "An SFI exception row was missing a column. It appears on days with no incident.", match: "cannot insert NULL" },
  { text: "String index out of range", where: "PayHA", why: "A short string was cut while building a field. It appears on days with no incident.", match: "String index out of range" },
  { text: "For input string", where: "PayHA", why: "A field was not a number. It appears on days with no incident.", match: "For input string:" },
  { text: "ns0:Server", where: "PayHA", why: "The SOAP fault is echoed as ns0:Server.", match: "ns0:Server" },
  { text: "ns0:WebServiceException", where: "PayHA", why: "The SOAP fault is echoed as ns0:WebServiceException.", match: "ns0:WebServiceException" },
  { text: "PayhaCreateSfiServiceImpl empty ERROR", where: "API", why: "The error line has no message after the dash and appears on ordinary days.", match: "" },
  { text: "FcsPUF6BatchProcessController empty ERROR", where: "API", why: "The error line has no message after the dash and appears on ordinary days.", match: "" },
  { text: "CustomException with no message", where: "API", why: "The class name alone, under the empty F6 batch error.", match: "" },
  { text: "SfiDrugPaymentServiceImpl empty ERROR", where: "API", why: "The error line has no message after the dash.", match: "" },
  { text: "Logger line that is only a number", where: "PayHA", why: "The message is a number and nothing else. It appears on days with no incident.", match: "" },
  { text: "Logger line that is only the word error", where: "PayHA", why: "The SOAP fault is echoed again as the word error.", match: "" }
];

function incidentNoiseMessage(line) {
  if (/\]\s+DEBUG\s/.test(line)) return true;
  if (/\]\s+INFO\s/.test(line) && /AbstractHandlerMethodMapping|Mapped "\{/.test(line)) return true;
  var i;
  for (i = 0; i < INCIDENT_NOISE.length; i++) {
    if (INCIDENT_NOISE[i].match && line.indexOf(INCIDENT_NOISE[i].match) !== -1) return true;
  }
  if (/PayhaCreateSfiServiceImpl\.java:\d+\)\s*-\s*$/.test(line)) return true;
  if (/FcsPUF6BatchProcessController\.java:\d+\)\s*-\s*$/.test(line)) return true;
  if (/SfiDrugPaymentServiceImpl\.java:\d+\)\s*-\s*$/.test(line)) return true;
  if (/^hk\.org\.ha\.pbrc\.exception\.CustomException$/.test(line.trim())) return true;
  if (/Required Paramter is missing/.test(line) && line.indexOf("AmendChargeableUnitServlet") < 0) return true;
  if (/\s-\s+error\s*$/.test(line)) return true;
  if (/\)\s+-\s+\d+\s*$/.test(line)) return true;
  return false;
}

function incidentStackLine(line) {
  var trimmed = line.trim();
  if (/^at\s/.test(trimmed) || /^\.\.\.\s+\d+\s+more/.test(trimmed) || /^Caused by:/.test(trimmed)) return true;
  if (/\]\s/.test(line)) return false;
  return /^[\w.$]+(?:Exception|Error)(?::|$)/.test(trimmed);
}

function maskLogLine(line) {
  var text = line.trim()
    .replace(/"[^"]*\d[^"]*"/g, "\"[id]\"")
    .replace(/\b[A-Za-z]{1,4}\s?\d{4,}[A-Za-z0-9]*\b/g, "[id]")
    .replace(/\b\d{5,}[A-Za-z0-9-]*\b/g, "[id]");
  var cut = text.indexOf("request body:");
  if (cut >= 0) text = text.slice(0, cut) + "request body";
  return text.slice(0, 240);
}

function newIncidentTally() {
  return {
    counts: {},
    noiseCounts: {},
    messages: {},
    samples: [],
    noiseSamples: [],
    matches: 0,
    noise: 0,
    lastAt: "",
    noiseFollow: false,
    realFollow: false,
    anyReal: false,
    leadOpen: true,
    lead: [],
    leadOverflow: 0
  };
}

function feedIncident(tally, line) {
  if (line.charCodeAt(0) === 91) {
    var stamp = oneLogStamp(line);
    if (stamp) tally.lastAt = stamp;
  }
  if (line.indexOf("Exception") < 0 && line.indexOf("ERROR") < 0 && line.indexOf("Caused by") < 0) return;
  if (/password/i.test(line)) return;
  var noiseMessage = incidentNoiseMessage(line);
  var stack = !noiseMessage && incidentStackLine(line);
  if (stack && tally.leadOpen) {
    if (tally.lead.length < 40) tally.lead.push(line);
    else tally.leadOverflow += 1;
    return;
  }
  if (!stack) tally.leadOpen = false;
  addIncidentHit(tally, line, stack ? tally.noiseFollow : noiseMessage, stack);
}

function addIncidentHit(tally, line, isNoise, stack) {
  if (!stack) {
    tally.noiseFollow = isNoise;
    tally.realFollow = !isNoise;
    if (!isNoise) tally.anyReal = true;
  }
  var bucket = isNoise ? tally.noiseCounts : tally.counts;
  var found = line.match(/[A-Za-z_][\w.]*(?:Exception|Error)/g) || ["ERROR"];
  found.forEach(function (name) {
    if (name === "ERROR" && found.length > 1) return;
    bucket[name] = (bucket[name] || 0) + 1;
  });
  var kept = maskLogLine(line);
  if (isNoise) {
    tally.noise += 1;
    tally.noiseSamples.push(kept);
    if (tally.noiseSamples.length > 4) tally.noiseSamples.shift();
  } else {
    tally.matches += 1;
    if (!stack) {
      var message = incidentMessage(kept);
      if (!tally.messages[message] && tally.samples.length < 6) tally.samples.push(kept);
      tally.messages[message] = (tally.messages[message] || 0) + 1;
    }
  }
}

function incidentMessage(line) {
  var match = line.match(/\]\s+(?:ERROR|WARN|INFO|DEBUG)\s+\(([^)]*)\)\s+-\s*(.*)$/);
  if (!match) return line.trim().slice(0, 160);
  var text = match[2].trim();
  if (text) return text.slice(0, 160);
  var where = match[1].replace(/:\d+$/, "");
  return (where || "Logger") + " (empty message)";
}

function finishIncident(tally, written) {
  var leadNoise = !tally.anyReal;
  tally.lead.forEach(function (line) { addIncidentHit(tally, line, leadNoise, true); });
  if (tally.leadOverflow) {
    if (leadNoise) tally.noise += tally.leadOverflow;
    else tally.matches += tally.leadOverflow;
  }
  return {
    missing: false,
    written: written,
    lastAt: tally.lastAt,
    matches: tally.matches,
    noise: tally.noise,
    top: incidentTop(tally.counts),
    noiseTop: incidentTop(tally.noiseCounts),
    messages: incidentTop(tally.messages, 8),
    samples: tally.samples,
    noiseSamples: tally.noiseSamples
  };
}

function summarizeLog(text, dropFirst, written) {
  var lines = text.split(/\r?\n/);
  if (dropFirst) lines.shift();
  var tally = newIncidentTally();
  lines.forEach(function (line) { feedIncident(tally, line); });
  return finishIncident(tally, written);
}

function scanLogStream(file, cb) {
  fs.stat(file, function (err, stat) {
    if (err || !stat.isFile()) return cb({ missing: true, matches: 0, noise: 0, top: [], samples: [] });
    var tally = newIncidentTally();
    var input = fs.createReadStream(file, { highWaterMark: 1024 * 1024 });
    var source = file.slice(-3) === ".gz" ? input.pipe(zlib.createGunzip()) : input;
    var failed = false;
    var rl = readline.createInterface({ input: source, crlfDelay: Infinity });
    function fail() {
      if (failed) return;
      failed = true;
      rl.close();
    }
    input.on("error", fail);
    source.on("error", fail);
    rl.on("line", function (line) { if (!failed) feedIncident(tally, line); });
    rl.on("close", function () {
      if (failed) return cb({ missing: true, matches: 0, noise: 0, top: [], samples: [], written: formatMtime(stat.mtime) });
      cb(finishIncident(tally, formatMtime(stat.mtime)));
    });
  });
}

function incidentTop(counts, limit) {
  return Object.keys(counts).map(function (name) {
    return { name: name, count: counts[name] };
  }).sort(function (a, b) { return b.count - a.count; }).slice(0, limit || 5);
}

function oneLogStamp(line) {
  var months = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
  var match = line.match(/\[(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4}) (\d{2}:\d{2}:\d{2})\]/);
  if (!match) return "";
  var day = match[1].length === 1 ? "0" + match[1] : match[1];
  return match[3] + "-" + months[match[2]] + "-" + day + " " + match[4];
}

function readPulledAt(file, cb) {
  fs.open(file, "r", function (err, fd) {
    if (err) return cb("");
    var buf = Buffer.alloc(180);
    fs.read(fd, buf, 0, 180, 0, function (readErr, bytes) {
      fs.close(fd, function () {});
      if (readErr) return cb("");
      var match = buf.toString("utf8", 0, bytes).match(/"pulled_at"\s*:\s*"([^"]+)"/);
      cb(match ? cleanStamp(match[1]) : "");
    });
  });
}

function newestStampDir(dir, cb) {
  fs.readdir(dir, { withFileTypes: true }, function (err, list) {
    if (err) return cb("");
    var best = "";
    list.forEach(function (ent) {
      if (!ent.isDirectory() || !/^\d{8}_\d{6}$/.test(ent.name)) return;
      if (ent.name > best) best = ent.name;
    });
    if (!best) return cb("");
    cb(best.slice(0, 4) + "-" + best.slice(4, 6) + "-" + best.slice(6, 8) + " " +
      best.slice(9, 11) + ":" + best.slice(11, 13) + ":" + best.slice(13, 15));
  });
}

function newestOf(dirs, cb) {
  var best = "";
  var left = dirs.length;
  dirs.forEach(function (dir) {
    newestStampDir(dir, function (stamp) {
      if (stamp > best) best = stamp;
      if (--left === 0) cb(best);
    });
  });
}

function fileMtime(file, cb) {
  fs.stat(file, function (err, stat) {
    cb(err || !stat.isFile() ? "" : formatMtime(stat.mtime));
  });
}

function newestEar(target, cb) {
  var root = "D:\\FCS\\fcs-deployment";
  fs.readdir(root, { withFileTypes: true }, function (err, list) {
    if (err) return cb("");
    var days = [];
    list.forEach(function (ent) {
      if (ent.isDirectory() && /^\d{8}$/.test(ent.name)) days.push(ent.name);
    });
    days.sort();
    function next() {
      var day = days.pop();
      if (!day) return cb("");
      var folder = path.join(root, day, "backup(" + target + ")");
      fs.stat(folder, function (statErr, stat) {
        if (statErr || !stat.isDirectory()) return next();
        cb(formatMtime(stat.mtime));
      });
    }
    next();
  });
}

function formatMtime(date) {
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + " " +
    pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
}

function readSmall(file, limit) {
  try {
    var stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > limit) return "";
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    return "";
  }
}

function serveFile(req, res) {
  var name = decodeURIComponent(req.url.split("?")[0]);
  if (name === "/") name = "index.html";
  else name = name.replace(/^[/\\]+/, "");
  if (/servers\.local\.json$/i.test(name) || /pull-backend-job-server\/pull-dayend\/out_/i.test(name)) {
    res.writeHead(403);
    res.end("no");
    return;
  }
  var file = path.resolve(ROOT, name);
  if (file !== ROOT && file.indexOf(ROOT + path.sep) !== 0) {
    res.writeHead(403);
    res.end("no");
    return;
  }
  fs.readFile(file, function (err, data) {
    if (err) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "text/plain" });
    res.end(data);
  });
}

function readBody(req, done) {
  var chunks = [];
  req.on("data", function (c) { chunks.push(c); });
  req.on("end", function () { done(Buffer.concat(chunks).toString("utf8")); });
}

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
}

function send(res, status, obj) {
  var text = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(text);
}
