(function () {
  var root = document.getElementById("view-kiosk-asc");
  if (!root) return;

  var apis = [
    ["drugPaySearch", "POST /postAudit/drugPaySearch/{hospital}", "No", "Returns the waiver, the cash, and a cap offset. The kiosk uses the waiver and the cash. calcOffsetAmt is reference only."],
    ["checkDrugPayment", "POST /postAudit/checkDrugPayment/{hospital}", "No", "Checks the outstanding against the cash plus the cap offset. It does not create a receipt."],
    ["saveDrugPayment", "POST /postAudit/saveDrugPayment/{hospital}", "Yes", "Writes the waiver receipt and the OV receipt, and updates the ASC cap by the offset."]
  ];

  var ews = [
    ["drugPaySearch", "mswWaiverEnquiry", "OPAS waiver type is not A3, and the HKID, service date, EWS URL, and API key are present.", "OPAS waiver type is A3. The HTTP call is also skipped when the URL or key is not configured, the HKID is blank, or the service datetime is blank."],
    ["checkDrugPayment", "mswWaiverEnquiry", "Every check, when the HKID, service date, URL, and API key are present. An OPAS waiver type of A3 does not skip this.", "The URL or key is not configured, the HKID is blank, or the service datetime is blank."],
    ["saveDrugPayment", "mswWaiverEnquiry", "The pay flag is not F, or the offset is greater than 0. The HKID, service date, URL, and API key are present. An OPAS waiver type of A3 does not skip this.", "Pay flag F and the offset is 0 or blank. The same blank URL, key, HKID, or service date also skips the HTTP call."],
    ["saveDrugPayment", "updMswWaiverWaivedTotal", "After the enquiry, when the offset to write is greater than 0.", "There is no offset to write."]
  ];

  var searchIn = [
    ["0", "hospital_cde", "Original", "Hospital. The same hospital is also in the URL."],
    ["1", "search_key", "Original", "M searches by MOE order. This is the key the kiosk uses."],
    ["2", "moe_order_no", "Original", "MOE order number."]
  ];

  var searchOut = [
    ["ttl_charge_amt", "Original", "Full charge. The patient share is this amount times the OPAS percent, rounded to a dollar."],
    ["os_charge_amt", "Original", "Outstanding. Charge minus receipts already issued. The waiver is the outstanding minus the patient share that is still unpaid."],
    ["receipt_amt", "Original", "Issued receipt total. With waiver_amt it gives the cash already taken, including a kept OV."],
    ["waiver_amt", "Original", "Waiver already issued. existingCashAmt is receipt_amt minus this amount."],
    ["waiver_refno", "Original", "A value here means a waiver receipt is already issued. The search then does not calculate a new waiver."],
    ["waiver_percent", "Original", "Percent on the waiver already issued. The search leaves it and puts the OPAS percent in opas_waiver_percentage."],
    ["opas_pay_flag", "Original", "OPAS pay flag. Pay flag F does not calculate a waiver."],
    ["hkid", "Original", "Used for the MSW waiver enquiry. The search trims a leading space."],
    ["service_dtm", "Original", "Used for the MSW waiver enquiry."],
    ["opas_appt_seq", "Original", "Used to read the OPAS waiver percent and reference."],
    ["waiver_flg", "Original", "ASC sets it when no waiver receipt is already issued. Y when there is a percent or an A1 waiver. N for pay flag F, and for an A3 case whose percent is not above 0."],
    ["opas_waiver_percentage", "New for ASC", "OPAS percent. This is the share the patient pays. An OPAS waiver type of A3 skips the waiver and the cap offset."],
    ["msw_new_waiver_type", "New for ASC", "MSW waiver type from the enquiry. A3, or is_overspending_waiver Y, is an A3 case and can use the cap."],
    ["is_overspending_waiver", "New for ASC", "Y marks an A3 case even when the type text is not A3."],
    ["remaining_cap_amount", "New for ASC", "Cap still available. The offset cannot be larger than this."],
    ["existingCashAmt", "New for ASC", "Cash already issued. It counts toward the patient share, so a kept OV is not calculated again."],
    ["calcWaiverAmt", "New for ASC", "Waiver to send as waiver_amt. Outstanding minus the patient share that is still unpaid. 0 when a waiver receipt is already issued."],
    ["calcOffsetAmt", "New for ASC", "Reference only. The kiosk app does not use this value. When os_charge_amt minus calcWaiverAmt is greater than 0, the kiosk checks the A3 balance for that MOE and uses the latest balance as the offset. One calcOffsetAmt does not apply to every MOE when the patient has more than one drug."],
    ["calcPaymentAmt", "New for ASC", "Cash to send as payment_amt. Outstanding minus the waiver minus the offset."]
  ];

  var checkIn = [
    ["0", "fc_sys", "Original", "Calling system."],
    ["1", "fc_hosp", "Original", "Hospital of the shroff."],
    ["2", "fc_shroff", "Original", "Shroff. Blank is accepted."],
    ["3", "fc_user", "Original", "User. A blank user is rejected."],
    ["4", "fc_ws", "Original", "Workstation."],
    ["5", "hospital_cde", "Original", "Patient hospital. ASC uses it to read the outstanding."],
    ["6", "pi_key", "Original", "Patient key."],
    ["7", "hkid", "Original", "HKID. ASC uses it for the MSW waiver enquiry."],
    ["8", "case_no", "Original", "Case number."],
    ["9", "input_dtm", "Original", "Input datetime."],
    ["10", "service_dtm", "Original", "Service datetime. ASC uses it for the MSW waiver enquiry."],
    ["11", "moe_order_no", "Original", "MOE order. ASC uses it with the hospital to read the outstanding."],
    ["12", "pay_cde", "Original", "Pay code."],
    ["13", "opas_appt_seq", "Original", "OPAS appointment sequence."],
    ["14", "charge_amt", "Original", "Total charge. Kiosk sample name TtlChargeAmt. The check uses the outstanding, not this amount, once receipts are already issued."],
    ["15", "payment_means", "Original", "Payment means."],
    ["16", "payment_amt", "Original", "Cash for this call. Kiosk sample name OsChargeAmt. When the cash matches, ASC adds the cap offset to this value before the comparison."],
    ["17", "no_charge_cde", "Original", "No-charge code."],
    ["18", "waiver_amt", "Original", "Waiver for this call. Kiosk sample name WaiverAmt. ASC subtracts it from the outstanding before the offset."],
    ["19", "waiver_refno", "Original", "Waiver reference."],
    ["20", "drug_update", "Original", "Drug update flag."],
    ["21", "payment_flag", "Original", "Payment flag sent by the kiosk. The check does not change it."],
    ["22", "waiver_flag", "Original", "Waiver flag. The check counts the waiver only when this is not N."],
    ["23", "upd_dtm", "Original", "Update datetime."],
    ["24", "offset_amt", "New for ASC", "Optional extra value. The server removes it and does not pass it on. For an A3 case the server calculates the offset from the remaining cap. This value is added to the cash only when that calculation does not apply."]
  ];

  var pass = "Original. ASC does not read it.";
  var saveIn = [
    ["0", "fc_sys", "Original", "Calling system. Copied onto the ASC cap update."],
    ["1", "fc_hosp", "Original", "Hospital of the shroff. Copied onto the ASC cap update."],
    ["2", "fc_shroff", "Original", "Shroff. Blank is stored as stars. Copied onto the ASC cap update."],
    ["3", "fc_user", "Original", "User. Copied onto the ASC cap update."],
    ["4", "fc_ws", "Original", "Workstation. Copied onto the ASC cap update."],
    ["5", "hospital_cde", "Original", "Patient hospital. ASC uses it to read the outstanding and to update the cap."],
    ["6", "pi_key", "Original", pass],
    ["7", "hkid", "Original", "HKID. ASC uses it for the MSW waiver enquiry and the cap update."],
    ["8", "case_no", "Original", "Case number. Required for the cap update."],
    ["9", "input_dtm", "Original", pass],
    ["10", "service_dtm", "Original", "Service datetime. ASC uses it for the MSW waiver enquiry and the cap update."],
    ["11", "moe_order_no", "Original", "MOE order. ASC uses it to read the outstanding."],
    ["12", "pay_cde", "Original", pass],
    ["13", "opas_appt_seq", "Original", "OPAS appointment sequence. ASC uses it to read the OPAS waiver."],
    ["14", "opas_pay_cde", "Original", pass],
    ["15", "opas_payment_dtm", "Original", pass],
    ["16", "eis_service", "Original", pass],
    ["17", "eis_spec", "Original", pass],
    ["18", "eis_sub_spec", "Original", pass],
    ["19", "opas_spec", "Original", pass],
    ["20", "opas_unit", "Original", pass],
    ["21", "slot_datetime", "Original", pass],
    ["22", "opas_pay_flag", "Original", "Pay flag F forces payment_flag Y, waiver_flag N, and waiver_amt 0."],
    ["23", "tot_chargeable", "Original", pass],
    ["24", "charge_amt", "Original", "Total charge. The cash must equal the outstanding minus the waiver minus the offset."],
    ["25", "remarks", "Original", pass],
    ["26", "payment_means", "Original", pass],
    ["27", "payment_amt", "Original", "Cash for this call. Send calcPaymentAmt. 0 means no cash receipt."],
    ["28", "no_charge_cde", "Original", pass],
    ["29", "waiver_amt", "Original", "Waiver for this call. Send calcWaiverAmt. Greater than 0 writes the waiver receipt."],
    ["30", "waiver_refno", "Original", "Waiver reference stored on the waiver receipt."],
    ["31", "waiver_issue_by", "Original", pass],
    ["32", "waiver_eff_dte", "Original", pass],
    ["33", "waiver_exp_dte", "Original", pass],
    ["34", "waiver_pct", "Original", "OPAS percent. 0 or 100 cannot be saved with a waiver amount on an A3 case."],
    ["35", "drug_update", "Original", pass],
    ["36", "payment_flag", "Original", "ASC sets Y when the waiver is greater than 0 and the cash is 0, so the waiver receipt is written. ASC sets N when the cash and the waiver are both 0 and an offset covers the remainder, so no zero cash receipt is written."],
    ["37", "waiver_flag", "Original", "Waiver flag. Pay flag F sets it to N."],
    ["38", "upd_dtm", "Original", pass],
    ["39", "new_service_dtm", "Original", pass],
    ["40", "term_id", "Original", pass],
    ["41", "card_no", "Original", pass],
    ["42", "remain_bal", "Original", "Card balance field. When the offset is greater than 0, ASC replaces this value with the offset before the receipt is written."],
    ["43", "tx_add_info", "Original", pass],
    ["44", "last_add_mean", "Original", pass],
    ["45", "last_add_date", "Original", pass],
    ["46", "entry_mode", "Original", pass],
    ["47", "card_type", "Original", pass],
    ["48", "card_holder", "Original", pass],
    ["49", "card_expiry", "Original", pass],
    ["50", "merchant_id", "Original", pass],
    ["51", "app_code", "Original", pass],
    ["52", "batch_no", "Original", pass],
    ["53", "reference_no", "Original", pass],
    ["54", "trace", "Original", pass],
    ["55", "aid", "Original", pass],
    ["56", "tc", "Original", pass],
    ["57", "approval", "Original", pass],
    ["58", "cmd", "Original", pass],
    ["59", "offset_amt", "New for ASC", "Cap offset for this MOE. The kiosk sends the amount from its own A3 balance check, not calcOffsetAmt. Missing or blank is 0. The server removes it from the list, copies a positive amount into remain_bal, writes the OV for that amount, and updates the ASC cap."]
  ];

  root.innerHTML =
    '<div class="charge-read">' +
    "<h2>ASC-related kiosk APIs</h2>" +
    "<p>The body of check and save is a JSON list in the position order below. drugPaySearch takes a short list and returns named fields. PayHA has the same three calls, with Payha on the check and save names.</p>" +
    table(["API", "Path", "Writes a receipt", "What ASC uses it for"], apis, [0]) +
    "<h2>EWS</h2>" +
    "<p>EWS is the MSW waiver service. The enquiry is POST {eligibilityCheckServicesUrl}/msw/mswWaiverEnquiry. The cap update is POST {eligibilityCheckServicesUrl}/msw/updMswWaiverWaivedTotal. A skipped enquiry returns a blank type, overspending N, and a cap of 0.</p>" +
    table(["API", "EWS call", "Calls EWS", "Does not call EWS"], ews, [0]) +
    "<h2>drugPaySearch input</h2>" +
    fieldTable(searchIn) +
    "<h2>drugPaySearch response fields</h2>" +
    "<p>The first rows are existing columns. The rows marked new are added by the kiosk service.</p>" +
    table(["Field", "ASC or original", "Usage"], searchOut, []) +
    "<h2>checkDrugPayment input</h2>" +
    "<p>Positions 0 to 23 are the existing check list. Position 24 is optional and is removed before the check runs.</p>" +
    fieldTable(checkIn) +
    "<h2>saveDrugPayment input</h2>" +
    "<p>Positions 0 to 58 are the existing save list. Position 59 is removed before the receipt is written. The waiver type used for the cap comes from the MSW enquiry, not from this list.</p>" +
    fieldTable(saveIn) +
    '<p class="src">Source: KioskWebService drug pay search, check, and save. Amounts follow the charge, with issued cash counted toward the patient share.</p>' +
    "</div>";

  function fieldTable(rows) {
    return table(["Position", "Field", "ASC or original", "Usage"], rows, [0]);
  }

  function table(heads, rows, mono) {
    var html = '<table class="asc-fields"><thead><tr>';
    heads.forEach(function (head) { html += "<th>" + esc(head) + "</th>"; });
    html += "</tr></thead><tbody>";
    rows.forEach(function (row) {
      html += "<tr>";
      row.forEach(function (cell, i) {
        var cls = mono.indexOf(i) >= 0 ? "pos" : "";
        if (cell === "New for ASC") cls = "asc";
        html += "<td" + (cls ? ' class="' + cls + '"' : "") + ">" + esc(cell) + "</td>";
      });
      html += "</tr>";
    });
    return html + "</tbody></table>";
  }

  function esc(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
})();
