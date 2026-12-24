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
var NAMES = ["FC_SDC_TXN_INDEX", "FC_PAYHA_DRUG_CHARGING", "FC_PAYHA_SFI_CHARGING"];

function run(msg, done, res) {
  var cred = check(msg || {});
  if (cred.error) return done(400, { error: cred.error });
  if (!oracledb) {
    return done(503, { error: "The database driver is not installed. In this folder run npm install, then start the runner again." });
  }
  if (busy) return done(429, { error: "A PayHa path check is already running. Wait for it to finish." });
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
  return { connectString: connectString, user: user, password: password };
}

async function work(cred, job) {
  var conn;
  var out = { now: "", rows: [], sql: [] };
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
    var indexes = await loadIndexes(conn);
    var steps = [
      function () { return readIndex(conn, job, out, indexes, "Y"); },
      function () { return readIndex(conn, job, out, indexes, "N"); },
      function () { return readPush(conn, job, out, indexes, drugSpec()); },
      function () { return readPush(conn, job, out, indexes, sfiSpec()); }
    ];
    for (var i = 0; i < steps.length; i++) {
      if (job.cancelled) throw disconnected();
      var stopped = await steps[i]();
      if (stopped) break;
    }
    return out;
  } finally {
    job.conn = null;
    if (conn) {
      try { await conn.close(); } catch (e) { /* closed after a cancelled read */ }
    }
  }
}

function drugSpec() {
  return {
    table: "FC_PAYHA_DRUG_CHARGING",
    source: "fc_payha_drug_charging",
    label: "Drug charging insert",
    detailSql: "hospital_cde, TO_CHAR(moe_order_no) AS detail_txt"
  };
}

function sfiSpec() {
  return {
    table: "FC_PAYHA_SFI_CHARGING",
    source: "fc_payha_sfi_charging",
    label: "SFI charging insert",
    detailSql: "hospital_cde, sfi_inv_hosp || '/' || TO_CHAR(sfi_inv_no) AS detail_txt"
  };
}

async function readIndex(conn, job, out, indexes, flag) {
  var waiting = flag === "N";
  var label = waiting ? "Oldest index still open" : "Newest index closed";
  var shape = indexPrefix(indexes.FC_SDC_TXN_INDEX, ["PROCESS_IND", "SYSTEM_DTM"]);
  var agg = waiting ? "MIN" : "MAX";
  var timeSql = "SELECT TO_CHAR(" + agg + "(system_dtm), 'YYYY-MM-DD HH24:MI:SS.FF3') AS latest FROM fc_sdc_txn_index WHERE process_ind = :flag";
  var rowSql = "SELECT hospital_cde, case_no, payha_flg, TO_CHAR(system_dtm, 'YYYY-MM-DD HH24:MI:SS') AS latest FROM fc_sdc_txn_index WHERE process_ind = :flag AND system_dtm = TO_TIMESTAMP(:latest, 'YYYY-MM-DD HH24:MI:SS.FF3') AND ROWNUM = 1";
  if (!shape) {
    out.rows.push(blank(label, "fc_sdc_txn_index", waiting ? "waiting" : "closed", "No valid index starts with PROCESS_IND, SYSTEM_DTM. " + indexBrief(indexes.FC_SDC_TXN_INDEX)));
    out.sql.push(label + " was not run\n" + timeSql + "\n-- :flag = " + flag + "\n\n" + rowSql);
    return false;
  }
  out.sql.push(label + "\n" + timeSql + "\n-- :flag = " + flag);
  var times;
  try {
    times = await q(conn, timeSql, { flag: bindText(flag) }, 1);
  } catch (err) {
    if (job.cancelled) throw err;
    out.rows.push(blank(label, "fc_sdc_txn_index", waiting ? "waiting" : "closed", safeMessage(err)));
    return true;
  }
  var latest = times[0] && times[0].LATEST ? String(times[0].LATEST) : "";
  if (!latest) {
    out.rows.push({
      label: label,
      table: "fc_sdc_txn_index",
      kind: waiting ? "waiting" : "closed",
      ran: true,
      at: "",
      hospital: "",
      detail: "",
      reason: ""
    });
    return false;
  }
  out.sql.push(label + " row\n" + rowSql + "\n-- :flag = " + flag + "\n-- :latest = " + latest);
  var rows;
  try {
    rows = await q(conn, rowSql, { flag: bindText(flag), latest: bindText(latest) }, 1);
  } catch (err) {
    if (job.cancelled) throw err;
    out.rows.push(blank(label, "fc_sdc_txn_index", waiting ? "waiting" : "closed", safeMessage(err)));
    return true;
  }
  var row = rows[0] || {};
  var detail = row.CASE_NO == null ? "" : String(row.CASE_NO);
  if (row.PAYHA_FLG != null) detail = (detail ? detail + " · " : "") + "payha_flg " + String(row.PAYHA_FLG);
  out.rows.push({
    label: label,
    table: "fc_sdc_txn_index",
    kind: waiting ? "waiting" : "closed",
    ran: true,
    at: row.LATEST ? String(row.LATEST) : latest.slice(0, 19),
    hospital: row.HOSPITAL_CDE == null ? "" : String(row.HOSPITAL_CDE),
    detail: detail,
    reason: ""
  });
  return false;
}

