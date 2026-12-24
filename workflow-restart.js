(function () {
  var root = document.getElementById("view-workflow-restart");
  if (!root) return;

  // Only engine 23 is confirmed from the pager note: 602 or 702, depending on primary.
  var MAP = {
    "23": {
      engine: "23",
      managedServer: "Workflow_ManagedServer_3",
      hostNo: "02"
    }
  };

  var MATCH_KEY = "PBRC H M_WKF-CDCPBR02-PBRC-pbrcadm FAILED, PLS CALL SUPPORT IMMEDIATELY. CYCLIC";
  var HEALTH_SQL =
    "SELECT PEQN.AGENT_NAME, PO_COUNT.EVENT_DATE_TIME,PEQ.ORIGIN_CODE,PEQ.QUEUE_ID,PEQ.PRIORITY, PO_COUNT.NUM\n" +
    "FROM BILLING_SCHEMA.PO_EVENT_QUEUE PEQ, BILLING_SCHEMA.PO_EVENT_QUEUE_NAMES PEQN,\n" +
    "(SELECT MIN(EVENT_DATE_TIME) EVENT_DATE_TIME, QUEUE_ID, PRIORITY, COUNT(1) NUM\n" +
    "FROM BILLING_SCHEMA.PO_EVENT_QUEUE\n" +
    "GROUP BY QUEUE_ID ,PRIORITY\n" +
    ") PO_COUNT\n" +
    "WHERE PEQ.EVENT_DATE_TIME = PO_COUNT.EVENT_DATE_TIME\n" +
    "AND PEQ.QUEUE_ID = PO_COUNT.QUEUE_ID\n" +
    "AND PEQ.QUEUE_ID = PEQN.NAME\n" +
    "AND PEQ.PRIORITY = PO_COUNT.PRIORITY\n" +
    "AND UPPER(PEQN.AGENT_NAME) NOT IN ('WORKFLOW ENGINE 11','WORKFLOW ENGINE 12')\n" +
    "AND PEQ.PRIORITY >= 7\n" +
    "ORDER BY PRIORITY, PEQ.EVENT_DATE_TIME;";

  root.innerHTML =
    '<div class="charge-read">' +
    "<h2>Workflow restart</h2>" +
    "<p>Enter the workflow engine from the pager email, and choose which set is primary.</p>" +
    '<form class="workflow-lookup" id="workflow-restart-form" autocomplete="off">' +
    '<label>Workflow engine<input id="workflow-engine" type="text" maxlength="20" placeholder="23" spellcheck="false"></label>' +
    '<label>Primary<select id="workflow-primary">' +
    '<option value="6" selected>601, 602, 603, 604</option>' +
    '<option value="7">701, 702, 703, 704</option>' +
    "</select></label>" +
    '<button type="submit" class="primary">Look up</button>' +
    "</form>" +
    '<p class="src" id="workflow-restart-msg" role="status"></p>' +
    '<table class="means-map" id="workflow-restart-table"><thead><tr>' +
    "<th>Workflow engine</th><th>Host</th><th>Workflow managed server</th>" +
    '<th><span class="workflow-url-head">WebLogic URL<span class="workflow-url-caption">login: pbrcopr/Pbrcadm2k12<br>--Use this account as it\'s for restart only. The pbrcadm account is for deployment</span></span></th>' +
    "</tr></thead><tbody id=\"workflow-restart-body\"></tbody></table>" +

    "<h2>Restart WebLogic</h2>" +
    '<ol class="workflow-steps">' +
    "<li>Environment &gt; Server &gt; Control</li>" +
    '<li>Force Stop: <span class="mono" id="workflow-stop-server">Workflow_ManagedServer_*</span></li>' +
    "<li>Start: Start the server after stopped</li>" +
    "</ol>" +
    '<div class="workflow-warn">' +
    "<p><strong>Important:</strong> DO NOT TOUCH the following servers:</p>" +
    "<ul>" +
    "<li>AdminServer(admin)</li>" +
    "<li>Gateway_ManagedServer_1</li>" +
    "<li>OMM_ManagedServer_1</li>" +
    "<li>PBRC_ManagedServer_1</li>" +
    "</ul>" +
    "</div>" +

    "<h2>Health check</h2>" +
    "<p>Health check on Production Workflow Queue engine. If the event_date_time column did not move for over 1 hour, that engine should be restarted.</p>" +
    "<p>Query the Workflow Engine status. Can run with CyberArk account PBRCPRDDBSUP. Host: pbrc-ppbr0p12-vip. Service Name: PPBR0P2.</p>" +
    '<pre class="sql" id="workflow-health-sql">' + esc(HEALTH_SQL) + "</pre>" +
    "<p>Check the minimum event_date_time group by queue_id + priority and locate those engines that did not move for a long time. Restart them so they can be cleared from priority 1 again.</p>" +
    "<p>Example. The highlighted rows are engines whose event_date_time stayed behind the later rows.</p>" +
    '<img class="workflow-example" src="workflow-queue-health-example.png" alt="Example production workflow queue health check, with older event_date_time rows highlighted.">' +

    "<h2>Blackout workflow at night</h2>" +
    "<p>After the workflow is restarted, submit a night blackout so the same pager message does not page again while monitoring continues.</p>" +
    '<ol class="workflow-steps">' +
    "<li>Open <a href=\"https://wfeng-svc/Runtime/Runtime/Form/Autopaging__Blackout__Portal/\" target=\"_blank\" rel=\"noopener\">https://wfeng-svc/Runtime/Runtime/Form/Autopaging__Blackout__Portal/</a> and login with the corp id.</li>" +
    "<li>Open Blackout Rule - Submit Request.</li>" +
    "<li>No need to tick Inform IOC / Call Centre.</li>" +
    "<li>Project: PBRC.</li>" +
    "<li>Selected hostname: cdcpbr02.</li>" +
    "<li>Reason: Restarted workflow, will keep monitoring.</li>" +
    "<li>No need to tick Recurring.</li>" +
    "<li>Change the time. Set the start and end to cover the night monitoring window.</li>" +
    "<li>Blackout Rules: Group A, Type Message, Match key <span class=\"mono\">" + esc(MATCH_KEY) + "</span>.</li>" +
    "</ol>" +
    "<p>Example of the applied rule. The reason and time on this screenshot are from that case. Use the reason above, and change the time.</p>" +
    '<img class="workflow-example" src="workflow-blackout-example.png" alt="Example Auto-Messaging Blackout applied rule for PBRC on cdcpbr02, with group A, type Message, and the M_WKF match key.">' +
    "</div>";

  var form = document.getElementById("workflow-restart-form");
  var input = document.getElementById("workflow-engine");
  var primary = document.getElementById("workflow-primary");
  var msg = document.getElementById("workflow-restart-msg");
  var body = document.getElementById("workflow-restart-body");
  var stopServer = document.getElementById("workflow-stop-server");

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    lookup();
  });
  input.addEventListener("input", lookup);
  primary.addEventListener("change", lookup);

  function lookup() {
    var raw = String(input.value || "").trim();
    var engine = raw.replace(/^workflow\s*engine\s*/i, "").trim();
    body.innerHTML = "";
    stopServer.textContent = "Workflow_ManagedServer_*";
    if (!engine) {
      msg.textContent = "Enter a workflow engine.";
      return;
    }
    var row = MAP[engine];
    if (!row) {
      msg.textContent = "No mapping is saved for workflow engine " + engine + ".";
      return;
    }
    stopServer.textContent = row.managedServer;
    var host = "wcdcpbrcmdt" + primary.value + row.hostNo;
    var url = "http://" + host + ":7002/console";
    msg.textContent = "";
    body.innerHTML =
      "<tr><td>" + esc(row.engine) + "</td>" +
      "<td>" + esc(host) + "</td>" +
      "<td>" + esc(row.managedServer) + "</td>" +
      '<td><a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(url) + "</a></td></tr>";
  }

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  lookup();
})();
