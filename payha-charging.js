(function () {
  var root = document.getElementById("view-payha-charging");
  if (!root) return;

  var steps = [
    {
      when: "From CMS",
      tone: "src",
      title: "The profile is created with the CMS pay code",
      bits: [
        ["Tables", "MED_PROFILE_CHARGE_HDR and MED_PROFILE_CHARGE_DETAIL"],
        ["Example", "For 260020511 that pay code stayed NYA"]
      ],
      note: "These rows are not updated when OPAS later journals the attendance."
    },
    {
      when: "On insert",
      tone: "write",
      title: "The detail trigger writes the charge and the index",
      bits: [
        ["Trigger", "fcs_tr_i_fc_med_detail"],
        ["Writes", "fc_drug_charging"],
        ["Also writes", "fc_sdc_txn_index, when that index row is not already there"]
      ],
      note: "The index insert happens when the FCS charge is greater than 0, the MOE is present, and the pay code is not PA, TPA, or an eligibility pay code."
    },
    {
      when: "Same insert",
      tone: "write",
      title: "The new index row waits for the create job",
      bits: [
        ["Table", "fc_sdc_txn_index"],
        ["Patient key", "-1"],
        ["process_ind", "N"],
        ["payha_flg", "N"]
      ],
      note: "process_ind N means the create job may pick it up."
    },
    {
      when: "05:00",
      tone: "time",
      title: "Crontab starts the create loop",
      bits: [
        ["Where", "cdcpbr01, user pbrcadm"],
        ["Crontab", "ksh /appl/pbrc/home/pbrcadm/drugintf/sdcCreation_monitor_ora.sh"],
        ["Starts", "sdcCreation_restart_ora.sh FCSORADB"],
        ["Restart", "stops the old loop and starts sdc_creation_ora.sh FCSORADB"]
      ]
    },
    {
      when: "Same day",
      tone: "time",
      title: "The shell calls, sleeps, and repeats",
      bits: [
        ["Script", "sdc_creation_ora.sh"],
        ["Calls", "the Perl script"],
        ["Sleep", "20 seconds"],
        ["Stops", "after 2000 calls"]
      ],
      note: "A loop started at 05:00 ends later the same day until the next 05:00 start."
    },
    {
      when: "Each call",
      tone: "time",
      title: "Perl posts the create API",
      bits: [
        ["Script", "sdc_creation_ora.pl"],
        ["POST", "the URL in SDC_CREATION_ORA_API_URL"],
        ["Production", "environment.FCSORADB sets that to http://fcs-corp-prd.server.ha.org.hk:32495/fcs/fcsPUPayhaCreateSdc"],
        ["Body", "empty"]
      ]
    },
    {
      when: "Then",
      tone: "write",
      title: "The API inserts the charging row when the checks pass",
      bits: [
        ["API", "POST /fcs/fcsPUPayhaCreateSdc"],
        ["Reads", "every index row with process_ind N"],
        ["Asks", "OPAS"],
        ["Writes", "fc_payha_drug_charging"]
      ],
      note: "The insert happens only when the attendance passes the checks below and the charging row is not already there."
    },
    {
      when: "After the call",
      tone: "write",
      title: "The index is closed",
      bits: [
        ["Table", "fc_sdc_txn_index"],
        ["Finished", "process_ind Y"],
        ["Insert", "also sets payha_flg Y"],
        ["Skip", "including NYA, leaves payha_flg N"],
        ["Charging row", "not inserted on a skip"]
      ]
    }
  ];

  var flags = [
    ["N", "N", "No", "Waiting for the next create call. This is the state the trigger writes."],
    ["Y", "N", "No", "The create API already ran and skipped the insert. It will not call OPAS for this row again until something sets process_ind back to N."],
    ["N", "P", "No", "searchDrugPaymentPayha with search key P found no charging row and reopened the index. The next create call, within about 20 seconds while the loop is running, will ask OPAS again."],
    ["Y", "Y", "Yes", "The charging row was inserted and the index was closed. SYSTEM_DTM is that close time. The charging row push_dtm is the insert time."]
  ];

  var skips = [
    ["No appointment sequence", "DEBUG-0A, NIL", "No", "appt_seq is not greater than 0, so OPAS is not asked. This call does not insert the row. The index is closed with payha_flg N."],
    ["Pay code blank or NYA", "DEBUG-0A, NYA", "No", "OPAS pay code is blank or NYA. This is the 10:13:52 stop for 260020511. This call does not insert the row. The index is closed with payha_flg N."],
    ["Journal time is null", "DEBUG-0B, journal_datetime is null", "No", "Reached only when the pay code is not NYA. This call does not insert the row. The index is closed with payha_flg N."],
    ["Charge code NO or NI", "DEBUG-0C, no charge", "No", "No-charge attendance. This call does not insert the row. The index is closed with payha_flg N."],
    ["Pay flag N, X, O, P, or Q", "DEBUG-0D, pay flg is N, X, O, P, Q", "No", "Pay flag S is allowed through. This call does not insert the row. The index is closed with payha_flg N."],
    ["Waiver", "DEBUG-0E, with waiver", "No", "A waiver reference is skipped when the pay flag is not F, S, or G. Pay flag F is also skipped when the pay code starts with NE, or is OTH, TNE, or EP4. This call does not insert the row. The index is closed with payha_flg N."],
    ["Charging row already exists", "DEBUG-1B, Amend MOE order", "Yes", "The row is already in fc_payha_drug_charging. The line includes hospital, case, and service time. The call updates that row instead of inserting another one."]
  ];

  var checks = [
    ["No fc_drug_charging row, or its charge is 0", "The detail trigger does not queue the index. There is nothing for the create API to copy."],
    ["No fc_sdc_txn_index row", "The create API has no pending work. Check the trigger conditions: charge greater than 0, a MOE number, and a pay code that is not PA, TPA, or an eligibility code."],
    ["process_ind Y and payha_flg N, and no charging row", "The create API already skipped it. Read fcs_api.log for that case around the first create time. NYA is the usual reason. The row stays missing until search key P reopens the index."],
    ["process_ind N", "The next running loop should take it within about 20 seconds. If fcs_api.log has no fcsPUPayhaCreateSdc line, the 2000-call loop has ended or the 05:00 start did not leave it running."],
    ["OPAS is still NYA when process_ind is N", "The create API will skip again and set process_ind Y. Wait until OPAS journals a real pay code, then call searchDrugPaymentPayha with search key P."],
    ["process_ind Y and payha_flg Y", "The insert already happened. Read fc_payha_drug_charging by hospital, case, and service datetime. push_dtm is the insert time, not the service time."]
  ];

  var missing = [
    {
      when: "Search",
      tone: "src",
      title: "See if searchDrugPaymentPayha returns the order",
      bits: [
        ["API", "POST /postAudit/searchDrugPaymentPayha/{hospital}"],
        ["Body", "[hospital, search key, MOE], for example [\"VH\", \"M\", \"260020511\"]"],
        ["Search key M", "looks the order up by MOE. The MOE in the response comes from fc_drug_charging."],
        ["Search key P", "scan and pay. It also reads order_cde and sfi_incl from fc_payha_drug_charging when that row exists."]
      ],
      note: "A returned order means FCS has the charge. If the PayHA list still omits it, use the retrieveMoeForPush filters in the API section below. No return means continue."
    },
    {
      when: "Then",
      tone: "write",
      title: "Read fc_payha_drug_charging",
      bits: [
        ["Key", "hospital_cde and moe_order_no"]
      ],
      sql: "SELECT *\nFROM fc_payha_drug_charging\nWHERE hospital_cde = 'VH'\nAND moe_order_no = 260020511;",
      note: "A row means the create job inserted it. push_dtm is the insert time. No row means continue to the index. Replace VH and 260020511."
    },
    {
      when: "No PayHA row",
      tone: "time",
      title: "Read fc_sdc_txn_index",
      bits: [
        ["Table", "fc_sdc_txn_index"],
        ["Key", "hospital_cde, case_no, and service_dtm. This table has no MOE column."]
      ],
      sql: "SELECT a.*\nFROM fc_sdc_txn_index a\nJOIN fc_drug_charging b\n  ON a.hospital_cde = b.hospital_cde\n AND a.case_no = b.case_no\n AND a.service_dtm = b.service_dtm\nWHERE b.hospital_cde = 'VH'\nAND b.moe_order_no = 260020511;",
      note: "Read process_ind and payha_flg in Index flags. No index row means the create job has nothing to copy. Continue to fc_drug_charging."
    },
    {
      when: "No index row",
      tone: "time",
      title: "Read fc_drug_charging",
      bits: [
        ["Key", "hospital_cde and moe_order_no"]
      ],
      sql: "SELECT *\nFROM fc_drug_charging\nWHERE hospital_cde = 'VH'\nAND moe_order_no = 260020511\nORDER BY fc_upd_dtm;",
      note: "No row means the detail trigger did not write a charge. Continue to the CMS profile. A row with no profile is the manual case below."
    },
    {
      when: "No drug charge",
      tone: "src",
      title: "Read the CMS profile",
      bits: [
        ["Tables", "MED_PROFILE_CHARGE_HDR and MED_PROFILE_CHARGE_DETAIL"],
        ["Key", "MOE_ORD_NO"]
      ],
      sql: "SELECT *\nFROM MED_PROFILE_CHARGE_HDR\nWHERE MOE_ORD_NO = '260020511'\nORDER BY CREATE_DTM;\n\nSELECT *\nFROM MED_PROFILE_CHARGE_DETAIL\nWHERE MOE_ORD_NO = '260020511'\nORDER BY CREATE_DTM;",
      note: "No profile and no fc_drug_charging row means CMS did not send this order. A profile with no charge means the detail trigger did not copy it. The trigger conditions are in the flow above."
    },
    {
      when: "Manual",
      tone: "write",
      title: "A charge with no CMS profile is a manual MOE",
      bits: [
        ["You see", "a row in fc_drug_charging, and no row in MED_PROFILE_CHARGE_HDR or MED_PROFILE_CHARGE_DETAIL"]
      ],
      note: "A manual MOE is written straight to fc_drug_charging. It does not go through the CMS profile, so fcs_tr_i_fc_med_detail does not queue fc_sdc_txn_index, and the create job has nothing to copy into fc_payha_drug_charging."
    }
  ];

  var readers = [
    ["retrieveMoeForPush", "POST /postAudit/retrieveMoeForPush/{hospital}", "This is the API that returns the MOE from fc_payha_drug_charging. It calls fcs_p_s_push_notification. The row is returned only when push_dtm is inside the requested window, the outstanding is not 0, appt_seq is greater than 0, defer_cde is N or D, sfi_incl is N, the hospital has PAYHATXN Y, and the patient is an active PayHA member or the hospital has PAYHABAS Y."],
    ["searchDrugPaymentPayha", "POST /postAudit/searchDrugPaymentPayha/{hospital}", "Search key P reads order_cde and sfi_incl from this table when the row exists. The MOE in that response comes from fc_drug_charging, not from this table. Search key M does not read this table."],
    ["fcsPUPayhaCreateSdc", "POST /fcs/fcsPUPayhaCreateSdc", "Reads the table to decide whether this service is a new order or an amendment. It does not return the MOE to a caller."]
  ];

  root.innerHTML =
    '<div class="f6-story">' +
      '<div class="dash-top"><h1>PayHA creation</h1>' +
      '<p class="src">Read down. The CMS detail writes the drug charge and queues fc_sdc_txn_index. A 05:00 loop later calls fcsPUPayhaCreateSdc, which writes fc_payha_drug_charging only for a pending index row. Search and the backup flags do not insert this table.</p></div>' +
      '<ol class="f6-steps">' + steps.map(card).join("") + "</ol></div>" +
    '<section class="f6-refill" aria-label="Missing in the PayHA application">' +
      "<h2>Missing in the PayHA application</h2>" +
      "<p>Read down. Stop at the first step that explains the missing order.</p>" +
      '<ol class="f6-steps">' + missing.map(card).join("") + "</ol></section>" +
    section("Index flags",
      "Read fc_sdc_txn_index by hospital, case, and service datetime. These four states explain a missing charging row.",
      ["process_ind", "payha_flg", "Charging row", "Meaning"], flags) +
    section("Why fcsPUPayhaCreateSdc does not insert",
      "Create API means POST /fcs/fcsPUPayhaCreateSdc. These stops are not stored in a table. The API writes them as debug lines in fcs_api.log. Search that file for the log text. A line DEBUG-0, Get OPAS info is the OPAS reply and comes before these stops. The first matching stop returns before a new insert and closes fc_sdc_txn_index with process_ind Y and payha_flg N.",
      ["Stop", "Line in fcs_api.log", "In fc_payha_drug_charging", "What it means"], skips) +
    section("When the charging row is missing",
      "",
      ["What you see", "What to do next"], checks) +
    section("APIs that read fc_payha_drug_charging",
      "",
      ["API", "Path", "What it reads"], readers) +
    '<p class="src payha-source">Source: Oracle trigger fcs_tr_i_fc_med_detail, FCS generic fcsPUPayhaCreateSdc, PayHA retrieveMoeForPush, and the pbrcadm crontab on cdcpbr01. The production URL is SDC_CREATION_ORA_API_URL in environment.FCSORADB. cdcpbr02 does not run this job. The loop interval is the 20 second sleep in sdc_creation_ora.sh.</p>';

  function card(step, index) {
    return '<li class="f6-step f6-' + step.tone + '">' +
      '<div class="f6-when">' + esc(step.when) + "</div>" +
      '<div class="f6-card"><p class="f6-no">' + (index + 1) + "</p><h2>" + esc(step.title) + "</h2>" +
      step.bits.map(function (pair) { return line(pair[0], pair[1]); }).join("") +
      (step.note ? '<p class="f6-note">' + esc(step.note) + "</p>" : "") +
      (step.sql ? '<pre class="sql">' + esc(step.sql) + "</pre>" : "") +
      "</div></li>";
  }

  function section(title, lead, heads, rows) {
    return '<section class="f6-refill"><h2>' + esc(title) + "</h2>" +
      (lead ? "<p>" + esc(lead) + "</p>" : "") +
      table(heads, rows) + "</section>";
  }

  function table(heads, rows) {
    return '<table class="f6-refill-table"><thead><tr>' +
      heads.map(function (head) { return "<th>" + esc(head) + "</th>"; }).join("") +
      "</tr></thead><tbody>" +
      rows.map(function (row) {
        return "<tr>" + row.map(function (cell) { return "<td>" + esc(cell) + "</td>"; }).join("") + "</tr>";
      }).join("") +
      "</tbody></table>";
  }

  function line(labelText, value) {
    return '<p class="f6-line"><span class="k">' + esc(labelText) + '</span><span class="v">' + esc(value) + "</span></p>";
  }

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
