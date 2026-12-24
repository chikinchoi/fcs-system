(function () {
  var root = document.getElementById("view-medd-wss-api");
  if (!root) return;

  var SVG_DEFS =
    '<defs>' +
      '<marker id="mw-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />' +
      '</marker>' +
    '</defs>';

  var state = {
    patHosp: "VH",
    moeRaw: "230003286",
    apptSeq: "12345678",
    sfiInv: "IVH 26100000001",
    searchVal: "Z123456789",
    activeApi: "checkClearanceTicketing"
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sqlEsc(s) {
    return String(s == null ? "" : s).replace(/'/g, "''");
  }

  function highlightSql(sql) {
    return String(sql).split("\n").map(function (line) {
      var escLine = esc(line);
      var cmIdx = line.indexOf("--");
      if (cmIdx === 0 || line.trim().indexOf("--") === 0) {
        return '<span class="cm">' + escLine + "</span>";
      }
      var codePart = line;
      var commentPart = "";
      if (cmIdx > 0 && line.slice(0, cmIdx).split("'").length % 2 === 1) {
        codePart = line.slice(0, cmIdx);
        commentPart = '<span class="cm">' + esc(line.slice(cmIdx)) + "</span>";
      }
      var parts = esc(codePart).split(/('(?:''|[^'])*')/g);
      var out = parts.map(function (part, i) {
        if (i % 2 === 1) return '<span class="str">' + part + "</span>";
        return part.replace(
          /\b(SELECT|DISTINCT|FROM|WHERE|AND|OR|LEFT|INNER|JOIN|ON|IN|NOT|IS|NULL|ORDER|BY|DESC|ASC|AS|CASE|WHEN|THEN|ELSE|END|COUNT|SUM|NVL|UPPER|TRIM|LTRIM|RTRIM|SUBSTR|TO_CHAR|TO_NUMBER|SYSTIMESTAMP|SYSDATE|FETCH|FIRST|ROWS|ROW|ONLY|GROUP|HAVING)\b/g,
          '<span class="kw">$1</span>'
        );
      }).join("");
      return out + commentPart;
    }).join("\n");
  }

  function svgBox(x, y, w, h, cls, lines) {
    var cx = x + w / 2;
    var startY = y + (h - (lines.length - 1) * 14.5) / 2 + 4;
    var texts = lines.map(function (ln, idx) {
      var tcls = idx === 0 ? "ntitle" : "nsub";
      return '<text class="' + tcls + '" x="' + cx + '" y="' + (startY + idx * 14.5) + '" text-anchor="middle">' + esc(ln) + "</text>";
    }).join("");
    return '<g class="node ' + cls + '"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="9" />' + texts + "</g>";
  }

  function svgEdge(d, cls, label, lx, ly, anchor) {
    var out = '<path class="edge ' + (cls || "") + '" d="' + d + '" marker-end="url(#mw-arr)" />';
    if (label) {
      out += '<text class="elabel" x="' + lx + '" y="' + ly + '" text-anchor="' + (anchor || "middle") + '">' + esc(label) + "</text>";
    }
    return out;
  }

  function retLine(cls, code, text) {
    return '<div class="mw-ret-line"><span class="mw-out ' + cls + ' mono">' + esc(code) + '</span> ' + esc(text) + "</div>";
  }

  function parseMoe(raw) {
    var v = String(raw || "").trim();
    if (!v) return { raw: "", stored: "230003286", valid: false, refill: false, stripped: false, msg: "Blank — using placeholder 230003286 in SQL" };
    if (!/^[0-9]+$/.test(v)) return { raw: v, stored: "230003286", valid: false, refill: false, stripped: false, msg: "Digits only (non-digits fail deserialization / errCde -102)" };
    var refill = v.charAt(0) === "1";
    var len = v.length;
    if (refill) {
      if (len === 10) return { raw: v, stored: v, valid: true, refill: true, stripped: false, msg: "Refill (10 digits, refill=Y) → DB moe_order_no = " + v };
      if (len === 11) return { raw: v, stored: v.slice(0, 10), valid: true, refill: true, stripped: true, msg: "Refill w/ check digit (11 digits, refill=Y) → stripped to " + v.slice(0, 10) };
      return { raw: v, stored: v, valid: false, refill: true, stripped: false, msg: "Starts with 1 (refill): must be 10 or 11 digits (checkDrugPaymentTicketing returns -101)" };
    }
    if (len === 9) return { raw: v, stored: v, valid: true, refill: false, stripped: false, msg: "Standard MOE (9 digits, refill=N) → DB moe_order_no = " + v };
    if (len === 10) return { raw: v, stored: v.slice(0, 9), valid: true, refill: false, stripped: true, msg: "Standard MOE w/ check digit (10 digits, refill=N) → stripped to " + v.slice(0, 9) };
    return { raw: v, stored: v, valid: false, refill: false, stripped: false, msg: "Standard MOE: must be 9 or 10 digits (checkDrugPaymentTicketing returns -101)" };
  }

  function parseSfi(raw) {
    var v = String(raw || "");
    var ok = /^I[A-Z][A-Z][ A-Z][0-9]{11}$/.test(v);
    var dispHosp = v.length >= 4 ? v.slice(1, 4).trim() : "VH";
    var yearStr = v.length >= 6 ? v.slice(4, 6) : "26";
    var invNoStr = v.length >= 15 ? v.slice(6, 15) : "100000001";
    var yearNum = /^[0-9]{2}$/.test(yearStr) ? Number(yearStr) : 26;
    var invNum = /^[0-9]{9}$/.test(invNoStr) ? Number(invNoStr) : 100000001;
    return {
      raw: v,
      valid: ok,
      dispHosp: dispHosp || "VH",
      year: yearNum,
      invNo: invNum,
      msg: ok
        ? "Valid 15-char SFI → disp_hosp='" + dispHosp + "', sfi_inv_year=" + yearNum + ", sfi_inv_no=" + invNum
        : "Format mismatch! Must be 15 chars: I + 3-char space-padded hosp (e.g. 'VH ') + 2-digit year + 9-digit inv no"
    };
  }

  function ctx() {
    var h = (state.patHosp || "VH").trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || "VH";
    var moe = parseMoe(state.moeRaw);
    var appt = String(state.apptSeq || "").trim().replace(/[^0-9]/g, "") || "12345678";
    var sfi = parseSfi(state.sfiInv);
    var sv = String(state.searchVal || "").trim() || "Z123456789";
    return { hosp: h, moe: moe, appt: appt, sfi: sfi, searchVal: sv };
  }

  // ---------- 1. OVERVIEW DECISION SVG (ORACLE-ONLY) ----------
  function renderOverviewSvg() {
    return (
      '<svg class="mw-svg" viewBox="0 0 1080 330" role="img" aria-label="PMS API selector flowchart">' +
        SVG_DEFS +
        '<rect class="lane-bg" x="8" y="8" width="1064" height="314" rx="12" />' +
        '<text class="lane-title t-accent" x="24" y="31">WHICH PMS CHECK API SHOULD PMS CALL? · DECISION GUIDE (ORACLE FCS)</text>' +

        svgBox(20, 126, 148, 68, "n-accent", ["PMS needs to check", "FCS payment /", "clearance status"]) +
        svgBox(206, 68, 166, 62, "n-decision", ["Standard Drug (MOE)", "fc_drug_charging /", "fc_case_services"]) +
        svgBox(206, 200, 166, 62, "n-opas", ["Self-Financed (SFI)", "fc_sfi_charging /", "new_sfi_invoice"]) +

        svgBox(476, 42, 232, 54, "n-ok", ["POST /checkClearanceTicketing", "Cleared? → Y = Cleared, N = Not"]) +
        svgBox(476, 108, 232, 56, "n-warn", ["POST /checkDrugPaymentTicketing", "Payable? → Y = Needs Pay, N = Skip"]) +
        svgBox(476, 176, 232, 54, "n-accent", ["POST /checkDrugClearanceByPms", "Dispense? → 2=Cleared, 1=Not, 0=Nil"]) +

        svgBox(476, 242, 232, 56, "n-opas", ["POST /checkSfiClearanceByPms", "or /checkDowntimeReceiptNo"]) +

        svgBox(758, 52, 298, 104, "n-muted", [
          "Key Input Rules",
          "• MOE: 9–10 digits (check digit stripped)",
          "• Refill (starts w/ 1): 10–11 digits",
          "• SFI: 15 chars, space-pad 2-char hosp",
          "• SFI maps disp_hosp → opas_hosp"
        ]) +
        svgBox(758, 176, 298, 118, "n-decision", [
          "APIM Gateway & Envelope",
          '{ "code": 0, "msg": "ok", "result": ... }',
          "Header: Content-Type: application/json",
          "Header: x-gateway-apikey: <key>",
          "Base:   .../v1/fcs/pms/<endpoint>"
        ]) +

        svgEdge("M 168 148 L 186 148 L 186 99 L 204 99", "e-accent", "MOE", 186, 89) +
        svgEdge("M 168 172 L 186 172 L 186 231 L 204 231", "e-queue", "SFI", 186, 250) +

        svgEdge("M 372 84 L 400 84 L 400 69 L 474 69", "e-ok", "Ticketing", 408, 62, "start") +
        svgEdge("M 372 99 L 400 99 L 400 136 L 474 136", "e-warn", "Scan&Pay", 408, 129, "start") +
        svgEdge("M 372 114 L 400 114 L 400 203 L 474 203", "e-accent", "Dispense", 408, 196, "start") +
        svgEdge("M 372 231 L 400 231 L 400 270 L 474 270", "e-queue", "SFI / DT", 408, 263, "start") +

        svgEdge("M 708 104 L 756 104", "e-muted") +
        svgEdge("M 708 234 L 756 234", "e-muted") +
      "</svg>"
    );
  }

  // ---------- 2. DEEP-DIVE DEFINITIONS FOR THE 5 PMS CHECK APIS ----------
  var PMS_APIS = [
    {
      id: "checkClearanceTicketing",
      tab: "1 · checkClearanceTicketing",
      badge: "Ticket: Cleared? (Y/N)",
      badgeCls: "tag-ok",
      method: "POST",
      path: "/fcs/pms/checkClearanceTicketing",
      javaEntry: "PmsServlet.checkClearanceTicketing → FcsChkClearMoePmsController",
      summary: "Used by PMS / Ticketing to check whether an MOE drug order is already cleared with zero outstanding balance (charge_amt - receipt_amt <= 0) or exempted by OPAS pay flag.",
      tellPms: [
        "Pass patHospcode (OPAS patient hospital code, e.g. VH) and moeOrdNo (9-digit MOE, 10-digit MOE with check digit, 10-digit refill starting with 1, or 11-digit refill with check digit).",
        "Read result.out_result: \"Y\" means CLEARED (no payment needed), \"N\" means NOT CLEARED (or not yet in fc_drug_charging).",
        "Check digit is stripped automatically by MoeOrderNoDeserializer before DB lookup.",
        "Partial payment still returns \"N\" because it checks charge_amt - receipt_amt <= 0 (unlike checkDrugClearanceByPms)."
      ],
      reqJson: function (c) {
        return JSON.stringify({
          patHospcode: c.hosp,
          moeOrdNo: Number(c.moe.raw) || 230003286,
          opasApptSeq: null
        }, null, 2);
      },
      resJson: function () {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: {
            out_result: "Y"
          }
        }, null, 2);
      },
      returns: [
        ["result.out_result = \"Y\"", "out-ok", "Cleared — outstanding (charge_amt - receipt_amt) <= 0, OR charge_amt = 0 (not UNCOLLECTED DRUG), OR OPAS live payFlag in (X, N, O, P)."],
        ["result.out_result = \"N\"", "out-warn", "Not cleared — order not found in fc_drug_charging (status_cde <> 'CC'), OR outstanding > 0 and OPAS check did not exempt it."],
        ["code = 999", "out-warn", "Unexpected Exception (e.g. invalid non-numeric moeOrdNo or DB error)."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1060 320" role="img" aria-label="checkClearanceTicketing flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1044" height="304" rx="12" />' +
            '<text class="lane-title t-write" x="24" y="31">FLOW · POST /fcs/pms/checkClearanceTicketing (FcsChkClearMoePmsController)</text>' +

            svgBox(22, 54, 178, 66, "n-accent", ["1. Active MOE row?", "fc_drug_charging", "status_cde <> 'CC'"]) +
            svgBox(22, 206, 178, 60, "n-warn", ["Return out_result = \"N\"", "Exits immediately", "(No OPAS check)"]) +

            svgBox(244, 54, 204, 66, "n-decision", ["2. Latest O/S balance", "charge_amt - receipt_amt", "ORDER BY service_dtm DESC"]) +
            svgBox(498, 44, 178, 56, "n-ok", ["Return out_result = \"Y\"", "Fully paid / O/S <= 0"]) +

            svgBox(244, 162, 204, 68, "n-decision", ["3. Any $0 charge row?", "fc_case_services.charge_amt=0", "remarks <> 'UNCOLLECTED DRUG'"]) +
            svgBox(498, 132, 178, 54, "n-ok", ["Return out_result = \"Y\"", "$0 charge cleared"]) +

            svgBox(498, 212, 216, 76, "n-opas", ["4. OPAS Double-Check", "fc_sys_tbl PMSDCC != N (future)", "& med_profile_charge_hdr", "opas_pay_code='NYA', status='O'"]) +

            svgBox(774, 128, 256, 68, "n-ok", ["Return out_result = \"Y\"", "OPAS getFcsAppointment payFlag", "in ('X', 'N', 'O', 'P')"]) +
            svgBox(774, 224, 256, 64, "n-warn", ["Return out_result = \"N\"", "Otherwise (payFlag Y / err /", "no NYA hdr / PMSDCC disabled)"]) +

            svgEdge("M 111 120 L 111 204", "e-warn", "NO (0 rows)", 118, 165, "start") +
            svgEdge("M 200 87 L 242 87", "e-accent", "YES", 221, 79) +
            svgEdge("M 448 72 L 496 72", "e-ok", "<= 0", 472, 64) +
            svgEdge("M 346 120 L 346 160", "e-warn", "> 0", 354, 144, "start") +
            svgEdge("M 448 164 L 496 159", "e-ok", "YES", 472, 152) +
            svgEdge("M 448 206 L 474 206 L 474 250 L 496 250", "e-queue", "NO", 472, 238) +
            svgEdge("M 714 230 L 744 230 L 744 162 L 772 162", "e-ok", "X/N/O/P", 744, 150) +
            svgEdge("M 714 256 L 772 256", "e-warn", "Else", 743, 248) +
          "</svg>"
        );
      },
      sqls: function (c) {
        var h = sqlEsc(c.hosp);
        var m = c.moe.stored;
        return [
          {
            badge: 'out_result = "Y"',
            badgeCls: "out-ok",
            title: "Find Paid Record (O/S <= 0)",
            desc: "Active MOE order where charge_amt > 0 and (charge_amt - receipt_amt) <= 0. Copy moe_order_no into the request.",
            sql:
              "-- Returns out_result = 'Y' (Cleared: fully paid, O/S <= 0)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, c.pay_cde,\n" +
              "       c.charge_amt, c.receipt_amt, (c.charge_amt - c.receipt_amt) AS os_amt\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.status_cde  <> 'CC'\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND c.charge_amt   > 0\n" +
              "  AND (c.charge_amt - c.receipt_amt) <= 0\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: 'out_result = "Y"',
            badgeCls: "out-ok",
            title: "Find $0 Charge Record (No Receipt Needed)",
            desc: "Active MOE order with charge_amt = 0 and remarks not 'UNCOLLECTED DRUG'.",
            sql:
              "-- Returns out_result = 'Y' (Cleared: $0 charge)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, c.pay_cde, c.charge_amt, c.receipt_amt, c.remarks\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.status_cde  <> 'CC'\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND c.charge_amt   = 0\n" +
              "  AND (c.remarks IS NULL OR c.remarks <> 'UNCOLLECTED DRUG')\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: 'out_result = "N"',
            badgeCls: "out-warn",
            title: "Find Unpaid / Partial-Paid Record (O/S > 0, No OPAS NYA Override)",
            desc: "Active MOE order with outstanding balance > 0 and no NYA header that could trigger OPAS override. Partial payments (receipt_amt > 0) also return N here!",
            sql:
              "-- Returns out_result = 'N' (Not cleared: O/S > 0)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, c.pay_cde,\n" +
              "       c.charge_amt, c.receipt_amt, (c.charge_amt - c.receipt_amt) AS os_amt,\n" +
              "       CASE WHEN c.receipt_amt > 0 THEN 'PARTIAL_PAID' ELSE 'UNPAID' END AS pay_state\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.status_cde  <> 'CC'\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND (c.charge_amt - c.receipt_amt) > 0\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM med_profile_charge_hdr hdr\n" +
              "         WHERE hdr.pat_hospcode  = d.hospital_cde\n" +
              "           AND hdr.moe_ord_no    = d.moe_order_no\n" +
              "           AND hdr.opas_pay_code = 'NYA'\n" +
              "           AND hdr.ord_status    = 'O'\n" +
              "           AND hdr.opas_appt_seq > 0)\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: 'out_result = "N"',
            badgeCls: "out-warn",
            title: "Find Cancelled / Missing Record (Exits at Step 1)",
            desc: "Orders where all fc_drug_charging rows are status_cde = 'CC' (or pass any non-existent 9-digit MOE like 299999999).",
            sql:
              "-- Returns out_result = 'N' (Step 1 exit: only CC rows, no active row)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, d.status_cde\n" +
              "FROM fc_drug_charging d\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.status_cde   = 'CC'\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_drug_charging a\n" +
              "         WHERE a.hospital_cde = d.hospital_cde\n" +
              "           AND a.moe_order_no = d.moe_order_no\n" +
              "           AND a.status_cde  <> 'CC')\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "OPAS Fallback (Y / N)",
            badgeCls: "out-queue",
            title: "Find OPAS Double-Check Candidate (Unpaid + NYA Header)",
            desc: "Triggers live OPAS getFcsAppointment(hospital, opas_appt_seq). Returns 'Y' if live OPAS payFlag is X/N/O/P, else 'N' (unless PMSDCC='N' disables it).",
            sql:
              "-- Triggers Step 4 live OPAS double-check\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       hdr.opas_appt_seq, hdr.opas_pay_code, hdr.opas_pay_flag, hdr.ord_status,\n" +
              "       c.charge_amt, c.receipt_amt\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "JOIN med_profile_charge_hdr hdr\n" +
              "  ON hdr.pat_hospcode = d.hospital_cde AND hdr.moe_ord_no = d.moe_order_no\n" +
              "WHERE d.hospital_cde  = '" + h + "'\n" +
              "  AND d.service_dtm  >= SYSDATE - 60\n" +
              "  AND d.status_cde   <> 'CC'\n" +
              "  AND (c.charge_amt - c.receipt_amt) > 0\n" +
              "  AND hdr.opas_pay_code = 'NYA'\n" +
              "  AND hdr.ord_status    = 'O'\n" +
              "  AND hdr.opas_appt_seq > 0\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          }
        ];
      },
      diagSql: function (c) {
        var h = sqlEsc(c.hosp);
        var m = c.moe.stored;
        return (
          "-- Diagnose specific MOE order (" + h + " / " + m + ")\n" +
          "SELECT d.hospital_cde, d.moe_order_no, d.case_no, d.service_dtm,\n" +
          "       d.status_cde AS drug_status, c.pay_cde, c.charge_amt, c.receipt_amt,\n" +
          "       (c.charge_amt - c.receipt_amt) AS os_amt, c.remarks\n" +
          "FROM fc_drug_charging d\n" +
          "JOIN fc_case_services c\n" +
          "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
          "WHERE d.hospital_cde = '" + h + "' AND d.moe_order_no = " + m + "\n" +
          "ORDER BY d.service_dtm DESC;"
        );
      },
      watchouts: [
        "Input opasApptSeq is ignored: FcsChkClearMoePmsController always fetches opas_appt_seq from med_profile_charge_hdr instead of using the request field.",
        "If the MOE order is NOT yet in fc_drug_charging (or all rows are status_cde = 'CC'), it returns \"N\" immediately without calling OPAS.",
        "Partial payment returns \"N\" here (because charge_amt - receipt_amt > 0), whereas checkDrugClearanceByPms returns 2 as soon as any active debit receipt exists."
      ]
    },
    {
      id: "checkDrugClearanceByPms",
      tab: "2 · checkDrugClearanceByPms",
      badge: "Dispense: Cleared? (2/1/0)",
      badgeCls: "tag-accent",
      method: "POST",
      path: "/fcs/pms/checkDrugClearanceByPms",
      javaEntry: "PmsServlet.checkDrugClearanceByPms → FcsPSCheckClearanceController (MOE) or SP FCS.fcs_p_s_chk_clear_attn (OPAS)",
      summary: "Used by PMS during dispensing to check whether an MOE drug order OR an OPAS attendance (when moeOrdNo is null/0) is cleared in FCS.",
      tellPms: [
        "Supports TWO lookup modes: (1) Send patHospcode + moeOrdNo (> 0) for MOE order clearance; OR (2) Send patHospcode + opasApptSeq (> 0) with moeOrdNo null/0 for attendance-based clearance.",
        "If both moeOrdNo and opasApptSeq are sent (> 0), moeOrdNo takes priority.",
        "Read result.code: 2 = Cleared, 1 = Not Cleared, 0 = Both inputs missing/null.",
        "Unlike checkClearanceTicketing, MOE mode returns 2 if ANY active debit receipt (fc_receipts.status_cde='IS', cr_dr='D') exists — even for partial payment!"
      ],
      reqJson: function (c) {
        return JSON.stringify({
          patHospcode: c.hosp,
          moeOrdNo: Number(c.moe.raw) || 230003286,
          opasApptSeq: null
        }, null, 2);
      },
      resJson: function () {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: {
            code: 2
          }
        }, null, 2);
      },
      returns: [
        ["result.code = 2", "out-ok", "Cleared — active debit receipt exists (IS + D), OR charge_amt = 0 (not UNCOLLECTED DRUG), OR OPAS payFlag exempt (MOE mode), OR fc_opas_attn exists with no single unpaid charge (Attn mode)."],
        ["result.code = 1", "out-warn", "Not Cleared — unpaid / not found in FCS and not exempted by OPAS."],
        ["result.code = 0", "out-queue", "No key provided — both moeOrdNo and opasApptSeq are null (or <= 0)."],
        ["result.code = -1", "out-warn", "Unhandled default / SP error state."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1100 364" role="img" aria-label="checkDrugClearanceByPms flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1084" height="348" rx="12" />' +
            '<text class="lane-title t-accent" x="24" y="31">FLOW · POST /fcs/pms/checkDrugClearanceByPms (TWO MODES)</text>' +

            svgBox(20, 134, 148, 74, "n-decision", ["Input Check", "moeOrdNo > 0?", "else apptSeq > 0?"]) +
            svgBox(20, 268, 148, 54, "n-muted", ["Both null / <= 0", "Return code = 0"]) +

            svgBox(262, 46, 196, 62, "n-accent", ["MOE Mode · Step 1", "fc_drug_charging ⋈ fc_receipts", "status_cde='IS' & cr_dr='D'"]) +
            svgBox(500, 46, 200, 62, "n-decision", ["MOE Mode · Step 2", "fc_drug_charging ⋈ fc_case_services", "charge_amt=0 (not UNCOLLECTED)"]) +
            svgBox(764, 46, 312, 68, "n-opas", ["MOE Mode · Step 3 (if still 1)", "fc_sys_tbl PMSDCC != N → med_profile_charge_hdr", "(NYA, O) → OPAS payFlag → code = 2 else 1"]) +

            svgBox(262, 212, 196, 64, "n-opas", ["Attn Mode (SP) · Step 1", "fc_opas_attn ⋈ fc_receipts", "appt_seq, status='IS', cr_dr='D'"]) +
            svgBox(500, 212, 200, 68, "n-decision", ["Attn Mode · Step 2", "fc_opas_attn ⋈ fc_case_services", "charge_amt>0 & receipt_amt=0", "(count = 1 → code = 1)"]) +
            svgBox(764, 212, 312, 68, "n-decision", ["Attn Mode · Step 3", "fc_opas_attn row exists for appt_seq?", "YES (>= 1) → code = 2", "NO (0 rows) → code = 1"]) +

            svgBox(500, 130, 200, 46, "n-ok", ["Return code = 2 (Cleared)"]) +

            svgEdge("M 94 208 L 94 266", "e-muted", "Neither", 102, 240, "start") +
            svgEdge("M 168 152 L 188 152 L 188 77 L 260 77", "e-accent", "MOE > 0", 196, 68, "start") +
            svgEdge("M 168 188 L 188 188 L 188 244 L 260 244", "e-queue", "Appt > 0", 196, 235, "start") +

            svgEdge("M 458 77 L 498 77", "e-warn", "0", 478, 69) +
            svgEdge("M 360 108 L 360 148 L 498 148", "e-ok", "> 0 (Receipt)", 429, 140) +
            svgEdge("M 600 108 L 600 128", "e-ok", "> 0", 614, 121) +
            svgEdge("M 700 77 L 762 77", "e-queue", "0 → 1", 731, 69) +

            svgEdge("M 360 212 L 360 162 L 498 162", "e-ok", ">= 1 (Receipt)", 429, 178) +
            svgEdge("M 458 244 L 498 244", "e-warn", "0", 478, 236) +
            svgEdge("M 700 244 L 762 244", "e-accent", "cnt != 1", 731, 236) +

            '<text class="elabel" x="262" y="324" text-anchor="start">Logs to pms_access_log: MOE mode logs EVERY call (chk_type M/m); Attn SP logs only when duration >= 2s (chk_type A).</text>' +
          "</svg>"
        );
      },
      sqls: function (c) {
        var h = sqlEsc(c.hosp);
        return [
          {
            badge: "code = 2 (MOE · Receipt)",
            badgeCls: "out-ok",
            title: "Find MOE Record With Active Debit Receipt (Full or Partial Payment)",
            desc: "Any active debit receipt (status_cde='IS', cr_dr='D') returns code = 2 — even if partial payment leaves charge_amt > receipt_amt.",
            sql:
              "-- Returns code = 2 (MOE mode: Step 1 active debit receipt found)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, r.receipt_no, r.receipt_type, r.receipt_amt,\n" +
              "       c.charge_amt, c.receipt_amt AS total_rcpt_amt,\n" +
              "       CASE WHEN c.charge_amt > c.receipt_amt THEN 'PARTIAL (still code=2!)' ELSE 'FULL' END AS pay_type\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_receipts r\n" +
              "  ON r.hospital_cde = d.hospital_cde AND r.case_no = d.case_no AND r.service_dtm = d.service_dtm\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND r.status_cde   = 'IS'\n" +
              "  AND r.cr_dr        = 'D'\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "code = 2 (MOE · $0)",
            badgeCls: "out-ok",
            title: "Find MOE Record With $0 Charge (No Receipt Needed)",
            desc: "No active debit receipt, but fc_case_services.charge_amt = 0 and remarks not 'UNCOLLECTED DRUG' (Step 2 clears it).",
            sql:
              "-- Returns code = 2 (MOE mode: Step 2 $0 charge)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, c.charge_amt, c.receipt_amt, c.remarks\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND c.charge_amt   = 0\n" +
              "  AND (c.remarks IS NULL OR c.remarks <> 'UNCOLLECTED DRUG')\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_receipts r\n" +
              "         WHERE r.hospital_cde = d.hospital_cde AND r.case_no = d.case_no\n" +
              "           AND r.service_dtm  = d.service_dtm  AND r.status_cde = 'IS' AND r.cr_dr = 'D')\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "code = 1 (MOE · Unpaid)",
            badgeCls: "out-warn",
            title: "Find MOE Record That Is NOT Cleared (Unpaid, No Receipt, No NYA Override)",
            desc: "Charge > 0, no active debit receipt, and no NYA OPAS header. Copy moeOrdNo with opasApptSeq = null.",
            sql:
              "-- Returns code = 1 (MOE mode: Not cleared)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, c.charge_amt, c.receipt_amt\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND c.charge_amt   > 0\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_receipts r\n" +
              "         WHERE r.hospital_cde = d.hospital_cde AND r.case_no = d.case_no\n" +
              "           AND r.service_dtm  = d.service_dtm  AND r.status_cde = 'IS' AND r.cr_dr = 'D')\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM med_profile_charge_hdr hdr\n" +
              "         WHERE hdr.pat_hospcode = d.hospital_cde AND hdr.moe_ord_no = d.moe_order_no\n" +
              "           AND NVL(hdr.opas_pay_code, '') = 'NYA' AND hdr.ord_status = 'O' AND hdr.opas_appt_seq > 0)\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "code = 2 vs 1 (Attn Mode)",
            badgeCls: "out-queue",
            title: "Find OPAS Attendance Records (Send moeOrdNo: null, opasApptSeq: <appt_seq>)",
            desc: "Use Query A for code = 2 (cleared attendance) and Query B for code = 1 (unpaid attendance). For code = 0, send moeOrdNo: null and opasApptSeq: null.",
            sql:
              "-- Query A: Returns code = 2 (Attn mode: active debit receipt exists)\n" +
              "SELECT a.hospital_cde AS patHospcode, a.appt_seq AS opasApptSeq,\n" +
              "       a.case_no, a.service_dtm, r.receipt_no, r.receipt_type\n" +
              "FROM fc_opas_attn a\n" +
              "JOIN fc_receipts r\n" +
              "  ON r.hospital_cde = a.hospital_cde AND r.case_no = a.case_no AND r.service_dtm = a.service_dtm\n" +
              "WHERE a.hospital_cde = '" + h + "'\n" +
              "  AND a.service_dtm >= SYSDATE - 30\n" +
              "  AND a.appt_seq     > 0\n" +
              "  AND r.status_cde   = 'IS' AND r.cr_dr = 'D'\n" +
              "ORDER BY a.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;\n\n" +
              "-- Query B: Returns code = 1 (Attn mode: unpaid single charge, no active debit receipt)\n" +
              "SELECT a.hospital_cde AS patHospcode, a.appt_seq AS opasApptSeq,\n" +
              "       a.case_no, a.service_dtm, c.charge_amt, c.receipt_amt\n" +
              "FROM fc_opas_attn a\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = a.hospital_cde AND c.case_no = a.case_no AND c.service_dtm = a.service_dtm\n" +
              "WHERE a.hospital_cde = '" + h + "'\n" +
              "  AND a.service_dtm >= SYSDATE - 30\n" +
              "  AND a.appt_seq     > 0\n" +
              "  AND c.charge_amt   > 0 AND c.receipt_amt = 0\n" +
              "  AND (c.remarks IS NULL OR c.remarks <> 'UNCOLLECTED DRUG')\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_receipts r\n" +
              "         WHERE r.hospital_cde = a.hospital_cde AND r.case_no = a.case_no\n" +
              "           AND r.service_dtm  = a.service_dtm  AND r.status_cde = 'IS' AND r.cr_dr = 'D')\n" +
              "ORDER BY a.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          }
        ];
      },
      diagSql: function (c) {
        var h = sqlEsc(c.hosp);
        var m = c.moe.stored;
        var a = c.appt;
        return (
          "-- Diagnose specific MOE (" + h + " / " + m + ") or OPAS Appt (" + a + ")\n" +
          "SELECT d.hospital_cde, d.moe_order_no, d.case_no, d.service_dtm,\n" +
          "       c.charge_amt, c.receipt_amt, c.remarks,\n" +
          "       (SELECT COUNT(1) FROM fc_receipts r\n" +
          "         WHERE r.hospital_cde = d.hospital_cde AND r.case_no = d.case_no\n" +
          "           AND r.service_dtm  = d.service_dtm  AND r.status_cde = 'IS' AND r.cr_dr = 'D') AS is_debit_rcpt_cnt\n" +
          "FROM fc_drug_charging d\n" +
          "JOIN fc_case_services c\n" +
          "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
          "WHERE d.hospital_cde = '" + h + "' AND d.moe_order_no = " + m + ";"
        );
      },
      watchouts: [
        "Key difference from checkClearanceTicketing: Step 1 checks fc_receipts (status_cde='IS', cr_dr='D') — ANY active debit receipt returns 2 even if partial payment leaves charge_amt > receipt_amt.",
        "Code watchout in FcsPSCheckClearanceController.java (lines 122–123): Java precedence on `payFlag == null || \"\".equals(payFlag) && \"X\".equals(payFlag) || \"N\"...` means `\"X\"` is grouped with `\"\".equals(payFlag)` (always false), while `null`, `N`, `O`, `P` set code = 2.",
        "MOE mode inserts a row into pms_access_log on EVERY call (no >= 2s filter in Java), whereas checkClearanceTicketing and Attn SP only log when duration >= 2s."
      ]
    },
    {
      id: "checkDrugPaymentTicketing",
      tab: "3 · checkDrugPaymentTicketing",
      badge: "Scan&Pay: Collect? (Y=Pay!)",
      badgeCls: "tag-warn",
      method: "POST",
      path: "/fcs/pms/checkDrugPaymentTicketing",
      javaEntry: "PmsServlet.callSp → FcsPChkDrugPaymentPmsController (inSearchKey='P')",
      summary: "Used by PMS Ticketing / Scan & Pay to decide whether an MOE order SHOULD BE PAID via Scan & Pay / Kiosk / PayHA. WARNING: Y and N are the OPPOSITE of checkClearanceTicketing!",
      tellPms: [
        "OPPOSITE SEMANTICS: result.out_result = \"Y\" means PAYMENT IS REQUIRED / ELIGIBLE (NOT yet cleared!). \"N\" means DO NOT COLLECT PAYMENT HERE (already paid, $0, waived, deferred, no-charge, expired, NYA in OPAS, etc.).",
        "IMPORTANT: If the MOE order is NOT YET FOUND in fc_drug_charging (internal errCde = -105), this API INTENTIONALLY returns \"Y\" (not \"N\") so ticketing still directs the patient to pay while CMS sync finishes.",
        "Pass patHospcode and moeOrdNo (9/10-digit MOE or 10/11-digit refill starting with 1). SFI numbers starting with 'I' return \"N\" (-117).",
        "Side effect: when payable (errCde = 0) and not yet in fc_payha_drug_charging, FCS updates fc_sdc_txn_index (payha_flg='P', process_ind='N') to expedite PayHA sync!"
      ],
      reqJson: function (c) {
        return JSON.stringify({
          patHospcode: c.hosp,
          moeOrdNo: Number(c.moe.raw) || 230003286
        }, null, 2);
      },
      resJson: function () {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: {
            out_result: "Y"
          }
        }, null, 2);
      },
      returns: [
        ["out_result = \"Y\" (errCde 0)", "out-ok", "PAYABLE — Active MOE order with O/S > 0, valid OPAS attendance (payFlag not N/X/P/O, not NYA, no waiver), no DF/DV/DD receipt, not expired. Triggers fc_sdc_txn_index priority update."],
        ["out_result = \"Y\" (errCde -105)", "out-queue", "NOT FOUND IN FCS YET — Explicitly mapped to \"Y\" in atError()! (Order may still be syncing from MOE/CMS.)"],
        ["out_result = \"N\" (-108 / -109)", "out-warn", "NO PAYMENT REQUIRED — Already paid (charge_amt - receipt_amt <= 0), item_cnt <= 0, drug items = 0, or OPAS chargeCode in ('NO', 'NI')."],
        ["out_result = \"N\" (-110 / -111)", "out-warn", "RECEIPT / WAIVER EXISTS — Active No-Charge (DF), Deferred (DD), or Waiver (DV) receipt in fc_receipts, or OPAS attendance has waiverRefno."],
        ["out_result = \"N\" (-106 / -114 / -115)", "out-warn", "OPAS BLOCKED — Unlinked (appt_seq = -1), OPAS Not Yet Attended (payCode blank/NYA or journalDatetime null), or OPAS payFlag in ('N','X','P','O')."],
        ["out_result = \"N\" (-112)", "out-warn", "EXPIRED PRESCRIPTION — (SYSDATE - service_dtm) > CHKEXPIRE days (default 7) AND no fc_drug_dispense_status AND no fc_receipts."],
        ["out_result = \"N\" (-101/-102/-117/-107)", "out-warn", "INVALID / ERROR — Invalid MOE length (-101), non-digit/null hosp (-102), starts with 'I' SFI (-117), or waiver adjust internal error (-107)."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1080 390" role="img" aria-label="checkDrugPaymentTicketing flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1064" height="374" rx="12" />' +
            '<text class="lane-title t-warn" x="24" y="31">FLOW · POST /fcs/pms/checkDrugPaymentTicketing (inSearchKey = "P") · Y = NEEDS PAYMENT!</text>' +

            svgBox(20, 48, 174, 80, "n-accent", ["1. Format Check", "Starts w/ I (-117)", "Len 9-10 / 10-11 (-101)", "All digits (-102)"]) +
            svgBox(232, 48, 186, 80, "n-decision", ["2. In fc_drug_charging?", "status_cde <> 'CC'", "Not found → errCde -105"]) +
            svgBox(456, 48, 200, 80, "n-accent", ["3. FCS Charge & Receipts", "fcsPuAdjWaiver + appt_seq!=-1", "item_cnt>0, O/S>0", "No DF / DV / DD receipt"]) +
            svgBox(694, 48, 194, 80, "n-opas", ["4. Live OPAS Check", "getFcsAppointment(seq)", "Not NYA, has journalDtm,", "not NO/NI, flag!=N/X/P/O,", "no OPAS waiver"]) +
            svgBox(924, 48, 132, 80, "n-decision", ["5. Expiry Check", "age <= CHKEXPIRE", "(default 7d) or", "disp/rcpt exists"]) +

            svgBox(232, 224, 210, 70, "n-ok", ["Return out_result = \"Y\"", "(errCde = -105 override)", "Not in FCS yet → still", "treat as payable!"]) +
            svgBox(498, 224, 224, 70, "n-warn", ["Return out_result = \"N\"", "Any check failed (errCde < 0)", "Already paid / waived / NYA /", "expired / deferred / invalid"]) +
            svgBox(786, 224, 270, 84, "n-ok", ["Return out_result = \"Y\" (errCde = 0)", "Eligible for Scan & Pay!", "Side effect: if no fc_payha_drug_charging", "→ UPDATE fc_sdc_txn_index payha_flg='P'"]) +

            svgEdge("M 194 88 L 230 88", "e-accent", "OK", 212, 80) +
            svgEdge("M 107 128 L 107 328 L 610 328 L 610 296", "e-warn", "Invalid (-101/-102/-117)", 220, 320, "start") +
            svgEdge("M 418 88 L 454 88", "e-accent", "Found", 436, 80) +
            svgEdge("M 325 128 L 325 222", "e-ok", "Not found (-105)", 333, 174, "start") +
            svgEdge("M 656 88 L 692 88", "e-accent", "Pass", 674, 80) +
            svgEdge("M 556 128 L 556 222", "e-warn", "Fail (-106..-111)", 564, 174, "start") +
            svgEdge("M 888 88 L 922 88", "e-accent", "Pass", 905, 80) +
            svgEdge("M 790 128 L 790 158 L 642 158 L 642 222", "e-warn", "Fail (-108/-111/-114/-115)", 798, 152, "start") +
            svgEdge("M 994 128 L 994 222", "e-ok", "Pass (0)", 1002, 176, "start") +
            svgEdge("M 950 128 L 950 192 L 686 192 L 686 222", "e-warn", "Expired (-112)", 818, 185) +

            '<text class="elabel" x="24" y="366" text-anchor="start">Partial payment IS allowed for Scan &amp; Pay (previous DR receipt check is commented out); only O/S &lt;= 0 returns -108 (N).</text>' +
          "</svg>"
        );
      },
      sqls: function (c) {
        var h = sqlEsc(c.hosp);
        return [
          {
            badge: 'out_result = "Y" (0)',
            badgeCls: "out-ok",
            title: "Find Payable / Scan & Pay Eligible Record (Recent, Unpaid, Valid OPAS)",
            desc: "Within 7 days (not expired), item_cnt > 0, O/S > 0, linked OPAS attendance (appt_seq > 0, pay_flag = 'Y', pay_cde != 'NYA'), and no active DF/DV/DD receipt.",
            sql:
              "-- Returns out_result = 'Y' (errCde = 0: Eligible for Scan & Pay)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, a.appt_seq, a.pay_cde, a.opas_pay_flag,\n" +
              "       c.item_cnt, c.charge_amt, c.receipt_amt, (c.charge_amt - c.receipt_amt) AS os_amt\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "JOIN fc_opas_attn a\n" +
              "  ON a.hospital_cde = d.hospital_cde AND a.case_no = d.case_no AND a.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 7\n" +
              "  AND d.status_cde  <> 'CC'\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND c.item_cnt     > 0\n" +
              "  AND (c.charge_amt - c.receipt_amt) > 0\n" +
              "  AND a.appt_seq     > 0\n" +
              "  AND a.opas_pay_flag = 'Y'\n" +
              "  AND NVL(a.pay_cde, 'NYA') <> 'NYA'\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_receipts r\n" +
              "         WHERE r.hospital_cde = d.hospital_cde AND r.case_no = d.case_no\n" +
              "           AND r.service_dtm  = d.service_dtm  AND r.cr_dr = 'D'\n" +
              "           AND r.status_cde  <> 'CC' AND r.receipt_type IN ('DF', 'DV', 'DD'))\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: 'out_result = "Y" (-105)',
            badgeCls: "out-queue",
            title: "Find Record NOT in fc_drug_charging (Intentional 'Y' Override!)",
            desc: "Order exists in med_profile_charge_hdr (or use any valid 9-digit MOE like 299999999) with no active row in fc_drug_charging. Still returns 'Y'!",
            sql:
              "-- Returns out_result = 'Y' (errCde = -105 override: not yet in fc_drug_charging)\n" +
              "SELECT hdr.pat_hospcode AS patHospcode, hdr.moe_ord_no AS moeOrdNo,\n" +
              "       hdr.case_no, hdr.ord_status, hdr.opas_pay_flag, hdr.create_dtm\n" +
              "FROM med_profile_charge_hdr hdr\n" +
              "WHERE hdr.pat_hospcode = '" + h + "'\n" +
              "  AND hdr.create_dtm  >= SYSDATE - 30\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_drug_charging d\n" +
              "         WHERE d.hospital_cde = hdr.pat_hospcode\n" +
              "           AND d.moe_order_no = hdr.moe_ord_no\n" +
              "           AND d.status_cde  <> 'CC')\n" +
              "ORDER BY hdr.create_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: 'out_result = "N" (-108)',
            badgeCls: "out-warn",
            title: "Find Already Paid / $0 Outstanding Record (No Payment Required)",
            desc: "charge_amt - receipt_amt <= 0 → errCde = -108 → out_result = 'N'.",
            sql:
              "-- Returns out_result = 'N' (errCde = -108: already paid / O/S <= 0)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, c.item_cnt, c.charge_amt, c.receipt_amt\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.status_cde  <> 'CC'\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND c.item_cnt     > 0\n" +
              "  AND (c.charge_amt - c.receipt_amt) <= 0\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: 'out_result = "N" (-110 / -111)',
            badgeCls: "out-warn",
            title: "Find No-Charge (DF), Deferred (DD), or Waiver (DV) Record",
            desc: "Unpaid O/S > 0, but blocked by an active DF (no-charge, -110), DD (deferred, -110), or DV (waiver, -111) receipt.",
            sql:
              "-- Returns out_result = 'N' (errCde -110 for DF/DD, -111 for DV)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, r.receipt_type, r.no_charge_cde,\n" +
              "       c.charge_amt, c.receipt_amt\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "JOIN fc_receipts r\n" +
              "  ON r.hospital_cde = d.hospital_cde AND r.case_no = d.case_no AND r.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.status_cde  <> 'CC'\n" +
              "  AND d.moe_order_no IS NOT NULL\n" +
              "  AND (c.charge_amt - c.receipt_amt) > 0\n" +
              "  AND r.cr_dr        = 'D'\n" +
              "  AND r.status_cde  <> 'CC'\n" +
              "  AND r.receipt_type IN ('DF', 'DD', 'DV')\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: 'out_result = "N" (-106 / -112)',
            badgeCls: "out-warn",
            title: "Find Unlinked OPAS (appt_seq = -1) OR Expired (> CHKEXPIRE Days) Record",
            desc: "Query A triggers -106 (Invalid OPAS seq). Query B triggers -112 (Prescription expired: older than CHKEXPIRE, default 7 days, with no dispense/receipt).",
            sql:
              "-- Query A: Returns out_result = 'N' (errCde = -106: appt_seq = -1)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, a.appt_seq\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_opas_attn a\n" +
              "  ON a.hospital_cde = d.hospital_cde AND a.case_no = d.case_no AND a.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm >= SYSDATE - 30\n" +
              "  AND d.status_cde  <> 'CC' AND d.moe_order_no IS NOT NULL\n" +
              "  AND a.appt_seq     = -1\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;\n\n" +
              "-- Query B: Returns out_result = 'N' (errCde = -112: expired > 7d, no dispense, no receipt)\n" +
              "SELECT d.hospital_cde AS patHospcode, d.moe_order_no AS moeOrdNo,\n" +
              "       d.case_no, d.service_dtm, TRUNC(SYSDATE - CAST(d.service_dtm AS DATE)) AS age_days,\n" +
              "       a.appt_seq, c.charge_amt, c.receipt_amt\n" +
              "FROM fc_drug_charging d\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
              "JOIN fc_opas_attn a\n" +
              "  ON a.hospital_cde = d.hospital_cde AND a.case_no = d.case_no AND a.service_dtm = d.service_dtm\n" +
              "WHERE d.hospital_cde = '" + h + "'\n" +
              "  AND d.service_dtm BETWEEN SYSDATE - 60 AND SYSDATE - 8\n" +
              "  AND d.status_cde  <> 'CC' AND d.moe_order_no IS NOT NULL\n" +
              "  AND c.item_cnt > 0 AND (c.charge_amt - c.receipt_amt) > 0\n" +
              "  AND a.appt_seq > 0 AND a.opas_pay_flag = 'Y'\n" +
              "  AND NOT EXISTS (SELECT 1 FROM fc_drug_dispense_status ds WHERE ds.hospital_cde = d.hospital_cde AND ds.case_no = d.case_no AND ds.service_dtm = d.service_dtm)\n" +
              "  AND NOT EXISTS (SELECT 1 FROM fc_receipts r WHERE r.hospital_cde = d.hospital_cde AND r.case_no = d.case_no AND r.service_dtm = d.service_dtm)\n" +
              "ORDER BY d.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          }
        ];
      },
      diagSql: function (c) {
        var h = sqlEsc(c.hosp);
        var m = c.moe.stored;
        return (
          "-- Diagnose specific MOE order (" + h + " / " + m + ")\n" +
          "SELECT d.hospital_cde, d.moe_order_no, d.case_no, d.service_dtm,\n" +
          "       c.item_cnt, c.charge_amt, c.receipt_amt, (c.charge_amt - c.receipt_amt) AS os_amt,\n" +
          "       a.appt_seq, a.pay_cde, a.opas_pay_flag,\n" +
          "       TRUNC(SYSDATE - CAST(d.service_dtm AS DATE)) AS age_days\n" +
          "FROM fc_drug_charging d\n" +
          "LEFT JOIN fc_case_services c ON c.hospital_cde = d.hospital_cde AND c.case_no = d.case_no AND c.service_dtm = d.service_dtm\n" +
          "LEFT JOIN fc_opas_attn a     ON a.hospital_cde = d.hospital_cde AND a.case_no = d.case_no AND a.service_dtm = d.service_dtm\n" +
          "WHERE d.hospital_cde = '" + h + "' AND d.moe_order_no = " + m + " AND d.status_cde <> 'CC';"
        );
      },
      watchouts: [
        "Most common misunderstanding: PMS or support assumes \"Y\" = Cleared. Here \"Y\" = PAYABLE (Needs Payment), and \"N\" = Do Not Pay!",
        "An order that does NOT exist in FCS yet (errCde = -105) returns \"Y\", NOT \"N\".",
        "Has a DB write side-effect: when errCde = 0 and not yet in fc_payha_drug_charging, it updates fc_sdc_txn_index SET process_ind = 'N', payha_flg = 'P', system_dtm = SYSTIMESTAMP."
      ]
    },
    {
      id: "checkSfiClearanceByPms",
      tab: "4 · checkSfiClearanceByPms",
      badge: "SFI: Cleared? (2/1/0)",
      badgeCls: "tag-queue",
      method: "POST",
      path: "/fcs/pms/checkSfiClearanceByPms",
      javaEntry: "PmsServlet.checkSfiClearanceByPms → SP FCS.sfi_p_s_check_clearance2",
      summary: "Used by PMS to check whether an SFI (Self-Financed Item) invoice is paid/cleared in FCS, returning charge amount, receipt amount, clearance code, message, receipt number, and receipt status.",
      tellPms: [
        "Send invoiceNo as a STRICT 15-character string matching regex `I[A-Z][A-Z][ A-Z][0-9]{11}$`.",
        "2-letter hospital codes MUST be right-padded with ONE space at position 4! Example: `\"IVH 26100000001\"` (VH + space + 26 + 100000001), whereas 3-letter QEH has no space: `\"IQEH26100000001\"`.",
        "Read result.code: 2 = Payment cleared, 1 = Payment not cleared, 0 = Record not found, -1 = Invalid format or fatal DB error.",
        "Also returns chargeAmt, receiptAmt, receiptNo ('NA' or 'X' if none), and receiptStatus ('IS'/'CC'/'X')."
      ],
      reqJson: function (c) {
        return JSON.stringify({
          invoiceNo: c.sfi.raw || "IVH 26100000001"
        }, null, 2);
      },
      resJson: function () {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: {
            chargeAmt: 50,
            receiptAmt: 50,
            code: 2,
            message: "Payment cleared",
            receiptNo: "1234567890",
            receiptStatus: "IS"
          }
        }, null, 2);
      },
      returns: [
        ["result.code = 2", "out-ok", "\"Payment cleared\" — (charge_amt - discount_amt + adj_amt) <= receipt_amt in fc_case_services (service_cde='SFI'), OR HA staff benefit (HASFICHK='Y' + HA active pay_cde + lifestyle = 0)."],
        ["result.code = 1", "out-warn", "\"Payment not cleared\" — Found in fc_sfi_charging with net charge > receipt_amt, OR only found in new_sfi_invoice (not yet charged in FCS) without HA staff exemption."],
        ["result.code = 0", "out-queue", "\"Record not found\" — Neither in fc_sfi_charging nor in new_sfi_invoice (by sfi_inv_no or down_sfi_inv_no)."],
        ["result.code = -1", "out-warn", "Error — \"Invalid SFI Invoice no. format\" (regex fail) or \"FATAL ERROR ! Missing fc_case_services record !\"."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1060 342" role="img" aria-label="checkSfiClearanceByPms flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1044" height="326" rx="12" />' +
            '<text class="lane-title t-queue" x="24" y="31">SP FLOW · POST /fcs/pms/checkSfiClearanceByPms (FCS.sfi_p_s_check_clearance2)</text>' +

            svgBox(20, 52, 178, 72, "n-accent", ["1. Parse & Regex", "I + dispHosp(3) +", "yr(2) + invNo(9)", "Fail → code = -1"]) +
            svgBox(236, 52, 186, 72, "n-opas", ["2. Map Hosp & Config", "fc_sfi_disp_hosp_mapping", "→ opas_hosp", "HASFICHK flag (Y/N)"]) +
            svgBox(460, 52, 184, 72, "n-decision", ["3. In fc_sfi_charging?", "sfi_inv_hosp, year,", "sfi_inv_no"]) +

            svgBox(692, 46, 338, 78, "n-ok", ["4A. Found in fc_sfi_charging", "Read fc_case_services (service_cde='SFI')", "net = charge - discount + adj", "net <= receipt_amt → code = 2 else 1", "(If 1 & HASFICHK=Y & HA & lifestyle=0 → 2)"]) +

            svgBox(460, 186, 196, 72, "n-decision", ["4B. Not in fc_sfi_charging", "Check new_sfi_invoice by", "(sfi_inv_no, yr) OR", "(down_sfi_inv_no, yr)"]) +

            svgBox(692, 162, 338, 62, "n-warn", ["Found in new_sfi_invoice", "HASFICHK='Y' & HA pay_cde & lifestyle=0 → code = 2", "Otherwise → code = 1 (Not cleared)"]) +
            svgBox(692, 240, 338, 52, "n-muted", ["Not in new_sfi_invoice either", "Return code = 0 (Record not found)"]) +

            svgBox(20, 190, 396, 98, "n-muted", [
              "5. Best Receipt & Audit Log (always runs on exit)",
              "• fc_receipts (cr_dr='D', type IN DR/DF/DD/DH)",
              "  ORDER BY status_cde DESC → receiptNo / receiptStatus (else NA / X)",
              "• INSERT INTO pms_sfi_access_new_log (chk_type = '2', ret_cde)"
            ]) +

            svgEdge("M 198 88 L 234 88", "e-accent", "Valid", 216, 80) +
            svgEdge("M 422 88 L 458 88", "e-queue") +
            svgEdge("M 644 85 L 690 85", "e-ok", "Found", 667, 77) +
            svgEdge("M 552 124 L 552 184", "e-warn", "Not found", 560, 156, "start") +
            svgEdge("M 656 202 L 690 193", "e-queue", "Found", 672, 188) +
            svgEdge("M 656 242 L 690 264", "e-muted", "None", 670, 264) +
          "</svg>"
        );
      },
      sqls: function (c) {
        var dh = sqlEsc(c.hosp);
        return [
          {
            badge: "code = 2 (Cleared)",
            badgeCls: "out-ok",
            title: "Find Cleared SFI Invoice (Returns Ready-to-Use 15-Char invoiceNo!)",
            desc: "Finds SFI invoices where (charge_amt - discount_amt + adj_amt) <= receipt_amt and builds the exact 15-char space-padded api_invoice_no.",
            sql:
              "-- Returns code = 2 ('Payment cleared') + chargeAmt, receiptAmt, receiptNo\n" +
              "SELECT 'I' || RPAD(s.sfi_inv_hosp, 3, ' ') || LPAD(s.sfi_inv_year, 2, '0') || LPAD(s.sfi_inv_no, 9, '0') AS api_invoice_no,\n" +
              "       s.hospital_cde, s.case_no, s.service_dtm, c.pay_cde,\n" +
              "       (NVL(c.charge_amt, 0) - NVL(c.discount_amt, 0) + NVL(c.adj_amt, 0)) AS net_charge_amt,\n" +
              "       c.receipt_amt\n" +
              "FROM fc_sfi_charging s\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = s.hospital_cde AND c.case_no = s.case_no\n" +
              " AND c.service_dtm  = s.service_dtm  AND c.service_cde = 'SFI'\n" +
              "WHERE s.sfi_inv_hosp = '" + dh + "'\n" +
              "  AND s.service_dtm >= SYSDATE - 60\n" +
              "  AND (NVL(c.charge_amt, 0) - NVL(c.discount_amt, 0) + NVL(c.adj_amt, 0)) <= c.receipt_amt\n" +
              "ORDER BY s.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "code = 1 (Not Cleared)",
            badgeCls: "out-warn",
            title: "Find Unpaid SFI Invoice (Charged in fc_sfi_charging OR Pending in new_sfi_invoice)",
            desc: "Query A finds unpaid rows in fc_sfi_charging (net_charge > receipt_amt). Query B finds rows only in new_sfi_invoice (not yet in fc_sfi_charging).",
            sql:
              "-- Query A: Returns code = 1 (in fc_sfi_charging, unpaid balance > 0)\n" +
              "SELECT 'I' || RPAD(s.sfi_inv_hosp, 3, ' ') || LPAD(s.sfi_inv_year, 2, '0') || LPAD(s.sfi_inv_no, 9, '0') AS api_invoice_no,\n" +
              "       s.hospital_cde, s.case_no, s.service_dtm, c.pay_cde,\n" +
              "       (NVL(c.charge_amt, 0) - NVL(c.discount_amt, 0) + NVL(c.adj_amt, 0)) AS net_charge_amt,\n" +
              "       c.receipt_amt\n" +
              "FROM fc_sfi_charging s\n" +
              "JOIN fc_case_services c\n" +
              "  ON c.hospital_cde = s.hospital_cde AND c.case_no = s.case_no\n" +
              " AND c.service_dtm  = s.service_dtm  AND c.service_cde = 'SFI'\n" +
              "WHERE s.sfi_inv_hosp = '" + dh + "'\n" +
              "  AND s.service_dtm >= SYSDATE - 60\n" +
              "  AND (NVL(c.charge_amt, 0) - NVL(c.discount_amt, 0) + NVL(c.adj_amt, 0)) > c.receipt_amt\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_eligibility_paycode ep\n" +
              "         WHERE ep.eligibility_type = 'HA' AND ep.active_flg = 'Y' AND ep.pay_cde = c.pay_cde)\n" +
              "ORDER BY s.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;\n\n" +
              "-- Query B: Returns code = 1 (exists only in new_sfi_invoice, not yet charged in FCS)\n" +
              "SELECT 'I' || RPAD(n.hospcode, 3, ' ') || LPAD(n.sfi_inv_year, 2, '0') || LPAD(n.sfi_inv_no, 9, '0') AS api_invoice_no,\n" +
              "       n.pat_hospcode, n.case_no, n.sfi_inv_date, n.opas_pay_code, n.sum_drug_charge_amt\n" +
              "FROM new_sfi_invoice n\n" +
              "WHERE n.hospcode     = '" + dh + "'\n" +
              "  AND n.sfi_inv_date >= SYSDATE - 60\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_sfi_charging s\n" +
              "         WHERE s.sfi_inv_hosp = n.hospcode AND s.sfi_inv_year = n.sfi_inv_year AND s.sfi_inv_no = n.sfi_inv_no)\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_eligibility_paycode ep\n" +
              "         WHERE ep.eligibility_type = 'HA' AND ep.active_flg = 'Y' AND ep.pay_cde = n.opas_pay_code)\n" +
              "ORDER BY n.sfi_inv_date DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "code = 0 / -1",
            badgeCls: "out-queue",
            title: "Trigger Record Not Found (code = 0) or Invalid Format (code = -1)",
            desc: "No DB query required — construct these test inputs directly (confirming the dummy number is unused).",
            sql:
              "-- code = 0 ('Record not found'): valid 15-char format that is not in fc_sfi_charging or new_sfi_invoice\n" +
              "--   Example JSON: { \"invoiceNo\": \"I" + (dh + "   ").slice(0, 3) + "26999999999\" }\n\n" +
              "-- code = -1 ('Invalid SFI Invoice no. format'): omit space padding on 2-char hosp or wrong length\n" +
              "--   Example JSON: { \"invoiceNo\": \"I" + dh + "26100000001\" }  -- 14 chars if 2-letter hosp\n\n" +
              "-- Optional: inspect recent SFI clearance API calls in audit log\n" +
              "SELECT hospital_cde, chk_type, invoice_no, ret_cde, duration, log_time\n" +
              "FROM pms_sfi_access_new_log\n" +
              "WHERE hospital_cde = '" + dh + "'\n" +
              "ORDER BY log_time DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          }
        ];
      },
      diagSql: function (c) {
        var dh = sqlEsc(c.sfi.dispHosp);
        var yr = c.sfi.year;
        var no = c.sfi.invNo;
        return (
          "-- Diagnose specific SFI invoice (" + dh + " / " + yr + " / " + no + ")\n" +
          "SELECT s.sfi_inv_hosp, s.sfi_inv_year, s.sfi_inv_no, s.hospital_cde, s.case_no, s.service_dtm,\n" +
          "       c.pay_cde, (NVL(c.charge_amt,0) - NVL(c.discount_amt,0) + NVL(c.adj_amt,0)) AS net_charge_amt, c.receipt_amt\n" +
          "FROM fc_sfi_charging s\n" +
          "LEFT JOIN fc_case_services c\n" +
          "  ON c.hospital_cde = s.hospital_cde AND c.case_no = s.case_no AND c.service_dtm = s.service_dtm AND c.service_cde = 'SFI'\n" +
          "WHERE s.sfi_inv_hosp = '" + dh + "' AND s.sfi_inv_year = " + yr + " AND s.sfi_inv_no = " + no + ";"
        );
      },
      watchouts: [
        "Space padding is mandatory for 2-letter hospital codes: both Java (`substring(1, 4).trim()`) and Oracle (`SUBSTR(v_invoice_no, 2, 3)`) expect positions 2–4 to be 3 characters (`IVH 26...`, NOT `IVH26...`).",
        "The dispensing hospital code inside `invoiceNo` is mapped via `fc_sfi_disp_hosp_mapping` to `opas_hosp` to look up `HASFICHK`.",
        "Every call inserts an audit row into `pms_sfi_access_new_log` with `chk_type = '2'`."
      ]
    },
    {
      id: "checkDowntimeReceiptNo",
      tab: "5 · checkDowntimeReceiptNo",
      badge: "SFI Downtime (1/0/-2)",
      badgeCls: "tag-muted",
      method: "POST",
      path: "/fcs/pms/checkDowntimeReceiptNo",
      javaEntry: "PmsServlet.checkDowntimeReceiptNo → SP FCS.sfi_p_s_check_downtime_no",
      summary: "Used by PMS before force-proceeding or associating a downtime FCS receipt (searchType='R') or downtime SFI invoice (searchType='I') to an SFI invoice.",
      tellPms: [
        "Set searchType = \"R\" to validate a receipt number (if searchValue starts with 'Z', FCS maps down_receipt_no → receipt_no via fc_receipts_mapping first).",
        "Set searchType = \"I\" to validate a downtime SFI invoice number (must match regex `^I[A-Z]{2}[A-Z ][0-9]{2}[34][0-9]{8}$`, i.e., 1st digit of 9-digit inv no is 3 or 4).",
        "If hkid is provided (non-blank), FCS verifies it against fc_sfi_attn.hkid (ignoring leading spaces) and returns -2 on mismatch.",
        "Read result.code: 1 = OK (valid & can associate), 0 = Not found / invalid downtime format, -1 = System error, -2 = Conflict / not SFI / HKID mismatch."
      ],
      reqJson: function (c) {
        return JSON.stringify({
          hospcode: c.sfi.dispHosp,
          sfiInvNo: c.sfi.invNo,
          sfiInvYear: c.sfi.year,
          hkid: "A1234567",
          patHospcode: c.hosp,
          caseNo: "SOPD2600001A",
          searchType: "R",
          searchValue: c.searchVal
        }, null, 2);
      },
      resJson: function () {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: {
            code: 1,
            message: "OK"
          }
        }, null, 2);
      },
      returns: [
        ["result.code = 1", "out-ok", "\"OK\" — Receipt or downtime SFI invoice exists, belongs to SFI, is not bound to another active invoice, and HKID matches (if supplied)."],
        ["result.code = 0", "out-queue", "Not Found — Downtime receipt not in fc_receipts_mapping, receipt not in fc_receipts, invalid downtime invoice format, or downtime invoice not in fc_sfi_charging."],
        ["result.code = -1", "out-warn", "System Error — Undefined PMS hospcode in fc_sfi_disp_hosp_mapping, invalid searchType (not R/I), or missing fc_sfi_attn row (Error Code :3001)."],
        ["result.code = -2", "out-warn", "Not Match / Conflict — Receipt service_cde <> 'SFI', already associated with another active invoice in fc_sfi_charging, cannot associate, or HKID mismatch."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1060 336" role="img" aria-label="checkDowntimeReceiptNo flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1044" height="320" rx="12" />' +
            '<text class="lane-title t-accent" x="24" y="31">SP FLOW · POST /fcs/pms/checkDowntimeReceiptNo (FCS.sfi_p_s_check_downtime_no)</text>' +

            svgBox(20, 126, 166, 70, "n-opas", ["1. Map hospcode", "fc_sfi_disp_hosp_mapping", "→ in_hospital_cde", "Missing → code = -1"]) +
            svgBox(224, 126, 126, 70, "n-decision", ["2. searchType?", "'R' = Receipt", "'I' = Invoice", "Other → -1"]) +

            svgBox(392, 46, 290, 92, "n-accent", [
              "Branch R · Receipt Check",
              "• If 'Z%' → map via fc_receipts_mapping (0 if none)",
              "• Join fc_receipts + fc_case_services (0 if none)",
              "• Must have service_cde = 'SFI' (else -2)",
              "• Must NOT link to active non-9/4 inv (else -2)"
            ]) +
            svgBox(392, 184, 290, 92, "n-queue", [
              "Branch I · Downtime Invoice Check",
              "• Regex ^I[A-Z]{2}[A-Z ]\\d{2}[34]\\d{8}$ (else 0)",
              "• Find in fc_sfi_charging (else 0)",
              "• Must NOT share service_dtm with another",
              "  active (status_cde='IS') sfi_inv_no (else -2)"
            ]) +

            svgBox(730, 88, 174, 84, "n-decision", ["3. HKID Check", "(if v_hkid not blank)", "Compare vs", "fc_sfi_attn.hkid", "Mismatch → -2"]) +
            svgBox(936, 98, 100, 64, "n-ok", ["Return", "code = 1", "\"OK\""]) +

            svgEdge("M 186 161 L 222 161", "e-accent") +
            svgEdge("M 350 144 L 372 144 L 372 92 L 390 92", "e-accent", "R", 372, 82) +
            svgEdge("M 350 178 L 372 178 L 372 230 L 390 230", "e-queue", "I", 372, 246) +
            svgEdge("M 682 92 L 706 92 L 706 118 L 728 118", "e-ok", "Pass", 704, 84) +
            svgEdge("M 682 230 L 706 230 L 706 144 L 728 144", "e-ok", "Pass", 704, 242) +
            svgEdge("M 904 130 L 934 130", "e-ok", "Match", 919, 121) +
          "</svg>"
        );
      },
      sqls: function (c) {
        var dh = sqlEsc(c.hosp);
        return [
          {
            badge: "code = 1 (Branch R · OK)",
            badgeCls: "out-ok",
            title: "Find Valid SFI Receipt (or 'Z%' Downtime Receipt) Ready to Associate",
            desc: "Finds SFI receipts (service_cde = 'SFI') with NO active non-9/4 invoice in fc_sfi_charging, plus the matching hkid from fc_sfi_attn. Use down_receipt_no (if present) or receipt_no as searchValue with searchType = 'R'.",
            sql:
              "-- Returns code = 1 ('OK') for searchType = 'R' (use matching hkid or leave hkid blank)\n" +
              "SELECT '" + dh + "' AS hospcode, r.hospital_cde AS patHospcode,\n" +
              "       NVL(rm.down_receipt_no, r.receipt_no) AS searchValue,\n" +
              "       r.receipt_no, rm.down_receipt_no, TRIM(sa.hkid) AS hkid,\n" +
              "       r.case_no, r.service_dtm\n" +
              "FROM fc_receipts r\n" +
              "JOIN fc_case_services cs\n" +
              "  ON cs.hospital_cde = r.hospital_cde AND cs.case_no = r.case_no AND cs.service_dtm = r.service_dtm\n" +
              "JOIN fc_sfi_attn sa\n" +
              "  ON sa.hospital_cde = r.hospital_cde AND sa.case_no = r.case_no AND sa.service_dtm = r.service_dtm\n" +
              "LEFT JOIN fc_receipts_mapping rm\n" +
              "  ON rm.hospital_cde = r.hospital_cde AND rm.receipt_no = r.receipt_no\n" +
              "WHERE r.hospital_cde = (SELECT opas_hosp FROM fc_sfi_disp_hosp_mapping WHERE disp_hosp = '" + dh + "' ORDER BY effective_dte DESC FETCH FIRST 1 ROW ONLY)\n" +
              "  AND r.service_dtm >= SYSDATE - 90\n" +
              "  AND cs.service_cde = 'SFI'\n" +
              "  AND NOT EXISTS (\n" +
              "        SELECT 1 FROM fc_sfi_charging s\n" +
              "         WHERE s.hospital_cde = r.hospital_cde AND s.case_no = r.case_no\n" +
              "           AND s.service_dtm  = r.service_dtm  AND s.status_cde = 'IS'\n" +
              "           AND SUBSTR(TO_CHAR(s.sfi_inv_no), 1, 1) NOT IN ('9', '4'))\n" +
              "ORDER BY r.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "code = -2 (Branch R · Mismatch)",
            badgeCls: "out-warn",
            title: "Find Conflict / Non-SFI Receipt (Returns code = -2)",
            desc: "Query A returns -2 ('associated with another active invoice'). Query B returns -2 ('not a SFI drug receipt'). Or pass any wrong hkid with a code = 1 receipt for 'HKID mismatch'.",
            sql:
              "-- Query A: Returns code = -2 (already associated with another active SFI invoice)\n" +
              "SELECT '" + dh + "' AS hospcode, r.receipt_no AS searchValue, r.case_no,\n" +
              "       s.sfi_inv_year, s.sfi_inv_no, TRIM(sa.hkid) AS hkid\n" +
              "FROM fc_receipts r\n" +
              "JOIN fc_case_services cs\n" +
              "  ON cs.hospital_cde = r.hospital_cde AND cs.case_no = r.case_no AND cs.service_dtm = r.service_dtm\n" +
              "JOIN fc_sfi_charging s\n" +
              "  ON s.hospital_cde = r.hospital_cde AND s.case_no = r.case_no AND s.service_dtm = r.service_dtm\n" +
              "LEFT JOIN fc_sfi_attn sa\n" +
              "  ON sa.hospital_cde = r.hospital_cde AND sa.case_no = r.case_no AND sa.service_dtm = r.service_dtm\n" +
              "WHERE r.hospital_cde = (SELECT opas_hosp FROM fc_sfi_disp_hosp_mapping WHERE disp_hosp = '" + dh + "' ORDER BY effective_dte DESC FETCH FIRST 1 ROW ONLY)\n" +
              "  AND r.service_dtm >= SYSDATE - 60\n" +
              "  AND cs.service_cde = 'SFI' AND s.status_cde = 'IS'\n" +
              "  AND SUBSTR(TO_CHAR(s.sfi_inv_no), 1, 1) NOT IN ('9', '4')\n" +
              "ORDER BY r.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;\n\n" +
              "-- Query B: Returns code = -2 ('is not a SFI drug receipt', e.g. service_cde = 'SDC')\n" +
              "SELECT '" + dh + "' AS hospcode, r.receipt_no AS searchValue, cs.service_cde, r.case_no\n" +
              "FROM fc_receipts r\n" +
              "JOIN fc_case_services cs\n" +
              "  ON cs.hospital_cde = r.hospital_cde AND cs.case_no = r.case_no AND cs.service_dtm = r.service_dtm\n" +
              "WHERE r.hospital_cde = (SELECT opas_hosp FROM fc_sfi_disp_hosp_mapping WHERE disp_hosp = '" + dh + "' ORDER BY effective_dte DESC FETCH FIRST 1 ROW ONLY)\n" +
              "  AND r.service_dtm >= SYSDATE - 30\n" +
              "  AND cs.service_cde <> 'SFI'\n" +
              "ORDER BY r.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "code = 1 vs -2 (Branch I)",
            badgeCls: "out-queue",
            title: "Find Downtime SFI Invoices (Starts With 3 or 4, searchType = 'I')",
            desc: "Builds the exact 15-char searchValue and shows whether another active invoice shares the same service_dtm (0 → code = 1 OK; > 0 → code = -2 conflict).",
            sql:
              "-- For searchType = 'I' (9-digit sfi_inv_no starting with 3 or 4)\n" +
              "SELECT s.sfi_inv_hosp AS hospcode,\n" +
              "       'I' || RPAD(s.sfi_inv_hosp, 3, ' ') || LPAD(s.sfi_inv_year, 2, '0') || LPAD(s.sfi_inv_no, 9, '0') AS searchValue,\n" +
              "       TRIM(sa.hkid) AS hkid, s.case_no, s.service_dtm, s.status_cde,\n" +
              "       (SELECT COUNT(1) FROM fc_sfi_charging x\n" +
              "         WHERE x.hospital_cde = s.hospital_cde AND x.case_no = s.case_no\n" +
              "           AND x.service_dtm  = s.service_dtm  AND x.sfi_inv_no <> s.sfi_inv_no\n" +
              "           AND x.status_cde   = 'IS') AS other_active_inv_cnt,\n" +
              "       CASE\n" +
              "         WHEN EXISTS (SELECT 1 FROM fc_sfi_charging x WHERE x.hospital_cde = s.hospital_cde AND x.case_no = s.case_no AND x.service_dtm = s.service_dtm AND x.sfi_inv_no <> s.sfi_inv_no AND x.status_cde = 'IS')\n" +
              "           THEN '-2 (Conflict: another active invoice)'\n" +
              "         ELSE '1 (OK)'\n" +
              "       END AS expected_code\n" +
              "FROM fc_sfi_charging s\n" +
              "LEFT JOIN fc_sfi_attn sa\n" +
              "  ON sa.hospital_cde = s.hospital_cde AND sa.case_no = s.case_no AND sa.service_dtm = s.service_dtm\n" +
              "WHERE s.sfi_inv_hosp = '" + dh + "'\n" +
              "  AND SUBSTR(TO_CHAR(s.sfi_inv_no), 1, 1) IN ('3', '4')\n" +
              "ORDER BY s.service_dtm DESC\n" +
              "FETCH FIRST 10 ROWS ONLY;"
          },
          {
            badge: "code = 0 / -1",
            badgeCls: "out-queue",
            title: "Trigger Not Found (code = 0) or System Error (code = -1)",
            desc: "No DB query required — use these inputs directly to verify error handling with PMS.",
            sql:
              "-- code = 0 (Not found): searchType='R' with non-existent searchValue='Z999999999',\n" +
              "--                       OR searchType='I' with non-3/4 invoice (e.g. 'I" + (dh + "   ").slice(0, 3) + "26100000001')\n" +
              "-- code = -1 (Sys err):  unknown hospcode (e.g. 'ZZZ'), OR invalid searchType (e.g. 'X')"
          }
        ];
      },
      diagSql: function (c) {
        var dh = sqlEsc(c.sfi.dispHosp);
        var sv = sqlEsc(c.searchVal);
        return (
          "-- Diagnose specific receipt / downtime receipt (" + dh + " / " + sv + ")\n" +
          "SELECT r.hospital_cde, r.receipt_no, rm.down_receipt_no, cs.service_cde, TRIM(sa.hkid) AS hkid,\n" +
          "       s.sfi_inv_year, s.sfi_inv_no, s.status_cde AS sfi_status\n" +
          "FROM fc_receipts r\n" +
          "JOIN fc_case_services cs ON cs.hospital_cde = r.hospital_cde AND cs.case_no = r.case_no AND cs.service_dtm = r.service_dtm\n" +
          "LEFT JOIN fc_sfi_attn sa ON sa.hospital_cde = r.hospital_cde AND sa.case_no = r.case_no AND sa.service_dtm = r.service_dtm\n" +
          "LEFT JOIN fc_receipts_mapping rm ON rm.hospital_cde = r.hospital_cde AND rm.receipt_no = r.receipt_no\n" +
          "LEFT JOIN fc_sfi_charging s ON s.hospital_cde = r.hospital_cde AND s.case_no = r.case_no AND s.service_dtm = r.service_dtm\n" +
          "WHERE r.hospital_cde = (SELECT opas_hosp FROM fc_sfi_disp_hosp_mapping WHERE disp_hosp = '" + dh + "' ORDER BY effective_dte DESC FETCH FIRST 1 ROW ONLY)\n" +
          "  AND (r.receipt_no = '" + sv + "' OR rm.down_receipt_no = '" + sv + "');"
        );
      },
      watchouts: [
        "Downtime SFI invoice numbers for searchType='I' must have '3' or '4' as the 1st digit of the 9-digit invoice number (regex `[34][0-9]{8}`), otherwise returns code 0.",
        "Receipt numbers starting with '9' or '4' in `fc_sfi_charging.sfi_inv_no` are treated as downtime/manual placeholders and do NOT block association in Branch R."
      ]
    }
  ];

  // ---------- RENDERERS ----------
  function renderParamBar(c) {
    return (
      '<section class="mw-card mw-bar-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">Interactive parameters · updates sample JSON &amp; SQL live</p>' +
            '<h2>Test keys for PMS requests &amp; Oracle DB lookup</h2>' +
          '</div>' +
          '<div class="mw-sample-btns">' +
            '<button type="button" class="mw-btn-sm" data-sample="moe">Sample MOE (9d)</button>' +
            '<button type="button" class="mw-btn-sm" data-sample="refill">Sample Refill (11d)</button>' +
            '<button type="button" class="mw-btn-sm" data-sample="sfi">Sample SFI (VH)</button>' +
          '</div>' +
        '</div>' +
        '<div class="mw-param-grid">' +
          '<label>patHospcode (OPAS Hosp)' +
            '<input id="mw-hosp" type="text" maxlength="5" value="' + esc(state.patHosp) + '" spellcheck="false" placeholder="VH">' +
          '</label>' +
          '<label>moeOrdNo (9–11 digits)' +
            '<input id="mw-moe" type="text" maxlength="14" value="' + esc(state.moeRaw) + '" spellcheck="false" placeholder="230003286">' +
          '</label>' +
          '<label>opasApptSeq (Attn mode)' +
            '<input id="mw-appt" type="text" maxlength="12" value="' + esc(state.apptSeq) + '" spellcheck="false" placeholder="12345678">' +
          '</label>' +
          '<label>SFI invoiceNo (15 chars, space-padded!)' +
            '<input id="mw-sfi" type="text" maxlength="16" value="' + esc(state.sfiInv) + '" spellcheck="false" placeholder="IVH 26100000001">' +
          '</label>' +
          '<label>Downtime searchValue' +
            '<input id="mw-sv" type="text" maxlength="20" value="' + esc(state.searchVal) + '" spellcheck="false" placeholder="Z123456789">' +
          '</label>' +
        '</div>' +
        '<div class="mw-parse-strip">' +
          '<span class="mw-parse-pill ' + (c.moe.valid ? "ok" : "warn") + '">MOE: ' + esc(c.moe.msg) + '</span>' +
          '<span class="mw-parse-pill ' + (c.sfi.valid ? "ok" : "warn") + '">SFI: ' + esc(c.sfi.msg) + '</span>' +
        '</div>' +
      '</section>'
    );
  }

  function renderMoeMemoryCard() {
    return (
      '<section class="mw-card mw-mem-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">Quick memory guide · The 3 MOE Drug APIs</p>' +
            '<h2>How to instantly tell the 3 MOE APIs apart (by name &amp; patient step)</h2>' +
          '</div>' +
          '<span class="mw-pill">Read the 2 keywords in the endpoint name</span>' +
        '</div>' +
        '<div class="mw-decoder-bar">' +
          '<span><b>Keyword 1 (What Yes means):</b> <span class="mw-kw kw-ok">Clearance</span> = "Already paid/cleared?" &nbsp;vs&nbsp; <span class="mw-kw kw-warn">Payment</span> = "Need to collect payment?" (OPPOSITE!)</span>' +
          '<span><b>Keyword 2 (Where used):</b> <span class="mw-kw kw-accent">Ticketing</span> = Ticket machine (<span class="mono">Y/N</span>, MOE only) &nbsp;vs&nbsp; <span class="mw-kw kw-queue">ByPms</span> = Pharmacy counter (<span class="mono">2/1/0</span>, MOE or OPAS Appt)</span>' +
        '</div>' +
        '<div class="mw-moe3-grid">' +
          '<div class="mw-moe3 m-ok">' +
            '<div class="mw-moe3-step">1 · Ticket Machine — "Already paid?"</div>' +
            '<div class="mw-moe3-name mono">check<span class="mw-kw kw-ok">Clearance</span><span class="mw-kw kw-accent">Ticketing</span></div>' +
            '<p class="mw-moe3-q">Ask FCS: <b>Is this MOE order already cleared?</b></p>' +
            '<div class="mw-moe3-ans">' +
              retLine("out-ok", "Y", "Cleared (paid in full, O/S <= 0)") +
              retLine("out-warn", "N", "Not cleared (or not in FCS)") +
            '</div>' +
            '<p class="mw-moe3-diff"><b>Remember:</b> Strict full payment check (<span class="mono">charge - receipt &lt;= 0</span>). Partial pay = <span class="mono">N</span>. Missing in FCS = <span class="mono">N</span>.</p>' +
            '<button type="button" class="mw-jump-mod" data-api-jump="checkClearanceTicketing">Inspect flow &amp; SQL →</button>' +
          '</div>' +

          '<div class="mw-moe3 m-warn">' +
            '<div class="mw-moe3-step">2 · Ticket Machine / Scan &amp; Pay — "Show QR to pay?"</div>' +
            '<div class="mw-moe3-name mono">checkDrug<span class="mw-kw kw-warn">Payment</span><span class="mw-kw kw-accent">Ticketing</span></div>' +
            '<p class="mw-moe3-q">Ask FCS: <b>Should patient pay this MOE order now?</b></p>' +
            '<div class="mw-moe3-ans">' +
              retLine("out-ok", "Y", "YES, collect payment! (or not in FCS yet)") +
              retLine("out-warn", "N", "NO, skip (paid / waived / NYA / expired)") +
            '</div>' +
            '<p class="mw-moe3-diff"><b>Remember:</b> <b>OPPOSITE</b> of Clearance! Checks OPAS live + expiry + waivers, and bumps <span class="mono">fc_sdc_txn_index</span>.</p>' +
            '<button type="button" class="mw-jump-mod" data-api-jump="checkDrugPaymentTicketing">Inspect flow &amp; SQL →</button>' +
          '</div>' +

          '<div class="mw-moe3 m-accent">' +
            '<div class="mw-moe3-step">3 · Pharmacy Dispensing — "OK to dispense?"</div>' +
            '<div class="mw-moe3-name mono">checkDrug<span class="mw-kw kw-ok">Clearance</span><span class="mw-kw kw-queue">ByPms</span></div>' +
            '<p class="mw-moe3-q">Ask FCS: <b>Is MOE order (or OPAS visit) cleared to dispense?</b></p>' +
            '<div class="mw-moe3-ans">' +
              retLine("out-ok", "2", "Cleared (ANY active receipt or $0)") +
              retLine("out-warn", "1", "Not cleared") +
              retLine("out-queue", "0", "Both keys missing") +
            '</div>' +
            '<p class="mw-moe3-diff"><b>Remember:</b> Only MOE API that also accepts <span class="mono">opasApptSeq</span> (when MOE is null) and clears on <b>any</b> active debit receipt (even partial).</p>' +
            '<button type="button" class="mw-jump-mod" data-api-jump="checkDrugClearanceByPms">Inspect flow &amp; SQL →</button>' +
          '</div>' +
        '</div>' +
      '</section>'
    );
  }

  function renderComparisonCard() {
    return (
      '<section class="mw-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">1 · PMS Clearance &amp; Check APIs — At a glance</p>' +
            '<h2>Exact differences between the 5 PMS check endpoints</h2>' +
          '</div>' +
          '<span class="mw-pill">Oracle FCS DB · 5 PMS check APIs</span>' +
        '</div>' +
        '<div class="mw-callout mw-callout-warn">' +
          '<strong>#1 Thing to Warn PMS About: <code>checkClearanceTicketing</code> vs <code>checkDrugPaymentTicketing</code> have OPPOSITE Y/N meanings!</strong>' +
          '<ul>' +
            '<li><span class="mono">checkClearanceTicketing</span> → <span class="mw-out out-ok">"Y"</span> = <b>CLEARED</b> (no payment needed), <span class="mw-out out-warn">"N"</span> = Not cleared / not found.</li>' +
            '<li><span class="mono">checkDrugPaymentTicketing</span> → <span class="mw-out out-ok">"Y"</span> = <b>NEEDS PAYMENT</b> (eligible for Scan &amp; Pay, OR not yet synced to FCS!), <span class="mw-out out-warn">"N"</span> = Already paid / waived / deferred / NYA / expired.</li>' +
            '<li><span class="mono">checkDrugClearanceByPms</span> → <span class="mw-out out-ok">code = 2</span> = <b>CLEARED</b> (even on partial payment if ANY active debit receipt exists!), <span class="mw-out out-warn">code = 1</span> = Not cleared, <span class="mw-out out-queue">code = 0</span> = Missing input.</li>' +
          '</ul>' +
        '</div>' +
        '<div class="mw-svg-wrap">' + renderOverviewSvg() + '</div>' +
        '<div class="mw-table-wrap">' +
          '<table class="plain mw-table mw-cmp-table">' +
            '<thead><tr>' +
              '<th>Endpoint (POST /fcs/pms/...)</th>' +
              '<th>Business Question</th>' +
              '<th>Required Input</th>' +
              '<th>Response &amp; Meaning</th>' +
              '<th>If Not in FCS DB</th>' +
              '<th>Partial Payment</th>' +
              '<th>Live OPAS?</th>' +
              '<th>DB Write?</th>' +
            '</tr></thead>' +
            '<tbody>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-api-jump="checkClearanceTicketing">checkClearanceTicketing</button></td>' +
                '<td>Is MOE drug cleared for ticketing?</td>' +
                '<td class="mono">patHospcode<br>moeOrdNo</td>' +
                '<td><div class="mw-ret-key mono">out_result</div>' + retLine("out-ok", "Y", "Cleared") + retLine("out-warn", "N", "Not cleared") + '</td>' +
                '<td>' + retLine("out-warn", "N", "Exits immediately") + '<div class="mw-small">Skips OPAS check</div></td>' +
                '<td>' + retLine("out-warn", "N", "O/S > 0") + '<div class="mw-small">Checks charge - rcpt &lt;= 0</div></td>' +
                '<td>Yes, if N &amp; NYA hdr &amp; PMSDCC≠N</td>' +
                '<td>Log only (&gt;=2s)</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-api-jump="checkDrugClearanceByPms">checkDrugClearanceByPms</button></td>' +
                '<td>Is MOE drug or OPAS attn cleared for dispensing?</td>' +
                '<td class="mono">patHospcode<br>moeOrdNo <em>or</em><br>opasApptSeq</td>' +
                '<td><div class="mw-ret-key mono">code</div>' + retLine("out-ok", "2", "Cleared") + retLine("out-warn", "1", "Not cleared") + retLine("out-queue", "0", "Missing input") + '</td>' +
                '<td>' + retLine("out-warn", "1", "Not cleared") + '<div class="mw-small">MOE checks OPAS NYA first</div></td>' +
                '<td>' + retLine("out-ok", "2", "Cleared") + '<div class="mw-small">Any active IS+D receipt counts</div></td>' +
                '<td>MOE: Yes (NYA hdr)<br>Attn: No</td>' +
                '<td>MOE: every call<br>Attn: &gt;=2s</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-api-jump="checkDrugPaymentTicketing">checkDrugPaymentTicketing</button></td>' +
                '<td>Should Scan &amp; Pay collect payment for this MOE?</td>' +
                '<td class="mono">patHospcode<br>moeOrdNo</td>' +
                '<td><div class="mw-ret-key mono">out_result</div>' + retLine("out-ok", "Y", "Needs payment") + retLine("out-warn", "N", "Skip / no pay") + '</td>' +
                '<td>' + retLine("out-queue", "Y", "Payable (-105)") + '<div class="mw-small">Intentional override</div></td>' +
                '<td>' + retLine("out-ok", "Y", "Allowed") + '<div class="mw-small">While O/S &gt; 0</div></td>' +
                '<td>Yes (if appt_seq &gt; 0)</td>' +
                '<td><b>Yes:</b> waiver adj + <span class="mono">fc_sdc_txn_index</span> (payha_flg=P)</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-api-jump="checkSfiClearanceByPms">checkSfiClearanceByPms</button></td>' +
                '<td>Is this SFI invoice paid / cleared?</td>' +
                '<td class="mono">invoiceNo<br><span class="mw-small">(15-char padded)</span></td>' +
                '<td><div class="mw-ret-key mono">code + receipt</div>' + retLine("out-ok", "2", "Cleared") + retLine("out-warn", "1", "Not cleared") + retLine("out-queue", "0", "Not found") + retLine("out-warn", "-1", "Format / err") + '</td>' +
                '<td>' + retLine("out-queue", "0", "Not found") + '<div class="mw-small">If absent in new_sfi_invoice too</div></td>' +
                '<td>' + retLine("out-warn", "1", "Not cleared") + '<div class="mw-small">Net charge &gt; receipt_amt</div></td>' +
                '<td>No (checks HASFICHK + HA pay code)</td>' +
                '<td>Logs every call to <span class="mono">pms_sfi_access_new_log</span></td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-api-jump="checkDowntimeReceiptNo">checkDowntimeReceiptNo</button></td>' +
                '<td>Is downtime receipt / SFI invoice valid to link?</td>' +
                '<td class="mono">hospcode<br>searchType (R/I)<br>searchValue, hkid</td>' +
                '<td><div class="mw-ret-key mono">code + message</div>' + retLine("out-ok", "1", "OK / valid") + retLine("out-queue", "0", "Not found") + retLine("out-warn", "-1", "Sys error") + retLine("out-warn", "-2", "Mismatch") + '</td>' +
                '<td>' + retLine("out-queue", "0", "Not found") + '</td>' +
                '<td>N/A</td>' +
                '<td>No (checks <span class="mono">fc_sfi_attn.hkid</span>)</td>' +
                '<td>None (read-only SP)</td>' +
              '</tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>'
    );
  }

  function renderApiDetail(api, c) {
    var reqStr = api.reqJson(c);
    var resStr = api.resJson(c);
    var sqlBlocks = api.sqls(c).map(function (s, idx) {
      var id = "mw-sql-" + api.id + "-" + idx;
      var badgeHtml = s.badge
        ? '<span class="mw-out ' + (s.badgeCls || "out-ok") + ' mono">→ ' + esc(s.badge) + "</span> "
        : "";
      return (
        '<div class="mw-sql-card">' +
          '<div class="mw-sql-head">' +
            '<div>' +
              '<h4>' + badgeHtml + esc(s.title) + '</h4>' +
              '<p>' + esc(s.desc) + '</p>' +
            '</div>' +
            '<button type="button" class="mw-copy-btn" data-copy-id="' + id + '">Copy SQL</button>' +
          '</div>' +
          '<pre class="sql mw-sql-pre" id="' + id + '" data-raw="' + esc(s.sql) + '">' + highlightSql(s.sql) + '</pre>' +
        '</div>'
      );
    }).join("");

    var diagHtml = "";
    if (api.diagSql) {
      var dSql = api.diagSql(c);
      var dId = "mw-diag-" + api.id;
      diagHtml =
        '<details class="sql-fold mw-diag-fold">' +
          '<summary>Already have a specific key? Check that single record in Oracle DB</summary>' +
          '<div class="mw-sql-card" style="margin-top:8px">' +
            '<div class="mw-sql-head">' +
              '<div><h4>Single-Record Diagnostic SQL (uses keys from top bar)</h4></div>' +
              '<button type="button" class="mw-copy-btn" data-copy-id="' + dId + '">Copy SQL</button>' +
            '</div>' +
            '<pre class="sql mw-sql-pre" id="' + dId + '" data-raw="' + esc(dSql) + '">' + highlightSql(dSql) + '</pre>' +
          '</div>' +
        '</details>';
    }

    var retRows = api.returns.map(function (r) {
      return '<tr><td><span class="mw-out ' + r[1] + ' mono">' + esc(r[0]) + '</span></td><td>' + esc(r[2]) + '</td></tr>';
    }).join("");

    var tellList = api.tellPms.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("");
    var watchList = api.watchouts.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("");

    return (
      '<div class="mw-api-panel">' +
        '<div class="mw-api-banner">' +
          '<div>' +
            '<span class="mw-method">' + esc(api.method) + '</span> ' +
            '<span class="mono mw-endpoint">' + esc(api.path) + '</span>' +
            '<span class="mw-tag ' + api.badgeCls + '">' + esc(api.badge) + '</span>' +
          '</div>' +
          '<p class="mw-java-ref">Code path: <span class="mono">' + esc(api.javaEntry) + '</span></p>' +
        '</div>' +
        '<p class="mw-lead">' + esc(api.summary) + '</p>' +

        '<div class="mw-two-col">' +
          '<div class="mw-subcard">' +
            '<h3>How to Tell PMS to Use This API</h3>' +
            '<ul class="mw-bullets">' + tellList + '</ul>' +
            '<p class="mw-url-line"><b>APIM URL:</b> <span class="mono">{{gateway}}/fcs-core-genericApiServices/v1' + esc(api.path) + '</span></p>' +
            '<p class="mw-url-line"><b>Headers:</b> <span class="mono">Content-Type: application/json</span> &amp; <span class="mono">x-gateway-apikey: &lt;key&gt;</span></p>' +
          '</div>' +
          '<div class="mw-subcard">' +
            '<div class="mw-json-pair">' +
              '<div>' +
                '<div class="mw-json-head"><span>Sample Request Body</span><button type="button" class="mw-copy-btn" data-copy-id="mw-req-' + api.id + '">Copy JSON</button></div>' +
                '<pre class="sql mw-json-pre" id="mw-req-' + api.id + '" data-raw="' + esc(reqStr) + '">' + esc(reqStr) + '</pre>' +
              '</div>' +
              '<div>' +
                '<div class="mw-json-head"><span>Sample Response</span></div>' +
                '<pre class="sql mw-json-pre">' + esc(resStr) + '</pre>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<h3 class="mw-sec-h">Return Values &amp; Exact Meaning</h3>' +
        '<div class="mw-table-wrap">' +
          '<table class="plain mw-table"><thead><tr><th style="width:240px">Return Value</th><th>Meaning</th></tr></thead><tbody>' + retRows + '</tbody></table>' +
        '</div>' +

        '<h3 class="mw-sec-h">Decision Flow (Oracle FCS)</h3>' +
        '<div class="mw-svg-wrap">' + api.svg() + '</div>' +

        '<h3 class="mw-sec-h">Find Test Records in FCS Oracle DB (By Expected Response)</h3>' +
        '<p class="mw-note" style="margin:0 0 8px">Run these queries for hospital <span class="mono">' + esc(c.hosp) + '</span> to pick real records that trigger each API response (adjust the <span class="mono">SYSDATE - N</span> window if SIT has older data).</p>' +
        '<div class="mw-sql-list">' + sqlBlocks + '</div>' +
        diagHtml +

        '<div class="mw-callout mw-callout-info">' +
          '<strong>Code Watchouts &amp; Edge Cases</strong>' +
          '<ul>' + watchList + '</ul>' +
        '</div>' +
      '</div>'
    );
  }

  function renderDeepDiveCard(c) {
    var tabs = PMS_APIS.map(function (api) {
      var on = api.id === state.activeApi ? " on" : "";
      return (
        '<button type="button" class="mw-tab' + on + '" data-api-tab="' + api.id + '">' +
          '<span>' + esc(api.tab) + '</span>' +
          '<span class="mw-tag ' + api.badgeCls + '">' + esc(api.badge) + '</span>' +
        '</button>'
      );
    }).join("");

    var cur = PMS_APIS.filter(function (a) { return a.id === state.activeApi; })[0] || PMS_APIS[0];

    return (
      '<section class="mw-card" id="mw-deep-dive">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">2 · Step-by-step usage, flowchart &amp; DB SQL</p>' +
            '<h2>Pick a PMS API to inspect request format, decision logic &amp; Oracle SQL</h2>' +
          '</div>' +
          '<span class="mw-pill">5 PMS check APIs</span>' +
        '</div>' +
        '<div class="mw-tabs" role="tablist">' + tabs + '</div>' +
        '<div id="mw-api-body">' + renderApiDetail(cur, c) + '</div>' +
      '</section>'
    );
  }

  function buildHospSql(c) {
    var h = sqlEsc(c.hosp);
    return (
      "-- Check dispensing hospital (disp_hosp) → OPAS hospital (opas_hosp) mapping used by SFI APIs\n" +
      "SELECT disp_hosp, opas_hosp, effective_dte, upd_dtm\n" +
      "FROM fc_sfi_disp_hosp_mapping\n" +
      "WHERE disp_hosp = '" + sqlEsc(c.sfi.dispHosp) + "'\n" +
      "   OR opas_hosp = '" + h + "'\n" +
      "ORDER BY effective_dte DESC;"
    );
  }

  function renderPmsGuideCard(c) {
    var hospSql = buildHospSql(c);
    return (
      '<section class="mw-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">3 · Integration rules to share with PMS</p>' +
            '<h2>Common rules: MOE/Refill numbers, SFI 15-char format, response codes &amp; SFI hospital mapping</h2>' +
          '</div>' +
          '<span class="mw-pill">Copy-ready checklist for PMS</span>' +
        '</div>' +

        '<div class="mw-two-col">' +
          '<div class="mw-subcard">' +
            '<h3>MOE Order &amp; Drug Refill Rules (<span class="mono">MoeOrderUtil</span>)</h3>' +
            '<table class="plain mw-table">' +
              '<thead><tr><th>Type</th><th>Input Digits</th><th>Example</th><th>Stored in DB</th></tr></thead>' +
              '<tbody>' +
                '<tr><td>Standard MOE</td><td>9 digits</td><td class="mono">230003286</td><td class="mono">230003286</td></tr>' +
                '<tr><td>Standard MOE + chk</td><td>10 digits (not starting w/ 1)</td><td class="mono">2300032867</td><td class="mono">230003286 (last stripped)</td></tr>' +
                '<tr><td>Drug Refill</td><td>10 digits (starts w/ 1)</td><td class="mono">1234567890</td><td class="mono">1234567890 (refill=Y)</td></tr>' +
                '<tr><td>Drug Refill + chk</td><td>11 digits (starts w/ 1)</td><td class="mono">12345678901</td><td class="mono">1234567890 (last stripped)</td></tr>' +
              '</tbody>' +
            '</table>' +
            '<p class="mw-note">PMS does not need to compute a check digit — checksum validation is disabled for PMS, and any 10th/11th check digit is stripped automatically.</p>' +
          '</div>' +
          '<div class="mw-subcard">' +
            '<h3>SFI Invoice 15-Char Format &amp; Response Envelope</h3>' +
            '<table class="plain mw-table">' +
              '<thead><tr><th>Position</th><th>Length</th><th>Meaning</th><th>Example (<span class="mono">IVH 26100000001</span>)</th></tr></thead>' +
              '<tbody>' +
                '<tr><td class="mono">1</td><td>1</td><td>Fixed prefix</td><td class="mono">I</td></tr>' +
                '<tr><td class="mono">2 – 4</td><td>3</td><td>Dispensing hosp (right-padded w/ space!)</td><td class="mono">"VH " or "QEH"</td></tr>' +
                '<tr><td class="mono">5 – 6</td><td>2</td><td>2-digit invoice year</td><td class="mono">26</td></tr>' +
                '<tr><td class="mono">7 – 15</td><td>9</td><td>9-digit invoice no (3/4 prefix = downtime)</td><td class="mono">100000001</td></tr>' +
              '</tbody>' +
            '</table>' +
            '<p class="mw-note"><b>Common envelope codes:</b> <span class="mono">0</span>=ok, <span class="mono">900</span>=SP Error, <span class="mono">901</span>=Servlet Error, <span class="mono">913</span>=OPAS Service Error, <span class="mono">998</span>=Token Error, <span class="mono">999</span>=Unexpected Exception.</p>' +
          '</div>' +
        '</div>' +

        '<div class="mw-sql-card" style="margin-top:12px">' +
          '<div class="mw-sql-head">' +
            '<div>' +
              '<h4>Check SFI Dispensing Hospital Mapping (fc_sfi_disp_hosp_mapping)</h4>' +
              '<p>SFI clearance and downtime APIs map <span class="mono">disp_hosp</span> (from PMS) to <span class="mono">opas_hosp</span> before checking FCS tables and <span class="mono">HASFICHK</span>.</p>' +
            '</div>' +
            '<button type="button" class="mw-copy-btn" data-copy-id="mw-sql-hosp">Copy SQL</button>' +
          '</div>' +
          '<pre class="sql mw-sql-pre" id="mw-sql-hosp" data-raw="' + esc(hospSql) + '">' + highlightSql(hospSql) + '</pre>' +
        '</div>' +
      '</section>'
    );
  }

  function renderAll() {
    var c = ctx();
    root.innerHTML =
      '<div class="mw-page mw-wrap">' +
        renderParamBar(c) +
        renderMoeMemoryCard() +
        renderComparisonCard() +
        renderDeepDiveCard(c) +
        renderPmsGuideCard(c) +
      '</div>';
    bindInputs();
  }

  function updateDynamicParts() {
    var c = ctx();
    var strip = root.querySelector(".mw-parse-strip");
    if (strip) {
      strip.innerHTML =
        '<span class="mw-parse-pill ' + (c.moe.valid ? "ok" : "warn") + '">MOE: ' + esc(c.moe.msg) + '</span>' +
        '<span class="mw-parse-pill ' + (c.sfi.valid ? "ok" : "warn") + '">SFI: ' + esc(c.sfi.msg) + '</span>';
    }
    var cur = PMS_APIS.filter(function (a) { return a.id === state.activeApi; })[0] || PMS_APIS[0];
    var body = document.getElementById("mw-api-body");
    if (body) body.innerHTML = renderApiDetail(cur, c);
    var hospEl = document.getElementById("mw-sql-hosp");
    if (hospEl) {
      var hospSql = buildHospSql(c);
      hospEl.setAttribute("data-raw", hospSql);
      hospEl.innerHTML = highlightSql(hospSql);
    }
  }

  function bindInputs() {
    var map = [
      ["mw-hosp", "patHosp"],
      ["mw-moe", "moeRaw"],
      ["mw-appt", "apptSeq"],
      ["mw-sfi", "sfiInv"],
      ["mw-sv", "searchVal"]
    ];
    map.forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (!el) return;
      el.addEventListener("input", function () {
        state[pair[1]] = el.value;
        updateDynamicParts();
      });
    });
  }

  function copyText(text, btn) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { flashBtn(btn); }, function () { fallbackCopy(text, btn); });
    } else {
      fallbackCopy(text, btn);
    }
  }

  function fallbackCopy(text, btn) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); flashBtn(btn); } catch (e) {}
    document.body.removeChild(ta);
  }

  function flashBtn(btn) {
    if (!btn) return;
    var orig = btn.textContent;
    btn.textContent = "Copied!";
    btn.classList.add("copied");
    setTimeout(function () {
      btn.textContent = orig;
      btn.classList.remove("copied");
    }, 1200);
  }

  root.addEventListener("click", function (e) {
    var tab = e.target.closest("[data-api-tab]");
    if (tab) {
      state.activeApi = tab.getAttribute("data-api-tab");
      root.querySelectorAll("[data-api-tab]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-api-tab") === state.activeApi);
      });
      var cur = PMS_APIS.filter(function (a) { return a.id === state.activeApi; })[0];
      if (cur) document.getElementById("mw-api-body").innerHTML = renderApiDetail(cur, ctx());
      return;
    }

    var jump = e.target.closest("[data-api-jump]");
    if (jump) {
      state.activeApi = jump.getAttribute("data-api-jump");
      root.querySelectorAll("[data-api-tab]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-api-tab") === state.activeApi);
      });
      var curJ = PMS_APIS.filter(function (a) { return a.id === state.activeApi; })[0];
      if (curJ) document.getElementById("mw-api-body").innerHTML = renderApiDetail(curJ, ctx());
      var target = document.getElementById("mw-deep-dive");
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    var samp = e.target.closest("[data-sample]");
    if (samp) {
      var which = samp.getAttribute("data-sample");
      if (which === "moe") {
        state.patHosp = "VH";
        state.moeRaw = "230003286";
        state.activeApi = "checkClearanceTicketing";
      } else if (which === "refill") {
        state.patHosp = "VH";
        state.moeRaw = "12345678901";
        state.activeApi = "checkDrugPaymentTicketing";
      } else if (which === "sfi") {
        state.patHosp = "VH";
        state.sfiInv = "IVH 26100000001";
        state.activeApi = "checkSfiClearanceByPms";
      }
      var elH = document.getElementById("mw-hosp");
      var elM = document.getElementById("mw-moe");
      var elS = document.getElementById("mw-sfi");
      if (elH) elH.value = state.patHosp;
      if (elM) elM.value = state.moeRaw;
      if (elS) elS.value = state.sfiInv;
      root.querySelectorAll("[data-api-tab]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-api-tab") === state.activeApi);
      });
      updateDynamicParts();
      return;
    }

    var cp = e.target.closest("[data-copy-id]");
    if (cp) {
      var el = document.getElementById(cp.getAttribute("data-copy-id"));
      if (el) copyText(el.getAttribute("data-raw") || el.textContent, cp);
    }
  });

  renderAll();
})();
