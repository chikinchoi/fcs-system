(function () {
  var root = document.getElementById("view-f7");
  if (!root) return;

  var home = "/appl/pbrc/home/pbrcadm";
  var steps = [
    {
      when: "From PMS",
      tone: "src",
      title: "PMS leaves the uncollected file",
      bits: [
        ["Where", "cdcpbr01"],
        ["File", home + "/ddintf/data/UNDRUG-TRX.YYYYMMDD.HOSPITAL"],
        ["Count", home + "/ddintf/data/UNDRUG-TRX.YYYYMMDD.HOSPITAL.cnt"],
        ["Columns", "hospital 1–3, dd hospital 4–6, hkid 7–18, case 19–30, appointment 31–39, receipt 40–59, moe_ord_no 60–68, ord_no 69–77, disp_date 78–85."],
        ["Writes", "nothing yet. The file is only on disk."],
        ["Log", "none"]
      ]
    },
    {
      when: "06:30",
      tone: "time",
      title: "Crontab starts the load",
      bits: [
        ["Crontab", "ksh " + home + "/ddintf/startf7_new_ora.sh"],
        ["Server list", home + "/ddintf/dd_server_ora.list = FCSORADB"],
        ["Hospital list", home + "/ddintf/dd_hosp_new_ora.list"],
        ["Needs", "the data file and the .cnt file"],
        ["Skips", "already in f7completeN_ora.list or f7exceptN_ora.list"],
        ["Starts", home + "/ddintf/ddf7intf_new_ora.sh SRV HOSP YYYYMMDD"],
        ["Log", home + "/ddintf/log/UNDRUG-TRX.YYYYMMDD.SRV.log"]
      ]
    },
    {
      when: "Same run",
      tone: "write",
      title: "The load script writes the batch",
      bits: [
        ["Script", home + "/ddintf/ddf7intf_new_ora.sh"],
        ["Control", home + "/ddintf/f7_load.ctl"],
        ["Loader", "SQL*Loader reads the positions in f7_load.ctl into tmp_fc_f7_data"],
        ["Working table", "fcs.tmp_fc_f7_data"],
        ["Check", "row count must equal the file count"],
        ["Writes", "fc_f7_control — one batch, new_pms_flg Y"],
        ["Writes", "fc_f7_data — one row per line, process_status N. moe_ord_no and ord_no come from the file."],
        ["Batch no", "fc_sys_tbl key DDF7BATCH, plus 1"],
        ["Then", "FCS.FCS_P_U_UNCOL_BATCH_PROCESS(batch_no), in this same script"],
        ["Log", home + "/ddintf/log/UNDRUG-TRX.YYYYMMDD.SRV.log and F7DATALOAD.YYYYMMDD.SRV.log"]
      ]
    },
    {
      when: "Each N line",
      tone: "time",
      title: "The batch procedure finds the dispense",
      bits: [
        ["Procedure", "FCS_P_U_UNCOL_BATCH_PROCESS"],
        ["Reads", "fc_f7_data where process_status = N"],
        ["Blank hospital", "fill hospital_cde from fc_hospital_codes using dd_hospital_cde. If that hospital is unknown, process_status E."],
        ["Unknown hospital", "hospital_cde not in fc_hospital_codes: process_status Y, and this line stops"],
        ["Pay flag X", "MOE header pay flag X: set fc_f7_data status X and stop this line"],
        ["MOE order", "fc_drug_dispense_status by hospital + moe order"],
        ["PMS order", "moe order 0: fc_drug_dispense_status by dd hospital + ord_no"],
        ["Not found", "fc_f7_data_exception, process_status E"],
        ["Found", "set uncollect time, then fcs_p_u_process_uncollected"]
      ]
    },
    {
      when: "Then",
      tone: "write",
      title: "The charge is marked uncollected",
      bits: [
        ["Procedure", "fcs_p_u_process_uncollected"],
        ["Updates", "fc_case_services — item_cnt 0, charge_amt 0"],
        ["Updates", "fc_drug_charging — status_cde CC"],
        ["Cancels", "debit receipt DD, DF, or DV with status IS: that debit becomes CC, and a credit row is inserted with status IS"],
        ["Then", "fc_f7_data process_status Y"]
      ]
    },
    {
      when: "After",
      tone: "write",
      title: "The script records the result",
      bits: [
        ["Writes", "support_log_hist, type F7ProcessInterface"],
        ["Done", home + "/ddintf/log/f7completeN_ora.list"],
        ["Failed", home + "/ddintf/log/f7exceptN_ora.list"],
        ["Log", home + "/ddintf/log/UNDRUG-TRX.YYYYMMDD.SRV.log"]
      ]
    }
  ];

  var aside = [
    ["06:30 also", "ksh " + home + "/ddintf/startf7_new.sh"],
    ["11:50", "f7mail_new_ora.sh and f7mail_new.sh mail yesterday's fc_f7_data_exception rows. They do not insert."],
    ["cdcpbr02", "no live F7 crontab. This load runs on cdcpbr01."]
  ];

  root.innerHTML =
    '<div class="f6-story">' +
      '<div class="dash-top"><h1>F7</h1>' +
      '<p class="src">Objective: PMS leaves the uncollected drug file. F7 writes each line to fc_f7_data, then marks the matching dispense uncollected, sets the case charge to 0, sets the drug charge to CC, and cancels the active non-cash receipt.</p>' +
      '<p class="src">Read down. The file lands on cdcpbr01. At 06:30 one script loads it and runs the uncollected procedure.</p></div>' +
      '<ol class="f6-steps">' + steps.map(card).join("") + "</ol>" +
      '<section class="f6-other"><h2>process_status</h2>' +
        '<p class="src">process_status is a column on fc_f7_data. ddf7intf_new_ora.sh writes N when it inserts the line. FCS_P_U_UNCOL_BATCH_PROCESS then sets Y, X, or E.</p>' +
        '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Status</th><th>Meaning</th></tr></thead><tbody>' +
        "<tr><td>N</td><td>The load wrote the line. The uncollected procedure has not finished it.</td></tr>" +
        "<tr><td>Y</td><td>The uncollected procedure finished the line. A hospital that is not in fc_hospital_codes is also marked Y, and that line stops.</td></tr>" +
        "<tr><td>X</td><td>The MOE header pay flag is X. The line is skipped.</td></tr>" +
        "<tr><td>E</td><td>The line failed. The error is also written to fc_f7_data_exception.</td></tr>" +
        "</tbody></table></div></section>" +
      '<section class="f6-other"><h2>Not this load</h2>' +
        aside.map(function (pair) { return line(pair[0], pair[1]); }).join("") +
      "</section></div>";

  function card(step, index) {
    return '<li class="f6-step f6-' + step.tone + '">' +
      '<div class="f6-when">' + esc(step.when) + "</div>" +
      '<div class="f6-card"><p class="f6-no">' + (index + 1) + "</p><h2>" + esc(step.title) + "</h2>" +
      step.bits.map(function (pair) { return line(pair[0], pair[1]); }).join("") +
      "</div></li>";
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
