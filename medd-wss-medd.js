(function () {
  var root = document.getElementById("view-medd-wss-medd");
  if (!root) return;

  var SVG_DEFS =
    '<defs>' +
      '<marker id="md-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />' +
      '</marker>' +
    '</defs>';

  var state = {
    chargeNum: "100001450146",
    patHosp: "VH",
    patKey: "92982388",
    receiptNo: "DLY0000123",
    orderNum: "VH 230003286",
    activeTab: "checkMeddClearance"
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
          /\b(SELECT|DISTINCT|FROM|WHERE|AND|OR|LEFT|INNER|JOIN|ON|IN|NOT|IS|NULL|ORDER|BY|DESC|ASC|AS|CASE|WHEN|THEN|ELSE|END|COUNT|MAX|NVL|UPPER|TRIM|LPAD|SUBSTR|TO_CHAR|SYSTIMESTAMP|SYSDATE|FETCH|FIRST|ROWS|ROW|ONLY)\b/g,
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
    var out = '<path class="edge ' + (cls || "") + '" d="' + d + '" marker-end="url(#md-arr)" />';
    if (label) {
      out += '<text class="elabel" x="' + lx + '" y="' + ly + '" text-anchor="' + (anchor || "middle") + '">' + esc(label) + "</text>";
    }
    return out;
  }

  function retLine(cls, code, text) {
    return '<div class="mw-ret-line"><span class="mw-out ' + cls + ' mono">' + esc(code) + '</span> ' + esc(text) + "</div>";
  }

  function parseOrderMoe(orderNum) {
    var raw = String(orderNum || "").trim();
    var digits = raw.length > 3 ? raw.slice(3).trim() : raw;
    if (!/^[0-9]+$/.test(digits)) return { valid: false, stored: "230003286", msg: "Expects 3-char prefix + digits (e.g. 'VH 230003286')" };
    var refill = digits.charAt(0) === "1";
    var stored = digits;
    if (refill && digits.length === 11) stored = digits.slice(0, 10);
    else if (!refill && digits.length === 10) stored = digits.slice(0, 9);
    return {
      valid: true,
      stored: stored,
      msg: "orderNum.substring(3) → DB moe_order_no = " + stored + (refill ? " (refill=Y)" : " (refill=N)")
    };
  }

  function ctx() {
    var cn = String(state.chargeNum || "").trim() || "100001450146";
    var h = (state.patHosp || "VH").trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || "VH";
    var pk = String(state.patKey || "").trim() || "92982388";
    var rc = String(state.receiptNo || "").trim() || "DLY0000123";
    var ord = String(state.orderNum || "").trim() || "VH 230003286";
    var moe = parseOrderMoe(ord);
    return { chargeNum: cn, hosp: h, patKey: pk, receiptNo: rc, orderNum: ord, moe: moe };
  }

  // ---------- 1. END-TO-END MEDD LIFECYCLE SVG ----------
  function renderLifecycleSvg() {
    return (
      '<svg class="mw-svg" viewBox="0 0 1080 340" role="img" aria-label="MEDD payment lifecycle flowchart">' +
        SVG_DEFS +
        '<rect class="lane-bg" x="8" y="8" width="1064" height="324" rx="12" />' +
        '<text class="lane-title t-accent" x="24" y="31">MEDD DELIVERY PAYMENT LIFECYCLE · ALL 8 /fcs/medd/... ENDPOINTS</text>' +

        svgBox(20, 54, 210, 74, "n-accent", ["1. Fetch Order Detail", "POST /getMeddOrderDetailPayha", "Calls MEDD API + logs row", "Reads fc_drug_charging.service_dtm"]) +
        svgBox(268, 54, 224, 74, "n-decision", ["2. Validate & Reserve Txn No", "POST /checkMeddPaymentPayha", "Validates ID/patKey/price/status=A", "Issues fcsMeddTxnNo (DLYxxxxxxx)"]) +

        svgBox(534, 42, 240, 56, "n-ok", ["3A. PayHA Save", "POST /saveMeddPaymentPayha", "IMM Encounter + Payment + PATCH"]) +
        svgBox(534, 110, 240, 58, "n-ok", ["3B. Counter / Kiosk Save", "POST /saveMeddPayment", "Wraps 3A + txnHospCode + OC/CR ep"]) +
        svgBox(534, 180, 240, 56, "n-queue", ["3C. PMS Save", "POST /saveMeddPaymentPms", "IMM Encounter ONLY (no Pay IMM)"]) +

        svgBox(818, 46, 236, 72, "n-accent", ["4. Receipt Image / PDF", "POST /retrieveMeddReceipt", "inIsImage='Y' → PNG (+txns_ep)", "else → PDF (optional password)"]) +
        svgBox(818, 134, 236, 72, "n-decision", ["5. Clearance Check", "POST /checkMeddClearance", "Reads fc_payha_drug_delivery_txns", "Y=Cleared · X=Canc+Ref · N=Unpaid"]) +
        svgBox(818, 222, 236, 78, "n-warn", ["6. Cancel Receipt", "POST /updateMeddStatus", "status='C', cancelDtm=NOW", "Sends IMM Cancel → toPBRCCancel=Y"]) +

        svgBox(20, 198, 472, 102, "n-muted", [
          "Oracle Tables Behind All MEDD APIs",
          "• fc_payha_drug_delivery_log — Every get/check call; MAX(txnid) generates DLYxxxxxxx",
          "• fc_payha_drug_delivery_txns — Payment record, status (Y/C), txnstatus, toMedd/toPBRC",
          "• fc_payha_drug_delivery_txns_ep — Octopus (OC) & Credit Card (CR) slip fields (Counter/Kiosk)",
          "• fc_drug_charging & fc_opas_attn — MOE service_dtm / pay_cde / spec fallback"
        ]) +

        svgEdge("M 230 91 L 266 91", "e-accent") +
        svgEdge("M 492 78 L 512 78 L 512 70 L 532 70", "e-ok") +
        svgEdge("M 492 91 L 512 91 L 512 139 L 532 139", "e-ok") +
        svgEdge("M 492 104 L 512 104 L 512 208 L 532 208", "e-queue") +

        svgEdge("M 774 82 L 816 82", "e-accent") +
        svgEdge("M 774 146 L 796 146 L 796 170 L 816 170", "e-accent") +
        svgEdge("M 774 208 L 796 208 L 796 260 L 816 260", "e-warn") +
      "</svg>"
    );
  }

  // ---------- 2. DEEP-DIVE TABS FOR ALL 8 MEDD ENDPOINTS ----------
  var MEDD_TABS = [
    {
      id: "checkMeddClearance",
      tab: "1 · checkMeddClearance",
      badge: "Y / X / N",
      badgeCls: "tag-ok",
      method: "POST",
      path: "/fcs/medd/checkMeddClearance",
      javaEntry: "MeddPaymentServlet.checkMeddClearance → CheckMeddClearanceController",
      summary: "Checks whether a MEDD medication delivery fee has been paid, cancelled & refunded, or not yet cleared in fc_payha_drug_delivery_txns.",
      usage: [
        "Pass only meddChargeNum (string, e.g. \"100001450146\").",
        "Reads status and txnstatus from fc_payha_drug_delivery_txns by meddChargeNum.",
        "Returns result.out_result with THREE possible values: \"Y\" (Cleared), \"X\" (Cancelled + refunded/MI), or \"N\" (Not cleared / not found).",
        "Note: Even if status = 'C' (cancelled in FCS), if txnstatus is still NULL/blank, it still returns \"Y\" until PBRC sets txnstatus to CC/RF/MI!"
      ],
      reqJson: function (c) {
        return JSON.stringify({ meddChargeNum: c.chargeNum }, null, 2);
      },
      resJson: function () {
        return JSON.stringify({ code: 0, msg: "ok", result: { out_result: "Y" } }, null, 2);
      },
      returns: [
        ["out_result = \"Y\"", "out-ok", "Cleared — status IN ('Y', 'C') AND txnstatus IS NULL / blank."],
        ["out_result = \"X\"", "out-queue", "Cancelled & Refunded / Reversed — status = 'C' AND txnstatus IN ('CC', 'RF', 'MI')."],
        ["out_result = \"N\"", "out-warn", "Not Cleared — No row found in fc_payha_drug_delivery_txns, OR status = 'Y' with txnstatus IN ('CC', 'RF', 'MI'), OR any other status."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1060 286" role="img" aria-label="checkMeddClearance flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1044" height="270" rx="12" />' +
            '<text class="lane-title t-write" x="24" y="31">FLOW · POST /fcs/medd/checkMeddClearance (CheckMeddClearanceController)</text>' +

            svgBox(22, 102, 224, 72, "n-accent", ["1. Query Oracle Table", "fc_payha_drug_delivery_txns", "WHERE meddchargenum = ?", "Read status & txnstatus"]) +

            svgBox(314, 42, 316, 58, "n-decision", ["status IN ('Y', 'C')", "AND txnstatus IS NULL / blank"]) +
            svgBox(314, 114, 316, 58, "n-decision", ["status = 'C'", "AND txnstatus IN ('CC', 'RF', 'MI')"]) +
            svgBox(314, 186, 316, 62, "n-decision", ["No row found, OR", "status = 'Y' & txnstatus IN ('CC','RF','MI')", "OR other status"]) +

            svgBox(716, 42, 304, 58, "n-ok", ["Return out_result = \"Y\"", "Delivery payment cleared"]) +
            svgBox(716, 114, 304, 58, "n-queue", ["Return out_result = \"X\"", "Cancelled & refunded / reversed"]) +
            svgBox(716, 186, 304, 62, "n-warn", ["Return out_result = \"N\"", "Not cleared / not found"]) +

            svgEdge("M 246 124 L 278 124 L 278 71 L 312 71", "e-ok") +
            svgEdge("M 246 138 L 312 138", "e-queue") +
            svgEdge("M 246 152 L 278 152 L 278 217 L 312 217", "e-warn") +

            svgEdge("M 630 71 L 714 71", "e-ok", "Match", 672, 63) +
            svgEdge("M 630 143 L 714 143", "e-queue", "Match", 672, 135) +
            svgEdge("M 630 217 L 714 217", "e-warn", "Else", 672, 209) +
          "</svg>"
        );
      },
      sqls: function (c) {
        var cn = sqlEsc(c.chargeNum);
        return [
          {
            title: "Check MEDD Clearance & Predict out_result (Y / X / N)",
            desc: "Queries fc_payha_drug_delivery_txns with the exact status + txnstatus matrix from CheckMeddClearanceController.",
            sql:
              "SELECT meddchargenum, pathospcode, hospcode, ordernum, casenum,\n" +
              "       receiptno, deliveryprice, paymentmeans,\n" +
              "       status, txnstatus, updatedtm, canceldtm,\n" +
              "       tomeddstatus, topbrcstatus, topbrccancel,\n" +
              "       CASE\n" +
              "         WHEN UPPER(status) IN ('Y', 'C') AND TRIM(NVL(txnstatus, '')) IS NULL\n" +
              "           THEN 'Y (Cleared)'\n" +
              "         WHEN UPPER(status) = 'C' AND UPPER(TRIM(txnstatus)) IN ('CC', 'RF', 'MI')\n" +
              "           THEN 'X (Cancelled + CC/RF/MI)'\n" +
              "         ELSE 'N (Not cleared)'\n" +
              "       END AS predicted_out_result\n" +
              "FROM fc_payha_drug_delivery_txns\n" +
              "WHERE meddchargenum = '" + cn + "'\n" +
              "ORDER BY updatedtm DESC;"
          }
        ];
      },
      watchouts: [
        "Look closely at line 32 of CheckMeddClearanceController: `status = 'C'` with blank `txnstatus` still returns `\"Y\"` until PBRC feeds back `txnstatus` (`CC`, `RF`, or `MI`), at which point it switches to `\"X\"`.",
        "In the `status = 'Y'` + `txnstatus IN ('CC','RF','MI')` branch (line 39), the debug log says `returning X` but the code puts `\"N\"` into `out_result`."
      ]
    },
    {
      id: "orderAndCheckPayha",
      tab: "2 · getMeddOrderDetail & checkMeddPayment",
      badge: "Pre-payment · DLY#",
      badgeCls: "tag-accent",
      method: "POST",
      path: "/fcs/medd/getMeddOrderDetailPayha  &  /fcs/medd/checkMeddPaymentPayha",
      javaEntry: "GetMeddOrderDetailPayhaController  &  CheckMeddPaymentPayhaController",
      summary: "The two pre-payment calls before charging a patient: first fetch order detail + MOE service_dtm, then validate the order and reserve a unique fcsMeddTxnNo (DLY + 7-digit sequence).",
      usage: [
        "Step 1 (getMeddOrderDetailPayha): Send { meddChargeNum }. Calls live MEDD API, logs to fc_payha_drug_delivery_log, extracts MOE digits from orderNum.substring(3) to fetch MAX(service_dtm) from fc_drug_charging, and defaults blank caseNum to \"MEDD\".",
        "Step 2 (checkMeddPaymentPayha): Send meddChargeNum, meddId, patKey, deliveryPrice, patHospCode. Re-fetches live MEDD API, logs action='checkMeddPaymentPayha', checks if already settled (status='Y'), and generates fcsMeddTxnNo = 'DLY' || LPAD(MAX(txnid), 7, '0').",
        "Pass the returned fcsMeddTxnNo into saveMeddPaymentPayha / saveMeddPayment / saveMeddPaymentPms as the receipt number!"
      ],
      reqJson: function (c) {
        return JSON.stringify({
          meddChargeNum: c.chargeNum,
          meddId: "123456",
          patKey: c.patKey,
          deliveryPrice: 65,
          patHospCode: c.hosp
        }, null, 2);
      },
      resJson: function (c) {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: {
            result: "success",
            fcsMeddTxnNo: c.receiptNo
          }
        }, null, 2);
      },
      returns: [
        ["result = \"success\"", "out-ok", "Order matches live MEDD details, status = 'A', and not yet settled in FCS → returns fcsMeddTxnNo (e.g. DLY0000123)."],
        ["\"MEDD details not matched\"", "out-warn", "result = \"fail\" — Input meddId, patKey, deliveryPrice, or patHospCode did not match live MEDD API response."],
        ["\"MEDD order is not active\"", "out-warn", "result = \"fail\" — Live MEDD order status != 'A'."],
        ["\"MEDD order is already settled\"", "out-warn", "result = \"fail\" — Latest row in fc_payha_drug_delivery_txns for (patHospCode, meddChargeNum) already has status = 'Y'."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1080 306" role="img" aria-label="checkMeddPaymentPayha flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1064" height="290" rx="12" />' +
            '<text class="lane-title t-accent" x="24" y="31">FLOW · POST /fcs/medd/checkMeddPaymentPayha (Pre-Payment Validation &amp; DLY# Generation)</text>' +

            svgBox(20, 56, 178, 72, "n-accent", ["1. Call MEDD API", "meddOrderService", ".getMeddApi(chargeNum)", "Read live order fields"]) +
            svgBox(234, 56, 196, 72, "n-opas", ["2. Log & Gen DLY#", "INSERT delivery_log", "SELECT 'DLY'||LPAD(MAX(txnid),7,'0')", "(action=checkMeddPaymentPayha)"]) +
            svgBox(468, 56, 196, 72, "n-decision", ["3. Match & Active?", "meddId, patKey, price,", "patHospCode match?", "MEDD status == 'A'?"]) +
            svgBox(702, 56, 176, 72, "n-decision", ["4. Already Settled?", "fc_payha_drug_delivery_txns", "latest status == 'Y'?"]) +
            svgBox(914, 56, 140, 72, "n-ok", ["Return success", "fcsMeddTxnNo:", "DLYxxxxxxx"]) +

            svgBox(468, 196, 210, 68, "n-warn", ["Return fail", "MEDD details not matched", "or MEDD order is not active"]) +
            svgBox(702, 196, 210, 68, "n-warn", ["Return fail", "MEDD order is already settled"]) +

            svgBox(20, 196, 410, 68, "n-muted", ["Optional FCS Attendance Fallback (non-HN/AE cases)", "If pasSpecCode/pasPayCode is null or pasApptSeq = -1,", "looks up fc_opas_attn via orderNum.substring(3) (supports refill!)"]) +

            svgEdge("M 198 92 L 232 92", "e-accent") +
            svgEdge("M 430 92 L 466 92", "e-accent") +
            svgEdge("M 664 92 L 700 92", "e-ok", "Yes", 682, 84) +
            svgEdge("M 566 128 L 566 194", "e-warn", "No", 576, 162, "start") +
            svgEdge("M 878 92 L 912 92", "e-ok", "No", 895, 84) +
            svgEdge("M 790 128 L 790 194", "e-warn", "Yes", 800, 162, "start") +
          "</svg>"
        );
      },
      sqls: function (c) {
        var cn = sqlEsc(c.chargeNum);
        var h = sqlEsc(c.hosp);
        var m = c.moe.stored;
        return [
          {
            title: "Check Delivery Log & Generated DLY Receipt No (fc_payha_drug_delivery_log)",
            desc: "Shows every getMeddOrderDetailPayha and checkMeddPaymentPayha call plus the generated DLYxxxxxxx transaction number.",
            sql:
              "SELECT txnid, 'DLY' || LPAD(TO_CHAR(txnid), 7, '0') AS generated_dly_no,\n" +
              "       in_action, called_dtm, in_meddchargenum, pathospcode,\n" +
              "       patkey, ordernum, casenum, pasapptseq, paspaycode,\n" +
              "       passpeccode, deliveryprice, status\n" +
              "FROM fc_payha_drug_delivery_log\n" +
              "WHERE in_meddchargenum = '" + cn + "'\n" +
              "ORDER BY called_dtm DESC;"
          },
          {
            title: "Check Linked MOE Drug Charging Row (fc_drug_charging)",
            desc: "getMeddOrderDetailPayha reads MAX(service_dtm) using orderNum.substring(3) normalized by MoeOrderUtil.",
            sql:
              "SELECT hospital_cde, moe_order_no, case_no, service_dtm, status_cde, charge_amt\n" +
              "FROM fc_drug_charging\n" +
              "WHERE hospital_cde = '" + h + "'\n" +
              "  AND moe_order_no = " + m + "\n" +
              "ORDER BY service_dtm DESC;"
          }
        ];
      },
      watchouts: [
        "MEDD `orderNum` includes a 3-character hospital prefix (e.g. `\"VH 230003286\"` or `\"VH 1234567890\"` for refills). The service strips the first 3 characters and applies `MoeOrderUtil` before querying `fc_drug_charging`.",
        "If `caseNum` from MEDD is blank or `\"null\"`, FCS substitutes `\"MEDD\"` as the default case number."
      ]
    },
    {
      id: "saveMeddPaymentGroup",
      tab: "3 · saveMeddPayment (PayHA / Counter / PMS)",
      badge: "3 Save APIs",
      badgeCls: "tag-ok",
      method: "POST",
      path: "/fcs/medd/saveMeddPaymentPayha  |  /saveMeddPayment  |  /saveMeddPaymentPms",
      javaEntry: "SaveMeddPaymentPayhaController  |  SaveMeddPaymentController  |  SaveMeddPaymentPmsController",
      summary: "Three sibling endpoints that record a MEDD delivery payment in fc_payha_drug_delivery_txns, send IMM messages to PBRC, and PATCH the MEDD API — differing in IMM Payment and card slip storage.",
      usage: [
        "saveMeddPaymentPayha (PayHA / HA Go): Inserts txns (status='Y'), sends BOTH IMM Encounter Service AND IMM Payment (sets toPBRCStatus='Y' only when BOTH ACK), then PATCHes MEDD API (HTTP 200 → toMeddStatus='Y').",
        "saveMeddPayment (Counter / Kiosk): Calls saveMeddPaymentPayha first, then updates txnHospCode, and if paymentMeans is OC (Octopus) or CR (Credit Card), inserts full terminal/card slip into fc_payha_drug_delivery_txns_ep.",
        "saveMeddPaymentPms (PMS): Same DB save & MEDD PATCH, EXCEPT passes sendPayment=false to IMM (sends IMM Encounter Service ONLY, NO IMM Payment; sets toPBRCStatus='Y' when Encounter ACKs).",
        "Fallback defaults logged in defaultUsed: DP (payCode defaulted to 'EP1'), DS (specialty defaulted to eisServiceType='N' / eisSpecialty='PHAR'), DC (blank caseNum defaulted to 'MEDD')."
      ],
      reqJson: function (c) {
        return JSON.stringify({
          meddChargeNum: c.chargeNum,
          meddId: "123456",
          patKey: c.patKey,
          patHospCode: c.hosp,
          txnHospCode: c.hosp,
          orderNum: c.orderNum,
          invoiceNum: "INV2600001",
          deliveryPrice: 65,
          fcsMeddTxnNo: c.receiptNo,
          inMobilerpt: "M260000123",
          paymentMeans: "MA",
          txnWs: "PAYHA",
          txnUser: "PAYHA"
        }, null, 2);
      },
      resJson: function (c) {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: {
            result: "success",
            receipt_no: c.receiptNo
          }
        }, null, 2);
      },
      returns: [
        ["result = \"success\"", "out-ok", "Saved into fc_payha_drug_delivery_txns (status='Y') and returns receipt_no (= fcsMeddTxnNo). Note: returns success even if IMM or MEDD PATCH failed (check toPBRCStatus / toMeddStatus in DB!)."],
        ["\"MEDD details not matched\"", "out-warn", "result = \"fail\" — Input meddId, patKey, deliveryPrice, patHospCode, orderNum, or invoiceNum did not match live MEDD API."],
        ["\"MEDD order is already settled\"", "out-warn", "result = \"fail\" — Latest fc_payha_drug_delivery_txns row already has status = 'Y'."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1080 342" role="img" aria-label="saveMeddPayment comparison flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1064" height="326" rx="12" />' +
            '<text class="lane-title t-write" x="24" y="31">FLOW · DIFFERENCE BETWEEN saveMeddPaymentPayha, saveMeddPayment (Counter), AND saveMeddPaymentPms</text>' +

            svgBox(20, 50, 210, 74, "n-accent", ["1. Re-verify & Enrich", "Live MEDD API + fc_opas_attn", "Fallback: payCode→EP1 (DP)", "spec→PHAR (DS), case→MEDD (DC)"]) +
            svgBox(264, 50, 200, 74, "n-ok", ["2. Insert Transaction", "INSERT fc_payha_drug_delivery_txns", "status='Y', toMedd='N',", "toPBRC='N'"]) +

            svgBox(506, 42, 266, 68, "n-accent", ["3A. PayHA & Counter", "IMM Encounter + IMM Payment", "BOTH ACK → toPBRCStatus = 'Y'"]) +
            svgBox(506, 124, 266, 68, "n-queue", ["3B. PMS (/saveMeddPaymentPms)", "IMM Encounter ONLY (sendPayment=false)", "Encounter ACK → toPBRCStatus = 'Y'"]) +

            svgBox(812, 42, 240, 76, "n-opas", ["4. Notify MEDD API", "PATCH /medd/{chargeNum}", "HTTP 200 → toMeddStatus = 'Y'", "(Always returns success)"]) +
            svgBox(812, 134, 240, 76, "n-ok", ["5. Counter/Kiosk Extra Step", "(saveMeddPayment only)", "UPDATE txnHospCode", "If OC/CR → INSERT txns_ep"]) +

            svgBox(20, 224, 1032, 86, "n-muted", [
              "Quick Diff Matrix (Which Save API to Call)",
              "• /saveMeddPaymentPayha  → Caller: PayHA (HA Go)   | IMM: Encounter + Payment | txnHospCode: not updated | txns_ep: No",
              "• /saveMeddPayment       → Caller: Counter / Kiosk | IMM: Encounter + Payment | txnHospCode: UPDATED     | txns_ep: Yes (if OC or CR)",
              "• /saveMeddPaymentPms    → Caller: PMS             | IMM: Encounter ONLY      | txnHospCode: not updated | txns_ep: No"
            ]) +

            svgEdge("M 230 87 L 262 87", "e-accent") +
            svgEdge("M 464 76 L 504 76", "e-accent") +
            svgEdge("M 464 102 L 484 102 L 484 158 L 504 158", "e-queue") +
            svgEdge("M 772 76 L 810 76", "e-ok") +
            svgEdge("M 772 158 L 792 158 L 792 92 L 810 92", "e-queue") +
            svgEdge("M 932 118 L 932 132", "e-ok", "Counter", 942, 128, "start") +
          "</svg>"
        );
      },
      sqls: function (c) {
        var cn = sqlEsc(c.chargeNum);
        var rc = sqlEsc(c.receiptNo);
        return [
          {
            title: "Verify Saved MEDD Payment & Sync Flags (fc_payha_drug_delivery_txns)",
            desc: "Check whether toPBRCStatus='Y' (IMM ACK), toMeddStatus='Y' (MEDD PATCH 200), defaultUsed (DP/DS/DC), and EIS fields were updated.",
            sql:
              "SELECT pathospcode, txnhospcode, hospcode, meddchargenum, receiptno, inmobilerpt,\n" +
              "       ordernum, casenum, deliveryprice, paymentmeans, status, txnstatus,\n" +
              "       topbrcstatus, topbrcdtm, tomeddstatus, tomedddtm,\n" +
              "       elsservicetype, eisspecialty, eissubspecialty, defaultused,\n" +
              "       servicedtm, updatedtm, txnws, txnuser\n" +
              "FROM fc_payha_drug_delivery_txns\n" +
              "WHERE meddchargenum = '" + cn + "'\n" +
              "   OR receiptno     = '" + rc + "'\n" +
              "ORDER BY updatedtm DESC;"
          },
          {
            title: "Verify Counter / Kiosk OC or CR Card Slip (fc_payha_drug_delivery_txns_ep)",
            desc: "Populated only by POST /fcs/medd/saveMeddPayment when paymentMeans is 'OC' (Octopus) or 'CR' (Credit Card).",
            sql:
              "SELECT receiptno, termid, cardno, remainbal, cardtype, entrymode,\n" +
              "       merchant, appcode, batchno, reference, trace, aid, tc\n" +
              "FROM fc_payha_drug_delivery_txns_ep\n" +
              "WHERE receiptno = '" + rc + "';"
          }
        ];
      },
      watchouts: [
        "Even if the MEDD PATCH call fails or throws an exception, `saveMeddPaymentPayha` / `saveMeddPaymentPms` still returns `result: \"success\"` inside the `finally` block — always verify `toMeddStatus = 'Y'` and `toPBRCStatus = 'Y'` in `fc_payha_drug_delivery_txns` when troubleshooting.",
        "Card number rule: only if `cardNo` starts with `*` and length > 4 are the last 4 digits kept for IMM; otherwise `cardNo` is sent as `\"0000\"`."
      ]
    },
    {
      id: "updateMeddStatus",
      tab: "4 · updateMeddStatus (Cancel)",
      badge: "Cancel · Y/N",
      badgeCls: "tag-warn",
      method: "POST",
      path: "/fcs/medd/updateMeddStatus",
      javaEntry: "MeddPaymentServlet.updateMeddStatus → UpdateMeddStatusController",
      summary: "Cancels a MEDD delivery receipt in fc_payha_drug_delivery_txns (sets status='C' and cancelDtm) and sends an IMM cancellation message to PBRC.",
      usage: [
        "Pass meddChargeNum, patKey, and status (note: status is logged, while the DB update always sets status = 'C').",
        "FCS joins fc_payha_drug_delivery_log (WHERE in_action = 'checkMeddPaymentPayha' AND patKey = ? AND meddChargeNum = ?) with fc_payha_drug_delivery_txns to find the latest receiptNo.",
        "Updates fc_payha_drug_delivery_txns SET status = 'C', cancelDtm = SYSTIMESTAMP, toPBRCCancel = 'N'.",
        "Sends IMM cancel message; if reply is 'ACK', updates toPBRCCancel = 'Y' and toPBRCCancelDtm = SYSTIMESTAMP."
      ],
      reqJson: function (c) {
        return JSON.stringify({
          meddChargeNum: c.chargeNum,
          patKey: c.patKey,
          status: "C"
        }, null, 2);
      },
      resJson: function () {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: {
            out_result: "Y",
            out_message: "delivery receipt record cancelled"
          }
        }, null, 2);
      },
      returns: [
        ["out_result = \"Y\"", "out-ok", "\"delivery receipt record cancelled\" — Receipt found, updated to status='C', and IMM cancel triggered."],
        ["out_result = \"N\"", "out-warn", "\"delivery receipt record not found\" — Joined record had empty receiptNo."],
        ["code = 999", "out-warn", "No matching row found in fc_payha_drug_delivery_log (in_action='checkMeddPaymentPayha') joined to fc_payha_drug_delivery_txns."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1060 264" role="img" aria-label="updateMeddStatus flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1044" height="248" rx="12" />' +
            '<text class="lane-title t-warn" x="24" y="31">FLOW · POST /fcs/medd/updateMeddStatus (Cancel Delivery Receipt)</text>' +

            svgBox(20, 74, 224, 80, "n-accent", ["1. Lookup Latest Txn", "fc_payha_drug_delivery_log ⋈ txns", "patKey + meddChargeNum", "in_action='checkMeddPaymentPayha'"]) +
            svgBox(284, 74, 228, 80, "n-warn", ["2. Mark Cancelled in DB", "UPDATE delivery_txns", "SET status='C', cancelDtm=NOW,", "toPBRCCancel='N'"]) +
            svgBox(552, 74, 220, 80, "n-opas", ["3. Send IMM Cancel", "immService.sendUpdateMeddStatus", "Wait for PBRC 'ACK'"]) +
            svgBox(812, 74, 222, 80, "n-ok", ["4. Mark PBRC Cancel ACK", "If ACK → toPBRCCancel='Y',", "toPBRCCancelDtm=NOW", "Return out_result='Y'"]) +

            svgEdge("M 244 114 L 282 114", "e-accent", "Found", 263, 106) +
            svgEdge("M 512 114 L 550 114", "e-warn") +
            svgEdge("M 772 114 L 810 114", "e-ok", "ACK", 791, 106) +

            '<text class="elabel" x="24" y="218" text-anchor="start">Note: If no matching log+txns row exists, throws CommonResponseEnum.C999 (HTTP 200 with code 999 / error).</text>' +
          "</svg>"
        );
      },
      sqls: function (c) {
        var cn = sqlEsc(c.chargeNum);
        var pk = sqlEsc(c.patKey);
        return [
          {
            title: "Verify Cancellation Eligibility & PBRC Cancel Status",
            desc: "Matches the exact join in UpdateMeddStatusController (requires a checkMeddPaymentPayha row in fc_payha_drug_delivery_log!).",
            sql:
              "SELECT t.pathospcode, t.receiptno, t.meddchargenum, t.status, t.txnstatus,\n" +
              "       t.canceldtm, t.topbrccancel, t.topbrccanceldtm, t.frompbrccaneldtm,\n" +
              "       t.servicedtm, l.patkey, l.pasapptseq, l.ticketdate\n" +
              "FROM fc_payha_drug_delivery_log l\n" +
              "JOIN fc_payha_drug_delivery_txns t\n" +
              "  ON l.meddchargenum = t.meddchargenum\n" +
              "WHERE l.patkey        = '" + pk + "'\n" +
              "  AND l.meddchargenum = '" + cn + "'\n" +
              "  AND l.in_action     = 'checkMeddPaymentPayha'\n" +
              "ORDER BY t.updatedtm DESC;"
          }
        ];
      },
      watchouts: [
        "Because the lookup joins `fc_payha_drug_delivery_log` with `in_action = 'checkMeddPaymentPayha'`, a payment row without a prior `checkMeddPaymentPayha` log row will fail with `C999`.",
        "Note in `UpdateMeddStatusController.java` line 105: `CommonException.build(...)` inside the catch block is not `throw`n, so an IMM error after DB update still returns the `meddStatusResult` map while leaving `toPBRCCancel = 'N'`."
      ]
    },
    {
      id: "retrieveMeddReceipt",
      tab: "5 · retrieveMeddReceipt (PNG / PDF)",
      badge: "Receipt bytes",
      badgeCls: "tag-muted",
      method: "POST",
      path: "/fcs/medd/retrieveMeddReceipt",
      javaEntry: "MeddPaymentServlet.retrieveMeddReceipt → RetrieveMeddReceiptController",
      summary: "Renders an official MEDD delivery payment receipt as either a PNG thermal-receipt image (for Kiosk / Counter, inIsImage='Y') or a PDF document (for PayHA, optional password encryption).",
      usage: [
        "Pass patHospCode (supports pipe syntax `\"patHosp|txnHosp\"`, e.g. `\"VH|QEH\"`, when paid at another hospital!), inReceiptNumber (DLYxxxxxxx), patKey, inIsImage ('Y'=PNG, else PDF), inIsReprint ('Y'/'N'), and optional inPassword (PDF only).",
        "Verifies patKey against live MEDD API (throws C999 'Patient key not matched' if mismatch).",
        "Fetches hospital full name & payment means description from fc_hospital_codes + payment table, and patient English/Chinese name from OPAS SOAP service.",
        "When inIsImage = 'Y', also loads fc_payha_drug_delivery_txns_ep to print Octopus / Credit Card slip lines."
      ],
      reqJson: function (c) {
        return JSON.stringify({
          patHospCode: c.hosp,
          inReceiptNumber: c.receiptNo,
          patKey: c.patKey,
          inIsImage: "N",
          inIsReprint: "N",
          inPassword: ""
        }, null, 2);
      },
      resJson: function () {
        return JSON.stringify({
          code: 0,
          msg: "ok",
          result: "<base64-encoded PNG or PDF byte[]>"
        }, null, 2);
      },
      returns: [
        ["code = 0 + result (byte[])", "out-ok", "Base64-encoded PNG image (when inIsImage = 'Y') or PDF bytes (when inIsImage != 'Y', encrypted if inPassword provided)."],
        ["code = 999", "out-warn", "Receipt null, not found in fc_payha_drug_delivery_txns, patKey mismatch with MEDD API, or rendering failure."]
      ],
      svg: function () {
        return (
          '<svg class="mw-svg" viewBox="0 0 1060 256" role="img" aria-label="retrieveMeddReceipt flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1044" height="240" rx="12" />' +
            '<text class="lane-title t-accent" x="24" y="31">FLOW · POST /fcs/medd/retrieveMeddReceipt (PNG or PDF Receipt)</text>' +

            svgBox(20, 70, 200, 76, "n-accent", ["1. Find Delivery Txn", "Split patHosp|txnHosp", "fc_payha_drug_delivery_txns", "by (patHospCode, receiptNo)"]) +
            svgBox(254, 70, 210, 76, "n-opas", ["2. Verify & Enrich", "Live MEDD API → verify patKey", "fc_hospital_codes (hosp + means)", "OPAS SOAP → Eng & Chi Name"]) +
            svgBox(500, 70, 146, 76, "n-decision", ["3. inIsImage?", "'Y' = PNG", "Else = PDF"]) +
            svgBox(692, 42, 338, 62, "n-ok", ["PNG Path (Kiosk / Counter)", "Reads fc_payha_drug_delivery_txns_ep (OC/CR)", "Renders HTML → PNG byte[]"]) +
            svgBox(692, 128, 338, 62, "n-accent", ["PDF Path (PayHA)", "Renders HTML → PDF (HA_Mingliu font)", "Applies inPassword encryption if non-blank"]) +

            svgEdge("M 220 108 L 252 108", "e-accent") +
            svgEdge("M 464 108 L 498 108", "e-accent") +
            svgEdge("M 646 94 L 668 94 L 668 73 L 690 73", "e-ok", "Y", 668, 64) +
            svgEdge("M 646 122 L 668 122 L 668 159 L 690 159", "e-accent", "N", 668, 176) +
          "</svg>"
        );
      },
      sqls: function (c) {
        var h = sqlEsc(c.hosp);
        var rc = sqlEsc(c.receiptNo);
        return [
          {
            title: "Lookup Receipt Source Row & OC/CR Slip (txns + txns_ep)",
            desc: "Verifies the transaction exists for (patHospCode, receiptNo) and checks if electronic payment slip data is present.",
            sql:
              "SELECT t.pathospcode, t.txnhospcode, t.receiptno, t.meddchargenum,\n" +
              "       t.paymentmeans, t.deliveryprice, t.status, t.updatedtm,\n" +
              "       ep.termid, ep.cardno, ep.cardtype, ep.reference\n" +
              "FROM fc_payha_drug_delivery_txns t\n" +
              "LEFT JOIN fc_payha_drug_delivery_txns_ep ep\n" +
              "  ON ep.receiptno = t.receiptno\n" +
              "WHERE t.pathospcode = '" + h + "'\n" +
              "  AND t.receiptno   = '" + rc + "';"
          }
        ];
      },
      watchouts: [
        "Cross-hospital payment receipts use pipe-separated `patHospCode`: `\"<patHospCode>|<txnHospCode>\"`. The hospital name printed on the receipt uses `txnHospCode`."
      ]
    }
  ];

  function renderParamBar(c) {
    return (
      '<section class="mw-card mw-bar-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">Interactive parameters · updates sample JSON &amp; Oracle SQL live</p>' +
            '<h2>Test keys for MEDD delivery requests &amp; Oracle DB lookup</h2>' +
          '</div>' +
          '<div class="mw-sample-btns">' +
            '<button type="button" class="mw-btn-sm" data-md-sample="payha">Sample PayHA</button>' +
            '<button type="button" class="mw-btn-sm" data-md-sample="refill">Sample Refill Order</button>' +
            '<button type="button" class="mw-btn-sm" data-md-sample="cancel">Sample Cancel</button>' +
          '</div>' +
        '</div>' +
        '<div class="mw-param-grid">' +
          '<label>meddChargeNum' +
            '<input id="md-cn" type="text" maxlength="20" value="' + esc(state.chargeNum) + '" spellcheck="false" placeholder="100001450146">' +
          '</label>' +
          '<label>patHospCode' +
            '<input id="md-hosp" type="text" maxlength="10" value="' + esc(state.patHosp) + '" spellcheck="false" placeholder="VH">' +
          '</label>' +
          '<label>patKey' +
            '<input id="md-pk" type="text" maxlength="20" value="' + esc(state.patKey) + '" spellcheck="false" placeholder="92982388">' +
          '</label>' +
          '<label>fcsMeddTxnNo / receiptNo' +
            '<input id="md-rc" type="text" maxlength="20" value="' + esc(state.receiptNo) + '" spellcheck="false" placeholder="DLY0000123">' +
          '</label>' +
          '<label>orderNum (3-char hosp + MOE)' +
            '<input id="md-ord" type="text" maxlength="20" value="' + esc(state.orderNum) + '" spellcheck="false" placeholder="VH 230003286">' +
          '</label>' +
        '</div>' +
        '<div class="mw-parse-strip">' +
          '<span class="mw-parse-pill ' + (c.moe.valid ? "ok" : "warn") + '">MOE parse: ' + esc(c.moe.msg) + '</span>' +
        '</div>' +
      '</section>'
    );
  }

  function renderOverviewCard() {
    return (
      '<section class="mw-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">1 · MEDD Delivery Service APIs — At a glance</p>' +
            '<h2>All 8 /fcs/medd/... endpoints compared side by side</h2>' +
          '</div>' +
          '<span class="mw-pill">Oracle FCS DB · 8 MEDD APIs</span>' +
        '</div>' +
        '<div class="mw-svg-wrap">' + renderLifecycleSvg() + '</div>' +
        '<div class="mw-table-wrap">' +
          '<table class="plain mw-table mw-cmp-table">' +
            '<thead><tr>' +
              '<th>Endpoint (POST /fcs/medd/...)</th>' +
              '<th>Caller</th>' +
              '<th>Purpose</th>' +
              '<th>Key Inputs</th>' +
              '<th>Response &amp; Meaning</th>' +
              '<th>Oracle DB / External Calls</th>' +
            '</tr></thead>' +
            '<tbody>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-md-jump="checkMeddClearance">checkMeddClearance</button></td>' +
                '<td>PMS / MEDD</td>' +
                '<td>Check delivery fee clearance</td>' +
                '<td class="mono">meddChargeNum</td>' +
                '<td><div class="mw-ret-key mono">out_result</div>' + retLine("out-ok", "Y", "Cleared") + retLine("out-queue", "X", "Cancelled + CC/RF/MI") + retLine("out-warn", "N", "Not cleared") + '</td>' +
                '<td class="mono mw-small">Read fc_payha_drug_delivery_txns</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-md-jump="orderAndCheckPayha">getMeddOrderDetailPayha</button></td>' +
                '<td>PayHA / Counter</td>' +
                '<td>Fetch MEDD order + MOE service_dtm</td>' +
                '<td class="mono">meddChargeNum</td>' +
                '<td><span class="mono">MeddOrderVm</span> + <span class="mono">moeServiceDtm</span></td>' +
                '<td class="mono mw-small">MEDD GET, INSERT delivery_log, read fc_drug_charging</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-md-jump="orderAndCheckPayha">checkMeddPaymentPayha</button></td>' +
                '<td>PayHA / Counter</td>' +
                '<td>Validate order &amp; issue DLYxxxxxxx</td>' +
                '<td class="mono">meddChargeNum, meddId,<br>patKey, deliveryPrice,<br>patHospCode</td>' +
                '<td>' + retLine("out-ok", "success", "+ fcsMeddTxnNo") + retLine("out-warn", "fail", "+ reason") + '</td>' +
                '<td class="mono mw-small">MEDD GET, INSERT delivery_log, read txns &amp; fc_opas_attn</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-md-jump="saveMeddPaymentGroup">saveMeddPaymentPayha</button></td>' +
                '<td>PayHA (HA Go)</td>' +
                '<td>Save payment + IMM Enc &amp; Pay + PATCH</td>' +
                '<td class="mono">fcsMeddTxnNo, meddChargeNum,<br>paymentMeans, inMobilerpt, ...</td>' +
                '<td>' + retLine("out-ok", "success", "+ receipt_no") + retLine("out-warn", "fail", "+ reason") + '</td>' +
                '<td class="mono mw-small">INSERT txns, IMM Enc+Pay, MEDD PATCH</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-md-jump="saveMeddPaymentGroup">saveMeddPayment</button></td>' +
                '<td>Counter / Kiosk</td>' +
                '<td>Wraps PayHA save + txnHospCode + OC/CR slip</td>' +
                '<td class="mono">Same as PayHA + txnHospCode<br>+ OC/CR terminal fields</td>' +
                '<td>' + retLine("out-ok", "success", "+ receipt_no") + retLine("out-warn", "fail", "+ reason") + '</td>' +
                '<td class="mono mw-small">Same as PayHA + UPD txnHospCode + INSERT txns_ep</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-md-jump="saveMeddPaymentGroup">saveMeddPaymentPms</button></td>' +
                '<td>PMS</td>' +
                '<td>Save payment + IMM Encounter ONLY + PATCH</td>' +
                '<td class="mono">Same as PayHA</td>' +
                '<td>' + retLine("out-ok", "success", "+ receipt_no") + retLine("out-warn", "fail", "+ reason") + '</td>' +
                '<td class="mono mw-small">INSERT txns, IMM Enc ONLY (no Pay IMM), MEDD PATCH</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-md-jump="updateMeddStatus">updateMeddStatus</button></td>' +
                '<td>PMS / PayHA</td>' +
                '<td>Cancel delivery receipt + IMM Cancel</td>' +
                '<td class="mono">meddChargeNum, patKey, status</td>' +
                '<td><div class="mw-ret-key mono">out_result</div>' + retLine("out-ok", "Y", "Cancelled") + retLine("out-warn", "N", "Not found") + '</td>' +
                '<td class="mono mw-small">Join log+txns, UPD status=C, IMM Cancel</td>' +
              '</tr>' +
              '<tr>' +
                '<td><button type="button" class="mw-link-api mono" data-md-jump="retrieveMeddReceipt">retrieveMeddReceipt</button></td>' +
                '<td>PayHA / Kiosk / Counter</td>' +
                '<td>Render PNG (inIsImage=Y) or PDF receipt</td>' +
                '<td class="mono">patHospCode, inReceiptNumber,<br>patKey, inIsImage, inIsReprint</td>' +
                '<td><span class="mw-out out-ok mono">byte[]</span> PNG or PDF</td>' +
                '<td class="mono mw-small">Read txns &amp; txns_ep, MEDD GET, OPAS SOAP</td>' +
              '</tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>'
    );
  }

  function renderTabDetail(tab, c) {
    var reqStr = tab.reqJson(c);
    var resStr = tab.resJson(c);
    var sqlBlocks = tab.sqls(c).map(function (s, idx) {
      var id = "md-sql-" + tab.id + "-" + idx;
      return (
        '<div class="mw-sql-card">' +
          '<div class="mw-sql-head">' +
            '<div>' +
              '<h4>' + esc(s.title) + '</h4>' +
              '<p>' + esc(s.desc) + '</p>' +
            '</div>' +
            '<button type="button" class="mw-copy-btn" data-copy-id="' + id + '">Copy SQL</button>' +
          '</div>' +
          '<pre class="sql mw-sql-pre" id="' + id + '" data-raw="' + esc(s.sql) + '">' + highlightSql(s.sql) + '</pre>' +
        '</div>'
      );
    }).join("");

    var retRows = tab.returns.map(function (r) {
      return '<tr><td><span class="mw-out ' + r[1] + ' mono">' + esc(r[0]) + '</span></td><td>' + esc(r[2]) + '</td></tr>';
    }).join("");

    var usageList = tab.usage.map(function (u) { return "<li>" + esc(u) + "</li>"; }).join("");
    var watchList = tab.watchouts.map(function (w) { return "<li>" + esc(w) + "</li>"; }).join("");

    return (
      '<div class="mw-api-panel">' +
        '<div class="mw-api-banner">' +
          '<div>' +
            '<span class="mw-method">' + esc(tab.method) + '</span> ' +
            '<span class="mono mw-endpoint">' + esc(tab.path) + '</span>' +
            '<span class="mw-tag ' + tab.badgeCls + '">' + esc(tab.badge) + '</span>' +
          '</div>' +
          '<p class="mw-java-ref">Code path: <span class="mono">' + esc(tab.javaEntry) + '</span></p>' +
        '</div>' +
        '<p class="mw-lead">' + esc(tab.summary) + '</p>' +

        '<div class="mw-two-col">' +
          '<div class="mw-subcard">' +
            '<h3>How to Use This API</h3>' +
            '<ul class="mw-bullets">' + usageList + '</ul>' +
            '<p class="mw-url-line"><b>Direct URL:</b> <span class="mono">{{domain}}/fcs-medd-generic-wss/fcs/medd/...</span></p>' +
            '<p class="mw-url-line"><b>Header:</b> <span class="mono">Content-Type: application/json</span></p>' +
          '</div>' +
          '<div class="mw-subcard">' +
            '<div class="mw-json-pair">' +
              '<div>' +
                '<div class="mw-json-head"><span>Sample Request Body</span><button type="button" class="mw-copy-btn" data-copy-id="md-req-' + tab.id + '">Copy JSON</button></div>' +
                '<pre class="sql mw-json-pre" id="md-req-' + tab.id + '" data-raw="' + esc(reqStr) + '">' + esc(reqStr) + '</pre>' +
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
        '<div class="mw-svg-wrap">' + tab.svg() + '</div>' +

        '<h3 class="mw-sec-h">Verify in FCS Oracle DB (Live SQL)</h3>' +
        '<div class="mw-sql-list">' + sqlBlocks + '</div>' +

        '<div class="mw-callout mw-callout-info">' +
          '<strong>Code Watchouts &amp; Edge Cases</strong>' +
          '<ul>' + watchList + '</ul>' +
        '</div>' +
      '</div>'
    );
  }

  function renderDeepDiveCard(c) {
    var tabs = MEDD_TABS.map(function (t) {
      var on = t.id === state.activeTab ? " on" : "";
      return (
        '<button type="button" class="mw-tab' + on + '" data-md-tab="' + t.id + '">' +
          '<span>' + esc(t.tab) + '</span>' +
          '<span class="mw-tag ' + t.badgeCls + '">' + esc(t.badge) + '</span>' +
        '</button>'
      );
    }).join("");

    var cur = MEDD_TABS.filter(function (t) { return t.id === state.activeTab; })[0] || MEDD_TABS[0];

    return (
      '<section class="mw-card" id="md-deep-dive">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">2 · Step-by-step usage, flowchart &amp; Oracle SQL</p>' +
            '<h2>Pick a MEDD API group to inspect logic, payload &amp; DB verification SQL</h2>' +
          '</div>' +
          '<span class="mw-pill">5 groups · 8 endpoints</span>' +
        '</div>' +
        '<div class="mw-tabs" role="tablist">' + tabs + '</div>' +
        '<div id="md-api-body">' + renderTabDetail(cur, c) + '</div>' +
      '</section>'
    );
  }

  function buildFullTraceSql(c) {
    var cn = sqlEsc(c.chargeNum);
    return (
      "-- Full MEDD delivery trace across txns + log + electronic payment slip\n" +
      "SELECT t.meddchargenum, t.pathospcode, t.txnhospcode, t.receiptno, t.inmobilerpt,\n" +
      "       t.ordernum, t.casenum, t.deliveryprice, t.paymentmeans,\n" +
      "       t.status, t.txnstatus, t.tomeddstatus, t.topbrcstatus, t.topbrccancel,\n" +
      "       t.defaultused, t.updatedtm, t.canceldtm, t.frompbrccaneldtm,\n" +
      "       ep.termid, ep.cardtype, ep.reference\n" +
      "FROM fc_payha_drug_delivery_txns t\n" +
      "LEFT JOIN fc_payha_drug_delivery_txns_ep ep\n" +
      "  ON ep.receiptno = t.receiptno\n" +
      "WHERE t.meddchargenum = '" + cn + "'\n" +
      "ORDER BY t.updatedtm DESC;"
    );
  }

  function renderCheatSheetCard(c) {
    var traceSql = buildFullTraceSql(c);
    return (
      '<section class="mw-card">' +
        '<div class="mw-head">' +
          '<div>' +
            '<p class="mw-kicker">3 · Oracle DB column &amp; flag decoder</p>' +
            '<h2>How to read fc_payha_drug_delivery_txns columns</h2>' +
          '</div>' +
          '<span class="mw-pill">MEDD troubleshooting reference</span>' +
        '</div>' +
        '<div class="mw-table-wrap">' +
          '<table class="plain mw-table">' +
            '<thead><tr><th>Column</th><th>Values</th><th>Meaning</th></tr></thead>' +
            '<tbody>' +
              '<tr><td class="mono">status</td><td>' + retLine("out-ok", "Y", "Paid / settled") + retLine("out-warn", "C", "Cancelled") + '</td><td>Set to <span class="mono">Y</span> by saveMeddPayment*; set to <span class="mono">C</span> by updateMeddStatus.</td></tr>' +
              '<tr><td class="mono">txnstatus</td><td>' + retLine("out-ok", "NULL", "Active") + retLine("out-queue", "CC / RF / MI", "Cancelled / Refunded / MI") + '</td><td>Fed back from PBRC. When <span class="mono">status=\'C\'</span> AND <span class="mono">txnstatus IN (CC,RF,MI)</span>, checkMeddClearance returns <span class="mono">X</span>.</td></tr>' +
              '<tr><td class="mono">toMeddStatus</td><td>' + retLine("out-ok", "Y", "PATCH 200 OK") + retLine("out-warn", "N", "Not synced") + '</td><td>Whether FCS successfully called MEDD PATCH API after saving payment.</td></tr>' +
              '<tr><td class="mono">toPBRCStatus / toPBRCCancel</td><td>' + retLine("out-ok", "Y", "IMM ACK") + retLine("out-warn", "N", "No ACK yet") + '</td><td>IMM sync status to PBRC for payment creation and cancellation.</td></tr>' +
              '<tr><td class="mono">defaultUsed</td><td>' + retLine("out-queue", "DP", "payCode = EP1") + retLine("out-queue", "DS", "spec = PHAR") + retLine("out-queue", "DC", "caseNum = MEDD") + '</td><td>Space-separated fallback flags recorded when MEDD / FCS / OPAS did not supply those fields.</td></tr>' +
              '<tr><td class="mono">inMobilerpt</td><td class="mono">M... vs other</td><td>Starts with <span class="mono">M</span> for PayHA mobile records; other prefixes identify Counter / Kiosk records in daily reports.</td></tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +
        '<div class="mw-sql-card" style="margin-top:10px">' +
          '<div class="mw-sql-head">' +
            '<div>' +
              '<h4>All-in-One MEDD Trace SQL</h4>' +
              '<p>Single query joining <span class="mono">fc_payha_drug_delivery_txns</span> and <span class="mono">fc_payha_drug_delivery_txns_ep</span> by <span class="mono">meddChargeNum</span>.</p>' +
            '</div>' +
            '<button type="button" class="mw-copy-btn" data-copy-id="md-sql-trace">Copy SQL</button>' +
          '</div>' +
          '<pre class="sql mw-sql-pre" id="md-sql-trace" data-raw="' + esc(traceSql) + '">' + highlightSql(traceSql) + '</pre>' +
        '</div>' +
      '</section>'
    );
  }

  function renderAll() {
    var c = ctx();
    root.innerHTML =
      '<div class="mw-page mw-wrap">' +
        renderParamBar(c) +
        renderOverviewCard() +
        renderDeepDiveCard(c) +
        renderCheatSheetCard(c) +
      '</div>';
    bindInputs();
  }

  function updateDynamicParts() {
    var c = ctx();
    var strip = root.querySelector(".mw-parse-strip");
    if (strip) {
      strip.innerHTML = '<span class="mw-parse-pill ' + (c.moe.valid ? "ok" : "warn") + '">MOE parse: ' + esc(c.moe.msg) + '</span>';
    }
    var cur = MEDD_TABS.filter(function (t) { return t.id === state.activeTab; })[0] || MEDD_TABS[0];
    var body = document.getElementById("md-api-body");
    if (body) body.innerHTML = renderTabDetail(cur, c);
    var traceEl = document.getElementById("md-sql-trace");
    if (traceEl) {
      var traceSql = buildFullTraceSql(c);
      traceEl.setAttribute("data-raw", traceSql);
      traceEl.innerHTML = highlightSql(traceSql);
    }
  }

  function bindInputs() {
    var map = [
      ["md-cn", "chargeNum"],
      ["md-hosp", "patHosp"],
      ["md-pk", "patKey"],
      ["md-rc", "receiptNo"],
      ["md-ord", "orderNum"]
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
    var tab = e.target.closest("[data-md-tab]");
    if (tab) {
      state.activeTab = tab.getAttribute("data-md-tab");
      root.querySelectorAll("[data-md-tab]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-md-tab") === state.activeTab);
      });
      var cur = MEDD_TABS.filter(function (t) { return t.id === state.activeTab; })[0];
      if (cur) document.getElementById("md-api-body").innerHTML = renderTabDetail(cur, ctx());
      return;
    }

    var jump = e.target.closest("[data-md-jump]");
    if (jump) {
      state.activeTab = jump.getAttribute("data-md-jump");
      root.querySelectorAll("[data-md-tab]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-md-tab") === state.activeTab);
      });
      var curJ = MEDD_TABS.filter(function (t) { return t.id === state.activeTab; })[0];
      if (curJ) document.getElementById("md-api-body").innerHTML = renderTabDetail(curJ, ctx());
      var target = document.getElementById("md-deep-dive");
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    var samp = e.target.closest("[data-md-sample]");
    if (samp) {
      var which = samp.getAttribute("data-md-sample");
      if (which === "payha") {
        state.chargeNum = "100001450146";
        state.patHosp = "VH";
        state.orderNum = "VH 230003286";
        state.activeTab = "saveMeddPaymentGroup";
      } else if (which === "refill") {
        state.chargeNum = "100002931994";
        state.patHosp = "VH";
        state.orderNum = "VH 12345678901";
        state.activeTab = "orderAndCheckPayha";
      } else if (which === "cancel") {
        state.chargeNum = "100001500726";
        state.patHosp = "VH";
        state.patKey = "92982388";
        state.activeTab = "updateMeddStatus";
      }
      var elCn = document.getElementById("md-cn");
      var elH = document.getElementById("md-hosp");
      var elPk = document.getElementById("md-pk");
      var elOrd = document.getElementById("md-ord");
      if (elCn) elCn.value = state.chargeNum;
      if (elH) elH.value = state.patHosp;
      if (elPk) elPk.value = state.patKey;
      if (elOrd) elOrd.value = state.orderNum;
      root.querySelectorAll("[data-md-tab]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-md-tab") === state.activeTab);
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