async function readPush(conn, job, out, indexes, spec) {
  var lead = indexPrefix(indexes[spec.table], ["PUSH_DTM"]);
  var timeSql = "SELECT TO_CHAR(MAX(push_dtm), 'YYYY-MM-DD HH24:MI:SS.FF3') AS latest FROM " + spec.source;
  var rowSql = "SELECT " + spec.detailSql + ", TO_CHAR(push_dtm, 'YYYY-MM-DD HH24:MI:SS') AS latest FROM " + spec.source + " WHERE push_dtm = TO_TIMESTAMP(:latest, 'YYYY-MM-DD HH24:MI:SS.FF3') AND ROWNUM = 1";
  if (!lead) {
    out.rows.push(blank(spec.label, spec.source, "push", "No valid index starts with PUSH_DTM. " + indexBrief(indexes[spec.table])));
    out.sql.push(spec.label + " was not run\n" + timeSql);
    return false;
  }
  out.sql.push(spec.label + "\n" + timeSql);
  var times;
  try {
    times = await q(conn, timeSql, {}, 1);
  } catch (err) {
    if (job.cancelled) throw err;
    out.rows.push(blank(spec.label, spec.source, "push", safeMessage(err)));
    return true;
  }
  var latest = times[0] && times[0].LATEST ? String(times[0].LATEST) : "";
  if (!latest) {
    out.rows.push({ label: spec.label, table: spec.source, kind: "push", ran: true, at: "", hospital: "", detail: "", reason: "" });
    return false;
  }
  out.sql.push(spec.label + " row\n" + rowSql + "\n-- :latest = " + latest);
  var rows;
  try {
    rows = await q(conn, rowSql, { latest: bindText(latest) }, 1);
  } catch (err) {
    if (job.cancelled) throw err;
    out.rows.push(blank(spec.label, spec.source, "push", safeMessage(err)));
    return true;
  }
  var row = rows[0] || {};
  out.rows.push({
    label: spec.label,
    table: spec.source,
    kind: "push",
    ran: true,
    at: row.LATEST ? String(row.LATEST) : latest.slice(0, 19),
    hospital: row.HOSPITAL_CDE == null ? "" : String(row.HOSPITAL_CDE),
    detail: row.DETAIL_TXT == null ? "" : String(row.DETAIL_TXT),
    reason: ""
  });
  return false;
}

function blank(label, table, kind, reason) {
  return { label: label, table: table, kind: kind, ran: false, at: "", hospital: "", detail: "", reason: reason };
}

async function loadIndexes(conn) {
  var meRows = await q(conn, "SELECT SYS_CONTEXT('USERENV','CURRENT_SCHEMA') AS me FROM dual", {}, 1);
  var me = meRows[0] ? meRows[0].ME : "";
  var synonyms = await q(conn,
    "SELECT synonym_name, table_owner, table_name, owner FROM all_synonyms WHERE synonym_name IN (" + inList(NAMES) + ") AND owner IN (:me, 'PUBLIC')",
    { me: me }, 12);
  var tables = await q(conn, "SELECT table_name FROM user_tables WHERE table_name IN (" + inList(NAMES) + ")", {}, 6);
  var found = {};
  tables.forEach(function (r) { found[r.TABLE_NAME] = { owner: me, name: r.TABLE_NAME }; });
  synonyms.forEach(function (r) {
    if (found[r.SYNONYM_NAME] && found[r.SYNONYM_NAME].owner === me) return;
    if (found[r.SYNONYM_NAME] && r.OWNER === "PUBLIC") return;
    found[r.SYNONYM_NAME] = { owner: r.TABLE_OWNER, name: r.TABLE_NAME };
  });
  var indexes = {};
  for (var i = 0; i < NAMES.length; i++) {
    var item = found[NAMES[i]];
    indexes[NAMES[i]] = [];
    if (!item) continue;
    indexes[NAMES[i]] = await q(conn,
      "SELECT ic.index_name, ic.column_name, ic.column_position, i.status FROM all_ind_columns ic JOIN all_indexes i ON i.owner = ic.index_owner AND i.index_name = ic.index_name WHERE ic.table_owner = :owner AND ic.table_name = :name AND ic.column_position <= 2",
      { owner: item.owner, name: item.name }, 40);
  }
  return indexes;
}

function indexPrefix(rows, prefix) {
  var by = {};
  (rows || []).forEach(function (r) {
    if (r.STATUS !== "VALID") return;
    if (!by[r.INDEX_NAME]) by[r.INDEX_NAME] = [];
    by[r.INDEX_NAME].push(r);
  });
  var names = Object.keys(by);
  for (var i = 0; i < names.length; i++) {
    var cols = by[names[i]].sort(function (a, b) { return Number(a.COLUMN_POSITION) - Number(b.COLUMN_POSITION); });
    var ok = true;
    for (var c = 0; c < prefix.length; c++) {
      if (!cols[c] || cols[c].COLUMN_NAME !== prefix[c]) ok = false;
    }
    if (ok) return true;
  }
  return false;
}

function indexBrief(rows) {
  var by = {};
  (rows || []).forEach(function (r) {
    if (!by[r.INDEX_NAME]) by[r.INDEX_NAME] = [];
    by[r.INDEX_NAME].push(r);
  });
  var names = Object.keys(by);
  if (!names.length) return "No index columns were visible.";
  return names.map(function (name) {
    var cols = by[name].sort(function (a, b) { return Number(a.COLUMN_POSITION) - Number(b.COLUMN_POSITION); });
    return name + " (" + cols.map(function (col) { return col.COLUMN_NAME; }).join(", ") + ")";
  }).join("; ");
}

function inList(names) {
  return names.map(function (name) { return "'" + name + "'"; }).join(",");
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
