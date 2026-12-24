(function () {
  var root = document.getElementById("view-medd-wss-overview");
  if (!root) return;

  var catFilter = "all";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  var FULL_CATALOG = [
    // PMS Clearance & Check (5)
    { grp: "pms-chk", grpLabel: "PMS · Check", method: "POST", path: "/fcs/pms/checkClearanceTicketing", purpose: "Check if MOE drug order is cleared (O/S <= 0 or OPAS exempt)", keys: "patHospcode, moeOrdNo", output: "out_result: Y (Cleared) / N (Not)", tables: "fc_drug_charging, fc_case_services, med_profile_charge_hdr, fc_sys_tbl, OPAS" },
    { grp: "pms-chk", grpLabel: "PMS · Check", method: "POST", path: "/fcs/pms/checkDrugClearanceByPms", purpose: "Check MOE drug or OPAS attendance clearance for dispensing", keys: "patHospcode, moeOrdNo or opasApptSeq", output: "code: 2 (Cleared) / 1 (Not) / 0 (Nil)", tables: "fc_drug_charging, fc_receipts, fc_case_services, fc_opas_attn, SP fcs_p_s_chk_clear_attn" },
    { grp: "pms-chk", grpLabel: "PMS · Check", method: "POST", path: "/fcs/pms/checkDrugPaymentTicketing", purpose: "Check if MOE order is eligible/payable for Scan & Pay (OPPOSITE Y/N!)", keys: "patHospcode, moeOrdNo", output: "out_result: Y (Needs pay / not in FCS) / N (Skip)", tables: "fc_drug_charging, fc_case_services, fc_opas_attn, fc_receipts, fc_waivers, fc_sdc_txn_index (UPD), OPAS" },
    { grp: "pms-chk", grpLabel: "PMS · Check", method: "POST", path: "/fcs/pms/checkSfiClearanceByPms", purpose: "Check SFI invoice payment clearance & best receipt status", keys: "invoiceNo (15-char padded)", output: "code: 2/1/0/-1, chargeAmt, receiptAmt, receiptNo, receiptStatus", tables: "SP sfi_p_s_check_clearance2 → fc_sfi_charging, fc_case_services, new_sfi_invoice, fc_receipts" },
    { grp: "pms-chk", grpLabel: "PMS · Check", method: "POST", path: "/fcs/pms/checkDowntimeReceiptNo", purpose: "Validate downtime FCS receipt (R) or downtime SFI invoice (I)", keys: "hospcode, searchType (R/I), searchValue, hkid, sfiInvNo/Year", output: "code: 1 (OK) / 0 (Not found) / -1 / -2 (Mismatch)", tables: "SP sfi_p_s_check_downtime_no → fc_receipts_mapping, fc_receipts, fc_sfi_charging, fc_sfi_attn" },

    // PMS SFI Invoice Sync (10)
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "GET", path: "/fcs/pms/newSfiInvoicePms/{patHospcode}/{hospcode}/{sfiInvYear}/{sfiInvNo}", purpose: "Read SFI invoice header record from FCS", keys: "Path params (hospcode, year, invNo)", output: "NewSfiInvoicePmsEntity JSON", tables: "new_sfi_invoice_pms" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "GET", path: "/fcs/pms/newSfiInvoiceDtlPms/{patHospcode}/{hospcode}/{sfiInvYear}/{sfiInvNo}[/{phsItemNo}]", purpose: "Read SFI invoice detail item(s) from FCS", keys: "Path params (+ optional phsItemNo)", output: "Single item or list of detail entities", tables: "new_sfi_invoice_dtl_pms" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "POST", path: "/fcs/pms/saveSfiInvoice", purpose: "Create new SFI invoice header + details (optionally void old + update status)", keys: "newSfiInvoicePms, newSfiInvoiceDtlPms[], optional void/update", output: "code: 0, msg: ok", tables: "new_sfi_invoice_pms, new_sfi_invoice_dtl_pms" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "POST", path: "/fcs/pms/updateSfiInvoiceStatus", purpose: "Update dispStatus (invStatus=null) or void SFI invoice (invStatus!=null)", keys: "hospcode, sfiInvYear, sfiInvNo, dispStatus / invStatus", output: "code: 0, msg: ok", tables: "new_sfi_invoice_pms" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "POST", path: "/fcs/pms/updateMpSfiInvoiceInfoForIp", purpose: "Update inpatient SFI header (forceProceed/downtime/dispOrdNo) & detail", keys: "NewSfiInvoicePmsInParams", output: "code: 0, msg: ok", tables: "new_sfi_invoice_pms, new_sfi_invoice_dtl_pms" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "POST", path: "/fcs/pms/updateSfiInvoiceForceProceedInfo", purpose: "Record force-proceed reason, user, and downtime receipt/invoice info", keys: "hospcode, sfiInvYear, sfiInvNo, forceProceed*, down*", output: "code: 0, msg: ok", tables: "new_sfi_invoice_pms" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "POST", path: "/fcs/pms/updateSfiInvoiceUncollectInfoList", purpose: "Update uncollected drug status & operator on SFI invoice", keys: "hospcode, sfiInvYear, sfiInvNo, uncollectStatus, uncollectBy", output: "code: 0, msg: ok", tables: "new_sfi_invoice_pms" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "GET", path: "/fcs/getPmsSfiInvoice/{hospcode}/{sfiInvYear}/{sfiInvNo}", purpose: "Pull single SFI invoice from PMS remote API into FCS staging tables", keys: "hospcode, sfiInvYear, sfiInvNo", output: "Saved staging header & detail lists", tables: "new_sfi_invoice_stg, new_sfi_invoice_dtl_stg" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "GET", path: "/fcs/getPmsSfiInvoice/{hospcode}/{sfiInvDate}", purpose: "Pull SFI invoices by date from PMS remote API into FCS staging tables", keys: "hospcode, sfiInvDate", output: "Saved staging header & detail lists", tables: "new_sfi_invoice_stg, new_sfi_invoice_dtl_stg" },
    { grp: "pms-sfi", grpLabel: "PMS · SFI Sync", method: "POST", path: "/fcs/saveStgToPmsInvoice", purpose: "Promote unprocessed staging SFI invoices (process_status='N') into PMS tables", keys: "logDate (yyyyMMdd), save (boolean)", output: "code: 0, msg: ok", tables: "new_sfi_invoice_stg → new_sfi_invoice_pms & dtl" },

    // MEDD (8)
    { grp: "medd", grpLabel: "MEDD · Delivery", method: "POST", path: "/fcs/medd/checkMeddClearance", purpose: "Check whether a MEDD medication delivery fee is cleared, cancelled/refunded, or unpaid", keys: "meddChargeNum", output: "out_result: Y / X / N", tables: "fc_payha_drug_delivery_txns" },
    { grp: "medd", grpLabel: "MEDD · Delivery", method: "POST", path: "/fcs/medd/getMeddOrderDetailPayha", purpose: "Fetch MEDD delivery order from MEDD API, log it, and append MOE service_dtm", keys: "meddChargeNum", output: "MeddOrderVm + moeServiceDtm", tables: "MEDD API, fc_payha_drug_delivery_log, fc_drug_charging" },
    { grp: "medd", grpLabel: "MEDD · Delivery", method: "POST", path: "/fcs/medd/checkMeddPaymentPayha", purpose: "Validate MEDD order before payment and issue fcsMeddTxnNo (DLYxxxxxxx)", keys: "meddChargeNum, meddId, patKey, deliveryPrice, patHospCode", output: "result: success (+fcsMeddTxnNo) / fail (+reason)", tables: "MEDD API, fc_payha_drug_delivery_log, fc_payha_drug_delivery_txns, fc_opas_attn" },
    { grp: "medd", grpLabel: "MEDD · Delivery", method: "POST", path: "/fcs/medd/saveMeddPaymentPayha", purpose: "Save MEDD delivery payment from PayHA (sends IMM Encounter + Payment + MEDD PATCH)", keys: "meddChargeNum, meddId, patKey, fcsMeddTxnNo, paymentMeans, ...", output: "result: success (+receipt_no) / fail (+reason)", tables: "fc_payha_drug_delivery_txns, IMM (PBRC), MEDD PATCH" },
    { grp: "medd", grpLabel: "MEDD · Delivery", method: "POST", path: "/fcs/medd/saveMeddPayment", purpose: "Save MEDD delivery payment from Counter / Kiosk (wraps PayHA + saves OC/CR slip)", keys: "Same as PayHA + txnHospCode + OC/CR card/terminal fields", output: "result: success (+receipt_no) / fail (+reason)", tables: "fc_payha_drug_delivery_txns, fc_payha_drug_delivery_txns_ep, IMM, MEDD PATCH" },
    { grp: "medd", grpLabel: "MEDD · Delivery", method: "POST", path: "/fcs/medd/saveMeddPaymentPms", purpose: "Save MEDD delivery payment from PMS (sends IMM Encounter only, skips IMM Payment)", keys: "Same as PayHA (SaveMeddPaymentPayhaInParams)", output: "result: success (+receipt_no) / fail (+reason)", tables: "fc_payha_drug_delivery_txns, IMM Encounter only, MEDD PATCH" },
    { grp: "medd", grpLabel: "MEDD · Delivery", method: "POST", path: "/fcs/medd/updateMeddStatus", purpose: "Cancel MEDD delivery receipt (status='C') and send IMM cancel message to PBRC", keys: "meddChargeNum, patKey, status", output: "out_result: Y / N, out_message", tables: "fc_payha_drug_delivery_log, fc_payha_drug_delivery_txns, IMM Cancel" },
    { grp: "medd", grpLabel: "MEDD · Delivery", method: "POST", path: "/fcs/medd/retrieveMeddReceipt", purpose: "Generate MEDD delivery receipt as PNG image (inIsImage='Y') or PDF bytes", keys: "patHospCode (or pat|txn), inReceiptNumber, patKey, inIsImage, inIsReprint", output: "byte[] (PNG or PDF)", tables: "fc_payha_drug_delivery_txns, fc_payha_drug_delivery_txns_ep, fc_hospital_codes, MEDD API, OPAS" },

    // OPAS / PBRC / Health (8)
    { grp: "other", grpLabel: "OPAS / PBRC", method: "POST", path: "/fcs/opsRemoteFcsPikey", purpose: "Remote OPAS/NBI lookup for FCS patient key (pi_key)", keys: "OpsRemoteFcsPikeyInParams", output: "OpsRemoteFcsPikeyVm", tables: "NBI RPC" },
    { grp: "other", grpLabel: "OPAS / PBRC", method: "POST", path: "/fcs/opsRemotePbrcGetApptOut", purpose: "Remote PBRC get appointment outpatient info via NBI", keys: "hospcode, apptSeq", output: "OpsRemotePbrcGetApptOutVm (28 fields)", tables: "NBI RPC" },
    { grp: "other", grpLabel: "OPAS / PBRC", method: "POST", path: "/fcs/opsRemotePbrcOthersD", purpose: "Remote PBRC other drug / attendance lookup", keys: "OpsRemotePbrcOthersDInParams", output: "OpsRemotePbrcOthersDVm", tables: "NBI RPC" },
    { grp: "other", grpLabel: "OPAS / PBRC", method: "POST", path: "/fcs/opsRemotePbrcUpdUnconfirm", purpose: "Remote PBRC update unconfirmed payment/receipt to OPAS", keys: "hospcode, apptSeq, receiptNo, confirmedPaycode, ...", output: "code, message", tables: "NBI RPC" },
    { grp: "other", grpLabel: "Utility", method: "POST", path: "/fcs/procIuFcsCutoffCtrl", purpose: "Insert / update FCS cutoff control record", keys: "ProcIuFcsCutoffCtrlInParams", output: "ProcIuFcsCutoffCtrlVm", tables: "Cutoff control SP" },
    { grp: "other", grpLabel: "Utility", method: "POST", path: "/fcs/procPSRecheckDispense", purpose: "Recheck drug dispense status", keys: "ProcPSRecheckDispenseInParams", output: "ProcPSRecheckDispenseVm", tables: "Dispense recheck SP" },
    { grp: "other", grpLabel: "Health", method: "GET", path: "/healthcheck", purpose: "OpenShift liveness/readiness healthcheck", keys: "None", output: "Plain text 'healthy'", tables: "None" },
    { grp: "other", grpLabel: "Health", method: "GET", path: "/healthcheckAPIM", purpose: "APIM Gateway healthcheck monitoring", keys: "None", output: '{ "status": "OK" }', tables: "None" }
  ];

  function renderSummaryCard() {
    return (
      '<section class="mw-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">fcs-medd-generic-wss · Service overview</p>' +
            '<h2>API groups, base URLs &amp; common response envelope</h2>' +
          '</div>' +
          '<span class="mw-pill">Oracle FCS DB · 31 endpoints</span>' +
        '</div>' +
        '<div class="mw-group-grid">' +
          '<div class="mw-group-card g-ok">' +
            '<div class="mw-group-top"><span class="mw-tag tag-ok">PMS · 15 APIs</span><button type="button" class="mw-jump-mod" data-open-mod="medd-wss-api">Open PMS Guide →</button></div>' +
            '<h3>PMS Clearance, Ticketing &amp; SFI Sync</h3>' +
            '<p>5 clearance/payment/downtime check APIs (MOE ticketing, Scan &amp; Pay, dispensing, SFI clearance, downtime receipt/invoice) plus 10 SFI invoice CRUD &amp; staging sync APIs.</p>' +
          '</div>' +
          '<div class="mw-group-card g-accent">' +
            '<div class="mw-group-top"><span class="mw-tag tag-accent">MEDD · 8 APIs</span><button type="button" class="mw-jump-mod" data-open-mod="medd-wss-medd">Open MEDD Guide →</button></div>' +
            '<h3>Medication Delivery Service (MEDD)</h3>' +
            '<p>Order detail lookup, pre-payment validation (<span class="mono">DLYxxxxxxx</span>), payment save for PayHA / Counter / PMS, clearance check (<span class="mono">Y / X / N</span>), cancellation, and PNG/PDF receipt rendering.</p>' +
          '</div>' +
          '<div class="mw-group-card g-muted">' +
            '<div class="mw-group-top"><span class="mw-tag tag-muted">OPAS / Utility / Health · 8 APIs</span></div>' +
            '<h3>PBRC Remote, Utility &amp; Healthcheck</h3>' +
            '<p>4 remote OPAS/PBRC NBI lookups, cutoff control, dispense recheck, and OpenShift / APIM healthcheck probes.</p>' +
          '</div>' +
        '</div>' +
        '<div class="mw-two-col" style="margin-top:12px;margin-bottom:0">' +
          '<div class="mw-subcard">' +
            '<h3>Base URLs &amp; Authentication</h3>' +
            '<ul class="mw-bullets" style="margin-bottom:0">' +
              '<li><b>APIM Gateway (PMS):</b> <span class="mono">https://&lt;apim-host&gt;:8443/gateway/fcs-core-genericApiServices/v1&lt;path&gt;</span> with headers <span class="mono">Content-Type: application/json</span> and <span class="mono">x-gateway-apikey: &lt;key&gt;</span>.</li>' +
              '<li><b>Direct OpenShift Route (MEDD / internal):</b> <span class="mono">https://&lt;host&gt;/fcs-medd-generic-wss&lt;path&gt;</span> with <span class="mono">Content-Type: application/json</span>.</li>' +
            '</ul>' +
          '</div>' +
          '<div class="mw-subcard">' +
            '<h3>Common Response Envelope (<span class="mono">CommonResponseModel</span>)</h3>' +
            '<p class="mw-note" style="margin-top:0">All endpoints return <span class="mono">{ "code": 0, "msg": "ok", "result": ... }</span>.</p>' +
            '<div class="mw-code-grid">' +
              '<span><span class="mw-out out-ok mono">0</span> ok</span>' +
              '<span><span class="mw-out out-warn mono">900</span> SP Error</span>' +
              '<span><span class="mw-out out-warn mono">901</span> Servlet Error</span>' +
              '<span><span class="mw-out out-warn mono">910–914</span> Remote (PBRC/SOAP/IMM/OPAS/MEDD)</span>' +
              '<span><span class="mw-out out-warn mono">998</span> Token Error</span>' +
              '<span><span class="mw-out out-warn mono">999</span> Unexpected Exception</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>'
    );
  }

  function renderCatalogRows(filter) {
    return FULL_CATALOG.filter(function (row) {
      return filter === "all" || row.grp === filter;
    }).map(function (row) {
      var mCls = row.method === "GET" ? "mw-m-get" : "mw-m-post";
      var gCls = row.grp === "pms-chk" ? "tag-ok" : (row.grp === "pms-sfi" ? "tag-queue" : (row.grp === "medd" ? "tag-accent" : "tag-muted"));
      return (
        '<tr>' +
          '<td><span class="mw-tag ' + gCls + '">' + esc(row.grpLabel) + '</span></td>' +
          '<td><span class="mw-m-pill ' + mCls + '">' + esc(row.method) + '</span> <span class="mono">' + esc(row.path) + '</span></td>' +
          '<td>' + esc(row.purpose) + '</td>' +
          '<td class="mono">' + esc(row.keys) + '</td>' +
          '<td>' + esc(row.output) + '</td>' +
          '<td class="mono mw-small">' + esc(row.tables) + '</td>' +
        '</tr>'
      );
    }).join("");
  }

  function renderFullCatalogCard() {
    var filters = [
      ["all", "All APIs (" + FULL_CATALOG.length + ")"],
      ["pms-chk", "PMS · Clearance & Check (5)"],
      ["pms-sfi", "PMS · SFI Invoice Sync (10)"],
      ["medd", "MEDD · Delivery (8)"],
      ["other", "OPAS / PBRC / Health (8)"]
    ];
    var pills = filters.map(function (f) {
      var on = f[0] === catFilter ? " on" : "";
      return '<button type="button" class="mw-filter' + on + '" data-cat-filter="' + f[0] + '">' + esc(f[1]) + '</button>';
    }).join("");

    return (
      '<section class="mw-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">Complete fcs-medd-generic-wss API catalog</p>' +
            '<h2>All 31 endpoints — grouped by caller &amp; purpose</h2>' +
          '</div>' +
          '<span class="mw-pill">Context root: /fcs-medd-generic-wss</span>' +
        '</div>' +
        '<div class="mw-filters">' + pills + '</div>' +
        '<div class="mw-table-wrap">' +
          '<table class="plain mw-table mw-cat-table">' +
            '<thead><tr>' +
              '<th>Group</th>' +
              '<th>Method &amp; Path</th>' +
              '<th>Purpose</th>' +
              '<th>Key Inputs</th>' +
              '<th>Output</th>' +
              '<th>Oracle Tables / SP / Remote</th>' +
            '</tr></thead>' +
            '<tbody id="mw-ov-cat-body">' + renderCatalogRows(catFilter) + '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>'
    );
  }

  root.innerHTML =
    '<div class="mw-page mw-wrap">' +
      renderSummaryCard() +
      renderFullCatalogCard() +
    '</div>';

  root.addEventListener("click", function (e) {
    var cf = e.target.closest("[data-cat-filter]");
    if (cf) {
      catFilter = cf.getAttribute("data-cat-filter");
      root.querySelectorAll("[data-cat-filter]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-cat-filter") === catFilter);
      });
      var tb = document.getElementById("mw-ov-cat-body");
      if (tb) tb.innerHTML = renderCatalogRows(catFilter);
      return;
    }

    var jm = e.target.closest("[data-open-mod]");
    if (jm) {
      var targetMod = jm.getAttribute("data-open-mod");
      var navBtn = document.querySelector('.side [data-module="' + targetMod + '"]');
      if (navBtn) navBtn.click();
    }
  });
})();
