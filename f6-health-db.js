var oracledb;
try { oracledb = require("oracledb"); }
catch (e) { oracledb = null; }

var healthDb = require("./health-db");

if (oracledb) {
  oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
  oracledb.autoCommit = false;
}

var busy = false;
var current = null;
var CALL_MS = 8000;

function run(msg, done, res) {
  var cred = check(msg || {});
  if (cred.error) return done(400, { error: cred.error });
  if (!oracledb) {
    return done(503, { error: "The database driver is not installed. In this folder run npm install, then start the runner again." });
  }
  if (busy) return done(429, { error: "An F6 health check is already running. Wait for it to finish." });
  var job = { conn: null, cancelled: false, done: false };
  busy = true;
  current = job;
  if (res) {
    res.on("close", function () {
      if (!res.writableEnded && !job.done) cancelJob(job);
    });
  }
  work(cred, job).then(function (body) {
    done(200, body);
  }).catch(function (err) {
    if (job.cancelled) err.disconnected = true;
    done(502, { error: safeMessage(err) });
  }).then(function () {
    job.done = true;
    if (current === job) current = null;
    busy = false;
  });
}

function disconnect(done) {
  var job = current;
  if (!job) return done(200, { released: true, open: false });
  cancelJob(job);
  var started = Date.now();
  function finish() {
    done(200, { released: !busy, open: !!current });
  }
  function waitDone() {
    if (!busy || Date.now() - started > 4000) return finish();
    setTimeout(waitDone, 50);
  }
  waitDone();
}

function cancelJob(job) {
  if (!job || job.cancelled) return;
  job.cancelled = true;
  var conn = job.conn;
  if (conn && typeof conn.breakExecution === "function") {
    conn.breakExecution().catch(function () {});
  }
}

function check(msg) {
  var connectString = healthDb.easyConnect(msg.connectString);
  var user = String(msg.user || "").trim();
  var password = String(msg.password || "");
  if (!connectString || !user || !password) return { error: "Connection string, username, and password are required." };
  if (connectString.length > 500 || /[\r\n\0'"`;]|--|\/\*/.test(connectString) || /jdbc:/i.test(connectString)) {
    return { error: "Use host:port/service, or a jdbc:oracle:thin:@//host:port/service URL." };
  }
  if (!/^[A-Za-z0-9_$#.]{1,128}$/.test(user)) return { error: "Username is letters, digits, and _ $ # ." };
  if (password.length > 128 || /[\r\n\0]/.test(password)) return { error: "Password is too long." };
  var day = String(msg.day || "").trim();
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Day is YYYY-MM-DD." };
  return { connectString: connectString, user: user, password: password, day: day };
}

async function work(cred, job) {
  var conn;
  var batchSql = cred.day
    ? "SELECT :batch_day AS batch_day, TO_CHAR(SYSDATE - 1, 'YYYY-MM-DD') AS yday_txt FROM dual"
    : "SELECT TO_CHAR(MAX(batch_dte), 'YYYY-MM-DD') AS batch_day, TO_CHAR(SYSDATE - 1, 'YYYY-MM-DD') AS yday_txt FROM fc_f6_control";
  var batchBinds = cred.day ? { batch_day: bindText(cred.day) } : {};
  var rowSql = "SELECT dd_hospital_cde AS hospital, MAX(disp_date) AS disp_date, SUM(CASE WHEN process_status = 'N' THEN 1 ELSE 0 END) AS n_cnt, SUM(CASE WHEN process_status = 'Y' THEN 1 ELSE 0 END) AS y_cnt, SUM(CASE WHEN process_status = 'E' THEN 1 ELSE 0 END) AS e_cnt, SUM(CASE WHEN process_status = 'X' THEN 1 ELSE 0 END) AS x_cnt, COUNT(*) AS row_cnt FROM fc_f6_data WHERE batch_no IN (SELECT batch_no FROM fc_f6_control WHERE batch_dte = TO_DATE(:batch_day, 'YYYY-MM-DD')) GROUP BY dd_hospital_cde ORDER BY dd_hospital_cde";
  var out = { now: "", batchDay: "", yesterday: "", maxDisp: "", hospitals: 0, rows: [], sql: [batchSql, rowSql] };
  try {
    conn = await oracledb.getConnection({
      user: cred.user,
      password: cred.password,
      connectString: cred.connectString,
      connectTimeout: 8
    });
    conn.callTimeout = CALL_MS;
    job.conn = conn;
    if (job.cancelled) throw disconnected();
    await conn.execute("SET TRANSACTION READ ONLY");
    if (job.cancelled) throw disconnected();
    var clock = await q(conn, "SELECT TO_CHAR(SYSDATE, 'YYYY-MM-DD HH24:MI:SS') AS now_txt FROM dual", {}, 1);
    out.now = clock[0] ? clock[0].NOW_TXT : "";
    var head = await q(conn, batchSql, batchBinds, 1);
    var batchDay = head[0] && head[0].BATCH_DAY ? String(head[0].BATCH_DAY) : "";
    out.batchDay = batchDay;
    out.yesterday = head[0] && head[0].YDAY_TXT ? String(head[0].YDAY_TXT) : "";
    if (!batchDay) return out;
    if (job.cancelled) throw disconnected();
    var rows = await q(conn, rowSql, { batch_day: bindText(batchDay) }, 200);
    var maxDisp = "";
    rows.forEach(function (row) {
      var disp = row.DISP_DATE == null ? "" : String(row.DISP_DATE);
      if (disp > maxDisp) maxDisp = disp;
      out.rows.push({
        hospital: row.HOSPITAL == null ? "" : String(row.HOSPITAL),
        dispDate: disp,
        n: num(row.N_CNT),
        y: num(row.Y_CNT),
        e: num(row.E_CNT),
        x: num(row.X_CNT),
        rows: num(row.ROW_CNT)
      });
    });
    out.maxDisp = maxDisp;
    out.hospitals = out.rows.length;
    return out;
  } finally {
    job.conn = null;
    if (conn) {
      try { await conn.close(); } catch (e) { /* closed after a cancelled read */ }
    }
  }
}

function num(value) {
  var n = Number(value);
  return isFinite(n) ? n : 0;
}

function bindText(value) {
  return { val: value, type: oracledb.STRING, dir: oracledb.BIND_IN };
}

async function q(conn, sql, binds, maxRows) {
  var result = await conn.execute(sql, binds || {}, { maxRows: maxRows || 20 });
  return result.rows || [];
}

function disconnected() {
  var err = new Error("Disconnected. The database session was closed.");
  err.disconnected = true;
  return err;
}

function safeMessage(err) {
  if (err && err.disconnected) return "Disconnected. The database session was closed.";
  var num = err && err.errorNum;
  if (num === 1013) return "Disconnected. The database session was closed.";
  if (num === 1017) return "The database refused this username or password.";
  if (num === 12154 || num === 12514 || num === 12541 || num === 12545) return "The database address could not be reached.";
  var text = String(err && (err.message || err.code) || "");
  if (err.code === "NJS-510" || /call timeout|NJS-510|DPI-1067/i.test(text)) return "A read did not finish within 8 seconds. The check stopped. Nothing was written.";
  text = String(err && err.message || "The database check failed.").replace(/password[=:]\s*\S+/ig, "password");
  if (text.length > 280) text = text.slice(0, 280);
  return text;
}

module.exports = { run: run, disconnect: disconnect };
