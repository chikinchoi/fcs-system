var oracledb;
try { oracledb = require("oracledb"); }
catch (e) { oracledb = null; }

var healthDb = require("./health-db");

if (oracledb) {
  oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
  oracledb.autoCommit = false;
  oracledb.fetchAsString = [oracledb.CLOB];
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
  if (busy) return done(429, { error: "A MEDD DHP check is already running. Wait for it to finish." });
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
  var hospital = String(msg.hospital || "").trim().toUpperCase();
  var start = String(msg.start || "").trim();
  var end = String(msg.end || "").trim();
  if (!connectString || !user || !password) return { error: "Connection string, username, and password are required." };
  if (connectString.length > 500 || /[\r\n\0'"`;]|--|\/\*/.test(connectString) || /jdbc:/i.test(connectString)) {
    return { error: "Use host:port/service, or a jdbc:oracle:thin:@//host:port/service URL." };
  }
  if (!/^[A-Za-z0-9_$#.]{1,128}$/.test(user)) return { error: "Username is letters, digits, and _ $ # ." };
  if (password.length > 128 || /[\r\n\0]/.test(password)) return { error: "Password is too long." };
  if (!/^[A-Z0-9]{1,10}$/.test(hospital)) return { error: "Hospital is 1–10 letters or digits." };
  if (start && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start)) return { error: "Start is YYYY-MM-DDTHH:MM." };
  if (end && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(end)) return { error: "End is YYYY-MM-DDTHH:MM." };
  if ((start && !end) || (!start && end)) return { error: "Enter both a start and an end." };
  return {
    connectString: connectString,
    user: user,
    password: password,
    hospital: hospital,
    start: start ? start.replace("T", " ") : null,
    end: end ? end.replace("T", " ") : null
  };
}

async function work(cred, job) {
  var conn;
  var out = {
    hospital: cred.hospital,
    flag: "",
    flagMedd: "",
    meddColumn: false,
    rows: [],
    soapCount: 0,
    otherSoapCount: 0,
    warnings: [],
    sql: []
  };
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
    var clock = await q(conn,
      "SELECT TO_CHAR(SYSDATE, 'YYYY-MM-DD HH24:MI:SS') AS now_txt, TO_CHAR(NVL(TO_DATE(:dt_from, 'YYYY-MM-DD HH24:MI'), TRUNC(SYSDATE)), 'YYYY-MM-DD HH24:MI') AS start_txt, TO_CHAR(NVL(TO_DATE(:dt_to, 'YYYY-MM-DD HH24:MI'), SYSDATE), 'YYYY-MM-DD HH24:MI') AS end_txt FROM dual",
      { dt_from: bindText(cred.start), dt_to: bindText(cred.end) }, 1);
    out.now = clock[0] ? clock[0].NOW_TXT : "";
    out.start = clock[0] ? clock[0].START_TXT : "";
    out.end = clock[0] ? clock[0].END_TXT : "";
    var hours = await q(conn,
      "SELECT ROUND((TO_DATE(:dt_to, 'YYYY-MM-DD HH24:MI') - TO_DATE(:dt_from, 'YYYY-MM-DD HH24:MI')) * 24, 2) AS hours FROM dual",
      { dt_from: bindText(out.start), dt_to: bindText(out.end) }, 1);
    if (hours[0] && Number(hours[0].HOURS) > 24 * 7) {
      out.warnings.push("The range is longer than 7 days. Narrow it before reading the log.");
      return out;
    }
    if (hours[0] && Number(hours[0].HOURS) <= 0) {
      out.warnings.push("The end is not after the start.");
      return out;
    }
    var hospitalTable = await findTable(conn, "FC_HOSPITAL_CODES");
    var logTable = await findTable(conn, "WS_TRANSACTION_LOG");
    if (!hospitalTable) {
      out.warnings.push("FC_HOSPITAL_CODES is not visible to this user.");
      return out;
    }
    var columns = await flagColumns(conn, hospitalTable);
    out.meddColumn = columns.medd;
    var parts = [];
    if (columns.shared) parts.push("TRIM(use_dhp_new_endpoint) AS flag");
    if (columns.medd) parts.push("TRIM(use_dhp_new_endpoint_medd) AS flag_medd");
    if (!columns.shared) {
      out.warnings.push("FC_HOSPITAL_CODES has no USE_DHP_NEW_ENDPOINT column on this database.");
    }
    if (parts.length) {
      var select = parts.join(", ");
      noteSql(out, "SELECT " + select + "\nFROM " + sqlName(hospitalTable) + "\nWHERE TRIM(UPPER(hospital_cde)) = :hosp\n-- :hosp = " + cred.hospital);
      var flagRows = await q(conn,
        "SELECT " + select + " FROM " + sqlName(hospitalTable) + " WHERE TRIM(UPPER(hospital_cde)) = :hosp",
        { hosp: cred.hospital }, 5);
      out.flag = flagRows[0] && flagRows[0].FLAG != null ? String(flagRows[0].FLAG).trim() : "";
      out.flagMedd = columns.medd && flagRows[0] && flagRows[0].FLAG_MEDD != null ? String(flagRows[0].FLAG_MEDD).trim() : "";
    }
    if (!columns.medd) {
      out.warnings.push("FC_HOSPITAL_CODES has no USE_DHP_NEW_ENDPOINT_MEDD column on this database. fcs-medd-generic-wss on dev-ops-to-api reads that column.");
    }
    if (!logTable) {
      out.warnings.push("WS_TRANSACTION_LOG is not visible to this user.");
      out.verdict = verdict(out, null);
      return out;
    }
    var indexed = await hasTimeIndex(conn, logTable);
    if (!indexed) {
      out.warnings.push("WS_TRANSACTION_LOG has no index leading with REQUEST_DTM, so this page will not scan it.");
      out.verdict = verdict(out, null);
      return out;
    }
    noteSql(out, "SELECT id, ws_key, user_login_id, response_code,\n       TO_CHAR(request_dtm, 'YYYY-MM-DD HH24:MI:SS.FF6') AS request_dtm,\n       SUBSTR(request_params, 1, 4000) AS request_params\nFROM " + sqlName(logTable) + "\nWHERE request_dtm is inside the range\n-- kept when ws_key is SOPD or OPAS, the hospital token is in the params, and _logSource is absent\n-- FCS_USER is the user LegacySoapService writes");
    var listed = await listSoap(conn, logTable, cred.hospital, out.start, out.end);
    out.rows = listed.rows;
    out.soapCount = listed.soapCount;
    out.otherSoapCount = listed.otherSoapCount;
    out.scanned = listed.scanned;
    out.complete = listed.complete;
    out.coverage = coverageNote(listed, out.start);
    if (listed.note) out.warnings.push(listed.note);
    out.verdict = verdict(out, listed);
    return out;
  } finally {
    if (job) job.conn = null;
    if (conn) {
      try { await conn.close(); } catch (e) { /* closed after a cancelled read */ }
    }
  }
}

function verdict(out, listed) {
  var medd = String(out.flagMedd || "").toUpperCase();
  var shared = String(out.flag || "").toUpperCase();
  var text = "USE_DHP_NEW_ENDPOINT is " + (shared || "blank") + ". USE_DHP_NEW_ENDPOINT_MEDD is " + (out.meddColumn ? (medd || "blank") : "not on this database") + ". ";
  text += "LegacySoapService inserts WS_TRANSACTION_LOG when the hospital uses Oracle. The row has ws_key SOPD or OPAS, user FCS_USER, and no _logSource. Another SOAP caller that uses the same user and key is counted too. OpasService REST calls, including the DHP findAppointment path, do not insert a row. ";
  if (!listed) return text;
  text += "SOAP rows for this hospital with user FCS_USER: " + listed.soapCount + ". Other SOPD or OPAS rows without _logSource: " + listed.otherSoapCount + ". ";
  if (medd === "Y" && listed.soapCount) {
    text += "The MEDD flag is Y and SOAP rows are still present, so a caller on this hospital is still on LegacySoapService.";
  } else if (medd === "Y") {
    text += "The MEDD flag is Y and this read found no FCS_USER SOAP row. That does not prove the new REST call ran, because that call is not logged here.";
  } else if (listed.soapCount) {
    text += "The MEDD flag is not Y, and the SOAP insert from this service is present.";
  } else {
    text += "The MEDD flag is not Y, and this read found no FCS_USER SOAP row. A Sybase hospital writes the Sybase log instead, and this page reads Oracle only.";
  }
  if (listed && !listed.complete) text += " The count does not cover the whole range.";
  return text;
}

function coverageNote(listed, start) {
  var scanned = listed && listed.scanned || 0;
  var oldest = stampText(listed && listed.oldest);
  if (listed && listed.complete) return "Counted every log row in this range (" + scanned + ").";
  var text = "Counted the newest " + scanned + " log rows, back to " + (oldest || "the start of the read") + ".";
  if (start) text += " This range starts at " + start + ".";
  text += " Calls before that time are not in the table.";
  return text;
}

async function listSoap(conn, table, hospital, start, end) {
  var rowsOut = [];
  var soapCount = 0;
  var otherSoapCount = 0;
  var scanned = 0;
  var cursor = null;
  var oldest = "";
  var complete = false;
  var deadline = Date.now() + 30000;
  var note = "";
  while (scanned < 200000 && Date.now() < deadline) {
    var rows;
    try {
      rows = await recentPage(conn, table, start, end, cursor);
    } catch (err) {
      if (!timedOut(err)) throw err;
      note = "A log read stopped at 8 seconds after " + scanned + " rows. Nothing was written.";
      break;
    }
    if (!rows.length) { complete = true; break; }
    scanned += rows.length;
    rows.forEach(function (row) {
      var key = String(row.WS_KEY || "").trim().toUpperCase();
      if (key !== "SOPD" && key !== "OPAS") return;
      var params = String(row.REQUEST_PARAMS || "");
      if (params.indexOf("_logSource") >= 0) return;
      if (!hasToken(params, hospital)) return;
      var login = String(row.USER_LOGIN_ID || "").trim().toUpperCase();
      if (login === "FCS_USER") {
        soapCount += 1;
        if (rowsOut.length < 30) {
          rowsOut.push({
            id: String(row.ID),
            at: stampText(row.REQUEST_DTM),
            wsKey: key,
            user: login,
            responseCode: row.RESPONSE_CODE == null ? "" : String(row.RESPONSE_CODE)
          });
        }
      } else {
        otherSoapCount += 1;
      }
    });
    var last = rows[rows.length - 1];
    oldest = last.REQUEST_DTM || oldest;
    if (rows.length < 800) { complete = true; break; }
    cursor = { at: last.REQUEST_DTM, id: last.ID };
  }
  return {
    rows: rowsOut,
    soapCount: soapCount,
    otherSoapCount: otherSoapCount,
    scanned: scanned,
    oldest: oldest,
    complete: complete,
    note: note
  };
}

async function recentPage(conn, table, start, end, cursor) {
  var name = sqlName(table);
  var cols = "id, ws_key, user_login_id, response_code, TO_CHAR(request_dtm, 'YYYY-MM-DD HH24:MI:SS.FF6') AS request_dtm, SUBSTR(request_params, 1, 4000) AS request_params";
  if (!cursor) {
    return q(conn,
      "SELECT " + cols + " FROM (SELECT id, ws_key, user_login_id, response_code, request_dtm, request_params FROM " + name + " WHERE request_dtm >= TO_DATE(:dt_from, 'YYYY-MM-DD HH24:MI') AND request_dtm < TO_DATE(:dt_to, 'YYYY-MM-DD HH24:MI') + (1/1440) ORDER BY request_dtm DESC, id DESC) WHERE ROWNUM <= 800",
      { dt_from: bindText(start), dt_to: bindText(end) }, 800);
  }
  return q(conn,
    "SELECT " + cols + " FROM (SELECT id, ws_key, user_login_id, response_code, request_dtm, request_params FROM " + name + " WHERE request_dtm >= TO_DATE(:dt_from, 'YYYY-MM-DD HH24:MI') AND (request_dtm < TO_TIMESTAMP(:cursor_at, 'YYYY-MM-DD HH24:MI:SS.FF6') OR (request_dtm = TO_TIMESTAMP(:cursor_at, 'YYYY-MM-DD HH24:MI:SS.FF6') AND id < :before_id)) ORDER BY request_dtm DESC, id DESC) WHERE ROWNUM <= 800",
    { dt_from: bindText(start), cursor_at: bindText(cursor.at), before_id: Number(cursor.id) }, 800);
}

async function flagColumns(conn, table) {
  var rows = await q(conn,
    "SELECT column_name FROM all_tab_columns WHERE owner = :owner AND table_name = :name AND column_name IN ('USE_DHP_NEW_ENDPOINT', 'USE_DHP_NEW_ENDPOINT_MEDD')",
    { owner: table.owner, name: table.name }, 5);
  var names = rows.map(function (row) { return row.COLUMN_NAME; });
  return {
    shared: names.indexOf("USE_DHP_NEW_ENDPOINT") >= 0,
    medd: names.indexOf("USE_DHP_NEW_ENDPOINT_MEDD") >= 0
  };
}

function hasToken(text, token) {
  var safe = String(token).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^A-Za-z0-9])" + safe + "([^A-Za-z0-9]|$)").test(text);
}

