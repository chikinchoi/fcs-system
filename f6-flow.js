(function () {
  var root = document.getElementById("view-f6");
  if (!root) return;

  var home = "/appl/pbrc/home/pbrcadm";
  var steps = [
    {
      when: "From PMS",
      tone: "src",
      title: "PMS leaves the dispense file",
      bits: [
        ["Where", "cdcpbr01"],
        ["File", home + "/ddintf/data/DC-TRX.YYYYMMDD.HOSPITAL"],
        ["Count", home + "/ddintf/data/DC-TRX.YYYYMMDD.HOSPITAL.cnt"],
        ["Example", "DC-TRX.20261208.QEH"],
        ["Writes", "nothing yet. The file is only on disk."],
        ["Log", "none"]
      ]
    },
    {
      when: "06:00",
      tone: "time",
      title: "Crontab starts the load",
      bits: [
        ["Crontab", "ksh " + home + "/ddintf/startf6_new_ora.sh"],
        ["Server list", home + "/ddintf/dd_server_ora.list = FCSORADB"],
        ["Hospital list", home + "/ddintf/dd_hosp_new_ora.list"],
        ["Needs", "the data file and the .cnt file"],
        ["Skips", "already in f6completeN_ora.list or f6exceptN_ora.list"],
        ["Starts", home + "/ddintf/ddf6intf_new_ora.sh"],
        ["Log", home + "/ddintf/log/DC-TRX.YYYYMMDD.SRV.log"]
      ]
    },
    {
      when: "Same run",
      tone: "write",
      title: "The load script writes the batch",
      bits: [
        ["Script", home + "/ddintf/ddf6intf_new_ora.sh"],
        ["Control", home + "/ddintf/f6_load.ctl"],
        ["Working table", "fcs.tmp_fc_f6_data"],
        ["Writes", "fc_f6_control — one batch, new_pms_flg Y"],
        ["Writes", "fc_f6_data — one row per drug, process_status N"],
        ["Batch no", "fc_sys_tbl key DDF6BATCH, plus 1"],
        ["Log", home + "/ddintf/log/DC-TRX.YYYYMMDD.SRV.log"],
        ["Loader log", home + "/ddintf/log/F6DATALOAD.YYYYMMDD.SRV.log"],
        ["Done", home + "/ddintf/log/f6completeN_ora.list"],
        ["Failed", home + "/ddintf/log/f6exceptN_ora.list"]
      ]
    },
    {
      when: "07:30 and 18:00",
      tone: "time",
      title: "Crontab posts each batch",
      bits: [
        ["Crontab", "ksh " + home + "/drugintf/f6_ora.sh FCSORADB"],
        ["Reads", "fc_f6_control.batch_no for today (YYMMDD)"],
        ["Starts", home + "/drugintf/f6_ora.pl <batchNo>"],
        ["Log", home + "/drugintf/log/f6post_ora.SRV.YYMMDD.log"],
        ["Batches", home + "/drugintf/log/f6postresults.SRV.YYMMDD"]
      ]
    },
    {
      when: "Then",
      tone: "write",
      title: "Each unprocessed drug line is charged",
      bits: [
        ["Call", "POST { batchNo }"],
        ["URL", "http://fcs-corp-prd.server.ha.org.hk:32495/fcs/fcsPUF6BatchProcess"],
        ["Reads", "fc_f6_data where process_status = N"],
        ["Runs", "doFcsPUProcessF6, one drug at a time"],
        ["Writes", "fc_case_services"],
        ["Writes", "fc_opas_attn"],
        ["Writes", "fc_drug_charging"],
        ["Writes", "fc_drug_dispense_status"],
        ["Writes", "fc_sdc_txn_index, when the charge is eligible for PayHA"],
        ["Then", "process_status Y. A failure is E, plus fc_f6_data_exception."],
        ["Log", home + "/drugintf/log/f6post_ora.SRV.YYMMDD.log"],
        ["API log", "fcs_api.log"]
      ]
    }
  ];

  var aside = [
    ["06:00 also", "ksh " + home + "/ddintf/startf6_new.sh"],
    ["13:00", "f6mail_new_ora.sh and f6mail_new.sh send mail. They do not insert."],
    ["cdcpbr02", home + "/script/archive_f6_data.sh 20 — SP7, SP8, SP11, SP12, SP13. No PMS file."]
  ];

  var refill = [
    ["PMS file DC-TRX", "New layout received",
      "December QEH sample is 119 characters. Positions 67–75 stay the 9-digit moe_ord_no. Positions 110–119 are charge_ord_no, and they are spaces in this file.",
      "Same 119-character layout in the 9 Dec pull."],
    ["startf6_new_ora.sh and the 06:00 crontab", "No change needed",
      "Starts the load script only.",
      "Starts the load script only."],
    ["f6_load.ctl", "Deployed to cdcdev04, pending production deployment",
      "Loads position 109 into charge_ord_flag and 110–119 into charge_ord_no on tmp_fc_f6_data.",
      "cdcpbr01, pulled 9 Dec. Last field is disp_duration at 106–108."],
    ["tmp_fc_f6_data", "Added on CPBR0P1, pending production deployment",
      "CPBR0P1 already has both columns. SQL*Loader writes them here.",
      "Add the columns before the dev control file is used. ALTER TABLE FCS.TMP_FC_F6_DATA ADD (CHARGE_ORD_FLAG VARCHAR2(1), CHARGE_ORD_NO NUMBER(12));"],
    ["ddf6intf_new_ora.sh", "Deployed to cdcdev04, pending production deployment",
      "A present charge_ord_no is written to moe_ord_no. The charge columns are not copied into fc_f6_data.",
      "The insert writes the file moe_ord_no only."],
    ["fc_f6_data", "No change needed",
      "moe_ord_no stays NUMBER(10). The charge columns are not written.",
      "moe_ord_no is NUMBER(10). The charge columns are absent."],
    ["F6 Java", "No change needed",
      "Reads moe_ord_no. A 10-digit refill number already in that column is kept.",
      "Same source."]
  ];

  root.innerHTML =
    '<div class="f6-story">' +
      '<div class="dash-top"><h1>F6</h1>' +
      '<p class="src">Read down. A PMS file lands on cdcpbr01, a 06:00 script writes it into fc_f6_data, then a later crontab charges each line.</p></div>' +
      '<ol class="f6-steps">' + steps.map(card).join("") + "</ol>" +
      '<section class="f6-other"><h2>Not this load</h2>' +
        aside.map(function (pair) { return line(pair[0], pair[1]); }).join("") +
      "</section>" +
      '<section class="f6-other" aria-label="How to run">' +
        "<h2>How to run</h2>" +
        "<ol class=\"f6-run\">" +
          "<li>Copy the data file and the count file to " + esc(home + "/ddintf/data/") + ". The names are DC-TRX.YYYYMMDD.HOSPITAL and DC-TRX.YYYYMMDD.HOSPITAL.cnt. Each record ends with a newline, including the last one. The count file is that number of lines.</li>" +
          "<li>On cdcdev04, run <span class=\"v\">ksh " + esc(home + "/ddintf/ddf6intf_new_ora.sh CPBR0P1 HOSPITAL YYYYMMDD") + "</span>. On cdcpbr01, the first argument is FCSORADB.</li>" +
          "<li>To charge the batch on cdcdev04, run <span class=\"v\">ksh " + esc(home + "/drugintf/f6_ora_sit.sh YYMMDD CPBR0P1") + "</span>. Production uses f6_ora.sh and FCSORADB.</li>" +
        "</ol></section></div>" +
      '<section class="f6-refill" aria-label="Refill order">' +
        '<h2>Refill order</h2>' +
        '<ul>' +
          '<li>PMS sends charge_ord_flag and charge_ord_no for a refill order. The loader writes them to tmp_fc_f6_data.</li>' +
          '<li>ddf6intf_new_ora.sh does not write CHARGE_ORD_FLAG or CHARGE_ORD_NO to fc_f6_data. When charge_ord_no has a value, that value is stored in moe_ord_no.</li>' +
          '<li>For a refill order, fc_drug_charging, fc_drug_dispense_status, and med_profile_charge_hdr then keep that number as the MOE order number.</li>' +
        '</ul>' +
        '<table class="f6-refill-table"><thead><tr><th>Item</th><th>Status</th><th>Dev</th><th>Production</th></tr></thead><tbody>' +
          refill.map(function (row) {
            return "<tr>" + row.map(function (cell) { return "<td>" + esc(cell) + "</td>"; }).join("") + "</tr>";
          }).join("") +
        "</tbody></table></section>";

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