function stampText(value) {
  return String(value || "").slice(0, 19);
}

function noteSql(out, text) {
  if (out && out.sql) out.sql.push(text);
}

async function findTable(conn, name) {
  var own = await q(conn, "SELECT table_name FROM user_tables WHERE table_name = :name", { name: name }, 1);
  if (own.length) {
    var me = await q(conn, "SELECT SYS_CONTEXT('USERENV','CURRENT_SCHEMA') AS me FROM dual", {}, 1);
    return { owner: me[0].ME, name: own[0].TABLE_NAME };
  }
  var syn = await q(conn,
    "SELECT table_owner, table_name FROM all_synonyms WHERE synonym_name = :name AND owner IN (SYS_CONTEXT('USERENV','CURRENT_SCHEMA'), 'PUBLIC') ORDER BY CASE owner WHEN 'PUBLIC' THEN 1 ELSE 0 END",
    { name: name }, 5);
  if (!syn.length) return null;
  return { owner: syn[0].TABLE_OWNER, name: syn[0].TABLE_NAME };
}

async function hasTimeIndex(conn, table) {
  var rows = await q(conn,
    "SELECT ic.column_name, i.status FROM all_ind_columns ic JOIN all_indexes i ON i.owner = ic.index_owner AND i.index_name = ic.index_name WHERE ic.table_owner = :owner AND ic.table_name = :name AND ic.column_position = 1",
    { owner: table.owner, name: table.name }, 100);
  return rows.some(function (row) {
    return row.STATUS === "VALID" && row.COLUMN_NAME === "REQUEST_DTM";
  });
}

function sqlName(table) {
  if (!/^[A-Z0-9_$#]+$/.test(table.owner) || !/^[A-Z0-9_$#]+$/.test(table.name)) {
    throw new Error("Unexpected table name.");
  }
  return table.owner + "." + table.name;
}

function disconnected() {
  var err = new Error("Disconnected. The database session was closed.");
  err.disconnected = true;
  return err;
}

async function q(conn, sql, binds, maxRows) {
  var result = await conn.execute(sql, binds || {}, { maxRows: maxRows || 50 });
  return result.rows || [];
}

function bindText(value) {
  return { val: value, type: oracledb.STRING, dir: oracledb.BIND_IN };
}

function safeMessage(err) {
  if (err && err.disconnected) return "Disconnected. The database session was closed.";
  var num = err && err.errorNum;
  if (num === 1013) return "Disconnected. The database session was closed.";
  if (num === 1017) return "The database refused this username or password.";
  if (num === 12154 || num === 12514 || num === 12541 || num === 12545) return "The database address could not be reached.";
  var text = String(err && err.message || "The database check failed.");
  if (timedOut(err)) return "A read did not finish within 8 seconds. The check stopped. Nothing was written.";
  text = text.replace(/password[=:]\s*\S+/ig, "password");
  if (text.length > 280) text = text.slice(0, 280);
  return text;
}

function timedOut(err) {
  var text = String(err && (err.message || err.code) || "");
  return err.code === "NJS-510" || /call timeout|NJS-510|DPI-1067/i.test(text);
}

module.exports = { run: run, disconnect: disconnect };
