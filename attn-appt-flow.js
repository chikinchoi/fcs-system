(function () {
  var root = document.getElementById("view-attn-appt-flow");
  if (!root) return;

  var SVG_DEFS =
    '<defs>' +
      '<marker id="af-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />' +
      '</marker>' +
    '</defs>';

  function svgBox(x, y, w, h, cls, lines) {
    var cx = x + w / 2;
    var startY = y + (h - (lines.length - 1) * 15) / 2 + 4;
    var texts = lines.map(function (ln, idx) {
      var tcls = idx === 0 ? "ntitle" : "nsub";
      return '<text class="' + tcls + '" x="' + cx + '" y="' + (startY + idx * 15) + '" text-anchor="middle">' + esc(ln) + '</text>';
    }).join("");
    return '<g class="node ' + cls + '"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="10" />' + texts + '</g>';
  }

  function svgEdge(d, cls, label, lx, ly, anchor) {
    var out = '<path class="edge ' + (cls || "") + '" d="' + d + '" marker-end="url(#af-arr)" />';
    if (label) {
      out += '<text class="elabel" x="' + lx + '" y="' + ly + '" text-anchor="' + (anchor || "middle") + '">' + esc(label) + '</text>';
    }
    return out;
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  var SCENARIOS = [
    {
      id: "moe",
      label: "MOE Order No.",
      tag: "Existing order",
      tagClass: "tag-existing",
      lookback: "Today only (1 day) if unlinked",
      saveMode: "UPDATE existing rows",
      dupCheck: "Not run (never Error 20012)",
      summary:
        "The drug order already exists in FCS (created when MOE replicated the prescription). Searching by MOE number (or Refill Coupon / EDS No.) opens that existing order and updates it on Save.",
      svg: function () {
        return (
          '<svg class="af-svg" viewBox="0 0 1040 318" role="img" aria-label="MOE Order search flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1024" height="302" rx="12" />' +
            '<text class="lane-title t-accent" x="24" y="32">FLOW · SEARCH BY MOE ORDER NO. (OR REFILL COUPON / EDS NO.)</text>' +

            svgBox(24, 52, 160, 68, "n-accent", ["1. Shroff searches", "MOE / EDS No.", "Reads FCS tables first"]) +
            svgBox(222, 52, 186, 68, "n-decision", ["2. Already linked?", "appt_seq > 0 OR", "OPAS Spec & Unit filled"]) +

            svgBox(468, 46, 206, 76, "n-fcs", ["Payment Screen directly", "No attendance list shown", "Refreshes OPAS if linked*", "Updates fields if no receipt"]) +
            svgBox(468, 146, 206, 68, "n-opas", ["OPAS Today Only (1 day)", "Arrived today → Attendance List", "Pick visit or Do Not Associate"]) +
            svgBox(468, 232, 206, 62, "n-muted", ["No arrival today", "Skips Attendance List", "Opens Payment Screen"]) +

            svgBox(724, 146, 126, 68, "n-fcs", ["Payment Screen", "Same existing", "MOE order"]) +

            svgBox(884, 102, 132, 86, "n-ok", ["Save: UPDATE", "Outcome C", "No dup-appt check", "Updates existing", "service_dtm rows"]) +

            svgEdge("M 184 86 L 220 86", "") +
            svgEdge("M 408 82 L 466 82", "e-accent", "YES", 436, 74) +
            svgEdge("M 315 120 L 315 180 L 466 180", "e-queue", "NO · arrived today", 390, 172) +
            svgEdge("M 315 180 L 315 263 L 466 263", "e-muted", "NO · none today", 390, 255) +

            svgEdge("M 674 84 L 950 84 L 950 100", "e-ok", "Shroff clicks Save", 812, 76) +
            svgEdge("M 674 180 L 722 180", "e-queue") +
            svgEdge("M 674 263 L 787 263 L 787 216", "e-muted") +
            svgEdge("M 850 180 L 882 164", "e-ok") +

            '<text class="elabel" x="24" y="299" text-anchor="start">*Safety checks when already linked: Cancelled in OPAS → prompts Delink (clears link &amp; re-searches). Not yet arrived → blocks with "Please mark attendance".</text>' +
          '</svg>'
        );
      },
      impacts: [
        { table: "fc_opas_attn", action: "UPDATE", detail: "Updates appt_seq, slot_datetime, payment_dtm, opas_spec, opas_unit, pay_cde, opas_pay_flag on the existing (hospital_cde, case_no, service_dtm) row." },
        { table: "fc_moe_auto_delink_log", action: "INSERT (if linked)", detail: "Logs an audit row whenever an unlinked order (appt_seq = -1) is linked to a real appointment sequence on Save." },
        { table: "fc_drug_charging & fc_case_services", action: "UPDATE", detail: "Updates existing order rows using the original service_dtm (MOE order number stays intact)." },
        { table: "fc_receipts", action: "INSERT", detail: "Creates new receipt row (status_cde = 'IS', cr_dr = 'D') tied to the existing service_dtm." }
      ],
      notes: [
        "If the MOE number is not found in FCS, the system tells the shroff why: wrong check digit, chargeable unit missing (9999 → ask Pharmacy), still syncing from CMS (wait 1 minute), no charge required (pay flag X), or not found."
      ]
    },
    {
      id: "receipt",
      label: "Drug Receipt No.",
      tag: "Existing order",
      tagClass: "tag-existing",
      lookback: "Today only (1 day) if unlinked",
      saveMode: "UPDATE existing rows",
      dupCheck: "Not run (never Error 20012)",
      summary:
        "A receipt number always points to an order that already exists. FCS checks its own tables first; if not found, it automatically hands off to the SFI module.",
      svg: function () {
        return (
          '<svg class="af-svg" viewBox="0 0 1040 306" role="img" aria-label="Drug Receipt search flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1024" height="290" rx="12" />' +
            '<text class="lane-title t-accent" x="24" y="32">FLOW · SEARCH BY DRUG RECEIPT NO.</text>' +

            svgBox(24, 56, 156, 66, "n-accent", ["1. Shroff searches", "Drug Receipt No.", "Checks FCS first"]) +
            svgBox(216, 56, 156, 66, "n-decision", ["2. Found in FCS?", "Drug vs SFI", "receipt check"]) +
            svgBox(216, 198, 156, 64, "n-muted", ["Auto-routes to SFI", "Opens SFI module", "instead of FCS"]) +

            svgBox(416, 56, 184, 66, "n-decision", ["3. Linked / Spec set?", "appt_seq > 0 OR", "OPAS Spec & Unit filled"]) +

            svgBox(656, 48, 174, 76, "n-fcs", ["Payment Screen", "Shows existing order", "Warns if OPAS changed", "(does not overwrite)"]) +
            svgBox(656, 160, 174, 68, "n-opas", ["OPAS Today Only", "Arrived today → List", "None today → Payment"]) +

            svgBox(876, 102, 140, 86, "n-ok", ["Save: UPDATE", "Outcome C", "No dup-appt check", "Blocks pay-code edit", "if active receipt"]) +

            svgEdge("M 180 89 L 214 89", "") +
            svgEdge("M 294 122 L 294 196", "e-muted", "NO (SFI receipt)", 302, 162, "start") +
            svgEdge("M 372 89 L 414 89", "e-accent", "YES", 393, 81) +
            svgEdge("M 600 84 L 654 84", "e-accent", "YES", 627, 76) +
            svgEdge("M 508 122 L 508 194 L 654 194", "e-queue", "NO (unlinked)", 580, 186) +
            svgEdge("M 830 86 L 946 86 L 946 100", "e-ok") +
            svgEdge("M 830 194 L 946 194 L 946 190", "e-ok") +

            '<text class="elabel" x="24" y="286" text-anchor="start">Because a receipt already exists, FCS protects the saved data: it warns if OPAS attendance changed rather than overwriting, and requires cancelling the receipt before changing pay code.</text>' +
          '</svg>'
        );
      },
      impacts: [
        { table: "fc_opas_attn", action: "UPDATE", detail: "Updates existing row for that service_dtm if a newly picked today arrival is attached." },
        { table: "fc_case_services & fc_drug_charging", action: "UPDATE", detail: "Updates the same existing order; pay_cde cannot be changed while an active (non-CC) receipt exists." },
        { table: "fc_receipts", action: "CHECK / INSERT", detail: "Checks existing status_cde = 'IS' receipts; any additional payment inserts under the same service_dtm." }
      ],
      notes: [
        "Same 1-day lookback rule as MOE: if the order is already linked or has Specialty & Unit filled, Attendance History does not open."
      ]
    },
    {
      id: "case",
      label: "Case No.",
      tag: "New manual order",
      tagClass: "tag-new",
      lookback: "Past 7 days",
      saveMode: "INSERT brand-new rows",
      dupCheck: "Runs when a visit is picked (A or B)",
      summary:
        "FCS does NOT load an existing drug order. It asks OPAS for arrivals in the past 7 days so the shroff can create a brand-new manual drug order from scratch.",
      svg: function () {
        return (
          '<svg class="af-svg" viewBox="0 0 1040 342" role="img" aria-label="Case Number search flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1024" height="326" rx="12" />' +
            '<text class="lane-title t-queue" x="24" y="32">FLOW · SEARCH BY CASE NO. (CREATES A NEW MANUAL ORDER)</text>' +

            svgBox(24, 90, 158, 70, "n-opas", ["1. Query OPAS", "Past 7 days' arrivals", "by Case No.*", "service_dtm = BLANK"]) +
            svgBox(218, 90, 162, 70, "n-decision", ["2. Arrivals in 7 days?", "And does shroff", "pick a visit?"]) +

            svgBox(436, 52, 184, 74, "n-fcs", ["Attendance History", "Shows past 7 days", "Pick arrived row (appt_seq)", "→ Payment Screen"]) +
            svgBox(436, 198, 184, 74, "n-muted", ["Spec / Unit Picker", "0 arrivals OR ticked", "\"Do Not Associate\"", "appt_seq = -1 → Payment"]) +

            svgBox(662, 52, 158, 74, "n-decision", ["3. Save: Dup Check", "Is appt_seq already", "used at this hospital?", "(status_cde <> 'CC')"]) +

            svgBox(884, 42, 134, 50, "n-ok", ["A · Free → Saved", "INSERT 4 tables"]) +
            svgBox(884, 110, 134, 52, "n-warn", ["B · Used → Blocked", "Error 20012"]) +
            svgBox(884, 206, 134, 58, "n-muted", ["C · Skip Dup Check", "INSERT 4 tables", "appt_seq = -1"]) +

            svgEdge("M 182 125 L 216 125", "") +
            svgEdge("M 380 104 L 434 88", "e-ok", "Visit picked", 404, 82) +
            svgEdge("M 299 160 L 299 235 L 434 235", "e-muted", "0 rows / Do Not Assoc.", 366, 225) +
            svgEdge("M 620 89 L 660 89", "e-ok") +
            svgEdge("M 820 76 L 882 66", "e-ok", "0 rows", 850, 62) +
            svgEdge("M 820 104 L 882 132", "e-warn", "1 row", 844, 136) +
            svgEdge("M 620 235 L 882 235", "e-muted", "No appt_seq → skips duplicate check", 751, 226) +

            '<text class="elabel" x="24" y="318" text-anchor="start">*Case numbers starting with HN or AE auto-route to SFI. If OPAS returns no patient key for the case, FCS looks up pi_key in FCS and retries OPAS once.</text>' +
          '</svg>'
        );
      },
      impacts: [
        { table: "fc_opas_attn", action: "INSERT", detail: "Inserts a new row with service_dtm = Save time, a new nbi_seq_num, and either the chosen appt_seq (> 0) or -1 (when unlinked)." },
        { table: "fc_drug_charging", action: "INSERT", detail: "Inserts manual drug line(s) with moe_order_no = BLANK, seq_no starting at 1001, status_cde = 'IS'." },
        { table: "fc_case_services", action: "INSERT", detail: "Inserts a new drug service row keyed by (hospital_cde, case_no, service_dtm)." },
        { table: "fc_receipts", action: "INSERT", detail: "Inserts a new debit receipt (status_cde = 'IS', cr_dr = 'D') if Outcome A or C. Nothing written if Outcome B." }
      ],
      notes: [
        "Selection guard on Attendance History: if an appointment has no Attn Time (not marked attended), FCS blocks selection. If Pay Flag is X, FCS shows a warning confirmation."
      ]
    },
    {
      id: "hkid",
      label: "HKID",
      tag: "New manual order",
      tagClass: "tag-new",
      lookback: "Past 7 days",
      saveMode: "INSERT brand-new rows",
      dupCheck: "Runs when a visit is picked (A or B)",
      summary:
        "Follows the same 7-day OPAS-first manual order flow as Case No., except there is no FCS patient-key fallback if OPAS does not recognize the HKID.",
      svg: function () {
        return (
          '<svg class="af-svg" viewBox="0 0 1040 342" role="img" aria-label="HKID search flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1024" height="326" rx="12" />' +
            '<text class="lane-title t-queue" x="24" y="32">FLOW · SEARCH BY HKID (CREATES A NEW MANUAL ORDER)</text>' +

            svgBox(24, 90, 158, 70, "n-opas", ["1. Query OPAS", "Past 7 days' arrivals", "by HKID directly*", "service_dtm = BLANK"]) +
            svgBox(218, 90, 162, 70, "n-decision", ["2. Arrivals in 7 days?", "And does shroff", "pick a visit?"]) +

            svgBox(436, 52, 184, 74, "n-fcs", ["Attendance History", "Lists patient's visits", "Brings Case No & appt_seq", "→ Payment Screen"]) +
            svgBox(436, 198, 184, 74, "n-muted", ["Spec / Unit Picker", "0 arrivals OR ticked", "\"Do Not Associate\"", "appt_seq = -1 → Payment"]) +

            svgBox(662, 52, 158, 74, "n-decision", ["3. Save: Dup Check", "Is appt_seq already", "used at this hospital?", "(status_cde <> 'CC')"]) +

            svgBox(884, 42, 134, 50, "n-ok", ["A · Free → Saved", "INSERT 4 tables"]) +
            svgBox(884, 110, 134, 52, "n-warn", ["B · Used → Blocked", "Error 20012"]) +
            svgBox(884, 206, 134, 58, "n-muted", ["C · Skip Dup Check", "INSERT 4 tables", "Dummy OP case*"]) +

            svgEdge("M 182 125 L 216 125", "") +
            svgEdge("M 380 104 L 434 88", "e-ok", "Visit picked", 404, 82) +
            svgEdge("M 299 160 L 299 235 L 434 235", "e-muted", "0 rows / Do Not Assoc.", 366, 225) +
            svgEdge("M 620 89 L 660 89", "e-ok") +
            svgEdge("M 820 76 L 882 66", "e-ok", "0 rows", 850, 62) +
            svgEdge("M 820 104 L 882 132", "e-warn", "1 row", 844, 136) +
            svgEdge("M 620 235 L 882 235", "e-muted", "No appt_seq → skips duplicate check", 751, 226) +

            '<text class="elabel" x="24" y="318" text-anchor="start">*If OPAS returns no patient record for the HKID, search stops with Record Not Found. In Outcome C, if Case No. is still blank at Save, FCS auto-generates a dummy OP case number.</text>' +
          '</svg>'
        );
      },
      impacts: [
        { table: "fc_opas_attn", action: "INSERT", detail: "Inserts new row at Save time (service_dtm) with chosen appt_seq (> 0) or -1 (unlinked)." },
        { table: "fc_drug_charging", action: "INSERT", detail: "Inserts manual drug line(s) with moe_order_no = BLANK, seq_no starting at 1001, status_cde = 'IS'." },
        { table: "fc_case_services", action: "INSERT", detail: "Inserts new row using the visit's case_no — or an auto-generated dummy OP case_no if none was linked." },
        { table: "fc_receipts", action: "INSERT", detail: "Creates new debit receipt (status_cde = 'IS') if Outcome A or C; nothing written if Outcome B." }
      ],
      notes: [
        "Same duplicate-appointment check as Case No.: checks across the entire hospital regardless of case number."
      ]
    },
    {
      id: "attn-btn",
      label: "Attendance List button",
      tag: "On Payment Screen",
      tagClass: "tag-mid",
      lookback: "Past 7 days",
      saveMode: "Keeps current order's mode",
      dupCheck: "Unchanged (existing MOE stays C)",
      summary:
        "Clicked from inside the Payment Screen to view or attach an OPAS attendance from the past 7 days. Whether the user can change the link depends on whether the order is already linked.",
      svg: function () {
        return (
          '<svg class="af-svg" viewBox="0 0 1040 318" role="img" aria-label="Attendance List button flowchart">' +
            SVG_DEFS +
            '<rect class="lane-bg" x="8" y="8" width="1024" height="302" rx="12" />' +
            '<text class="lane-title t-write" x="24" y="32">FLOW · CLICKING "ATTENDANCE LIST" ON THE PAYMENT SCREEN</text>' +

            svgBox(24, 90, 162, 68, "n-opas", ["1. Query OPAS", "Past 7 days' arrivals", "by Case No. (or HKID)"]) +
            svgBox(224, 90, 174, 68, "n-decision", ["2. Order already linked?", "(appt_seq > 0)"]) +

            svgBox(454, 46, 224, 78, "n-warn", ["Attendance History (LOCKED)", "OK & Do Not Associate disabled", "If 0 rows: \"Have NO attendance", "in the past 7 days!\""]) +
            svgBox(454, 142, 224, 68, "n-ok", ["Attendance History (Editable)", "1+ arrivals found → pick row", "Confirm: \"override association?\""]) +
            svgBox(454, 228, 224, 64, "n-muted", ["Spec / Unit Picker", "0 arrivals in past 7 days", "Pick Specialty & Unit manually"]) +

            svgBox(724, 142, 126, 68, "n-fcs", ["Back to", "Payment Screen", "Order updated"]) +

            svgBox(884, 102, 132, 86, "n-ok", ["Save Mode", "Unchanged", "MOE/Receipt →", "still UPDATE (C)", "Manual → A/B/C"]) +

            svgEdge("M 186 124 L 222 124", "") +
            svgEdge("M 398 104 L 452 85", "e-warn", "YES (linked)", 424, 80) +
            svgEdge("M 311 158 L 311 176 L 452 176", "e-ok", "NO · 1+ rows", 382, 168) +
            svgEdge("M 311 176 L 311 260 L 452 260", "e-muted", "NO · 0 rows", 382, 252) +

            svgEdge("M 678 85 L 787 85 L 787 140", "e-muted", "Cancel only", 734, 77) +
            svgEdge("M 678 176 L 722 176", "e-ok") +
            svgEdge("M 678 260 L 787 260 L 787 212", "e-muted") +
            svgEdge("M 850 176 L 882 158", "e-ok") +

            '<text class="elabel" x="24" y="301" text-anchor="start">Attaching an attendance from this button on an MOE or Receipt order never converts it into a new order — service_dtm stays filled, so Save stays on the UPDATE path.</text>' +
          '</svg>'
        );
      },
      impacts: [
        { table: "fc_opas_attn", action: "UPDATE (MOE) / INSERT (Manual)", detail: "Writes the newly selected appt_seq, slot_datetime, payment_dtm, opas_spec, and opas_unit when Save is clicked." },
        { table: "fc_moe_auto_delink_log", action: "INSERT (if -1 → appt)", detail: "On an existing MOE/Receipt order, changing appt_seq from -1 to a real appointment logs an entry here on Save." },
        { table: "No immediate DB write", action: "Screen only until Save", detail: "Clicking OK on Attendance History only fills the Payment Screen in memory; nothing hits Oracle until the shroff clicks Save." }
      ],
      notes: [
        "If an order is already linked to a cancelled OPAS appointment, use the Delink prompt on the Payment Screen (not this button) to clear the old link first."
      ]
    }
  ];

  var FAQ_ITEMS = [
    {
      q: "Why did I get \"OPAS appointment seq. X is associated with another MOE order!\" (Error 20012)?",
      a: "You started a NEW manual order (searched by Case No. or HKID, so service_dtm is blank) and selected an OPAS visit whose appt_seq is already linked to an active (status_cde <> 'CC') drug charge in fc_opas_attn + fc_drug_charging at this hospital — even if that other order is under a different case number. Search by the existing MOE number instead, or tick \"Do Not Associate Attendance\" if a separate unlinked payment is intended."
    },
    {
      q: "Why did MOE search only show today's arrivals, while Case No. showed 7 days?",
      a: "By design in FCS: an unlinked MOE or Receipt order only checks OPAS for today's arrivals (1-day window) on initial search so older visits don't pop up automatically. Searching by Case No. / HKID — or clicking the Attendance List button on the Payment Screen — checks OPAS for the past 7 days."
    },
    {
      q: "Why are OK and \"Do Not Associate Attendance\" greyed out on Attendance History?",
      a: "Whenever the order is already linked to an OPAS appointment (appt_seq > 0), FCS opens Attendance History in read-only mode so the shroff can view the 7-day history without accidentally overriding an existing link."
    },
    {
      q: "Why is a booked appointment missing or blocked with \"has not marked attendance\"?",
      a: "FCS requires an OPAS arrival (Attn Time), not just a scheduled booking (Slot Time). Unattended bookings either do not appear or have no Attn Time, which blocks selection. On an already-linked MOE order whose patient hasn't checked in yet, FCS warns \"Please mark attendance before proceeding to drug payment!\"."
    },
    {
      q: "Why did FCS ask \"appointment has been cancelled — Do you want to delink it?\"",
      a: "When opening an MOE order that already stores an appt_seq in fc_opas_attn, FCS checks OPAS for that appointment. If OPAS reports it no longer exists (cancelled), FCS offers to delink it in FCS and NBI, then re-runs the search so the shroff can proceed."
    }
  ];

  var activeScenario = "moe";

  function renderTimeline() {
    return (
      '<section class="af-card">' +
        '<div class="af-head">' +
          '<div>' +
            '<p class="af-kicker">1 · Mental model</p>' +
            '<h2>One patient visit has three timestamps — and one hidden link ID</h2>' +
          '</div>' +
          '<span class="af-pill">SIT example: 09:00 → 18:12 → 18:34</span>' +
        '</div>' +
        '<p class="af-lead">Most confusion comes from mixing up the <b>booking</b>, the <b>arrival</b>, and the <b>FCS order timestamp</b>. Here is what each one means and where it is stored in FCS:</p>' +
        '<div class="af-timeline">' +
          '<div class="af-tstep is-slot">' +
            '<div class="af-tstep-top"><span class="af-step-num">1</span><span class="af-sys-badge opas">OPAS Booking</span></div>' +
            '<h3>Appointment · <span class="mono">Slot Time</span></h3>' +
            '<p class="af-time-ex">e.g. 09:00 · stored in <span class="mono">fc_opas_attn.slot_datetime</span></p>' +
            '<p>The scheduled clinic slot. OPAS assigns it a unique ID (<span class="mono">appt_seq</span>).</p>' +
            '<p class="af-note"><b>Hidden column:</b> <span class="mono">appt_seq</span> is not shown in Attendance History — it travels invisibly with the selected row into <span class="mono">fc_opas_attn.appt_seq</span>.</p>' +
          '</div>' +
          '<div class="af-tarrow" aria-hidden="true">→</div>' +
          '<div class="af-tstep is-attn">' +
            '<div class="af-tstep-top"><span class="af-step-num">2</span><span class="af-sys-badge opas">OPAS Check-in</span></div>' +
            '<h3>Attendance · <span class="mono">Attn Time</span></h3>' +
            '<p class="af-time-ex">e.g. 18:12 · stored in <span class="mono">fc_opas_attn.payment_dtm</span></p>' +
            '<p>Recorded when the patient actually arrives and checks in at OPAS.</p>' +
            '<p class="af-note"><b>Gatekeeper:</b> Attendance History lists arrivals. If a booking has no Attn Time, FCS blocks selection and drug payment.</p>' +
          '</div>' +
          '<div class="af-tarrow" aria-hidden="true">→</div>' +
          '<div class="af-tstep is-save">' +
            '<div class="af-tstep-top"><span class="af-step-num">3</span><span class="af-sys-badge fcs">FCS Order / Save</span></div>' +
            '<h3>Order Key · <span class="mono">Service Time</span></h3>' +
            '<p class="af-time-ex">e.g. 18:34 · <span class="mono">service_dtm</span> across all 4 FCS tables</p>' +
            '<p>Created when MOE replicates the order, or when a shroff saves a brand-new manual order.</p>' +
            '<p class="af-note"><b>Master switch:</b> Already filled = <b>UPDATE</b> existing order. Blank = <b>INSERT</b> new order (runs duplicate <span class="mono">appt_seq</span> check).</p>' +
          '</div>' +
        '</div>' +
      '</section>'
    );
  }

  function renderScenarioPanel(sc) {
    var impactRows = sc.impacts.map(function (im) {
      var actCls = im.action.indexOf("INSERT") === 0 ? "act-ins" : im.action.indexOf("UPDATE") === 0 ? "act-upd" : "act-info";
      return (
        '<tr>' +
          '<td class="mono">' + esc(im.table) + '</td>' +
          '<td><span class="af-act ' + actCls + '">' + esc(im.action) + '</span></td>' +
          '<td>' + esc(im.detail) + '</td>' +
        '</tr>'
      );
    }).join("");

    var notesHtml = sc.notes && sc.notes.length
      ? '<ul class="af-sc-notes">' + sc.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join("") + '</ul>'
      : "";

    return (
      '<div class="af-sc-summary">' +
        '<div class="af-sc-meta">' +
          '<div><span>Track</span><b class="af-tag ' + sc.tagClass + '">' + esc(sc.tag) + '</b></div>' +
          '<div><span>OPAS lookback</span><b>' + esc(sc.lookback) + '</b></div>' +
          '<div><span>Save action</span><b>' + esc(sc.saveMode) + '</b></div>' +
          '<div><span>Duplicate appt check</span><b>' + esc(sc.dupCheck) + '</b></div>' +
        '</div>' +
        '<p class="af-sc-lead">' + esc(sc.summary) + '</p>' +
      '</div>' +
      '<div class="af-svg-wrap">' + sc.svg() + '</div>' +
      '<div class="af-impact">' +
        '<h3>Database impact when Shroff clicks Save</h3>' +
        '<table class="plain af-table af-impact-table">' +
          '<thead><tr><th>FCS Table</th><th>Action</th><th>Rows &amp; key columns affected</th></tr></thead>' +
          '<tbody>' + impactRows + '</tbody>' +
        '</table>' +
        notesHtml +
      '</div>'
    );
  }

  function renderInteractiveSearch() {
    var tabs = SCENARIOS.map(function (sc) {
      var on = sc.id === activeScenario ? " on" : "";
      return (
        '<button type="button" class="af-tab' + on + '" data-sc="' + sc.id + '">' +
          '<span>' + esc(sc.label) + '</span>' +
          '<em class="af-tag ' + sc.tagClass + '">' + esc(sc.tag) + '</em>' +
        '</button>'
      );
    }).join("");

    var current = SCENARIOS.filter(function (s) { return s.id === activeScenario; })[0] || SCENARIOS[0];

    return (
      '<section class="af-card">' +
        '<div class="af-head">' +
          '<div>' +
            '<p class="af-kicker">2 · Interactive search flowchart</p>' +
            '<h2>How FCS Frontend reacts to each search input</h2>' +
          '</div>' +
          '<span class="af-pill">Pick a search key to see its flowchart &amp; DB impact</span>' +
        '</div>' +
        '<div class="af-tabs" role="tablist" aria-label="Search type">' + tabs + '</div>' +
        '<div id="af-scenario-body">' + renderScenarioPanel(current) + '</div>' +
      '</section>'
    );
  }

  function renderArchitectureDiagram() {
    return (
      '<section class="af-card">' +
        '<div class="af-head">' +
          '<div>' +
            '<p class="af-kicker">3 · Big picture swimlane flowchart</p>' +
            '<h2>Two tracks from Search to Save</h2>' +
          '</div>' +
          '<span class="af-pill">Existing Order (top) vs New Manual Order (bottom)</span>' +
        '</div>' +
        '<p class="af-lead">Every drug payment follows either <b>Track 1 (Existing Order)</b> in blue or <b>Track 2 (New Manual Order)</b> in amber. This shows at a glance when OPAS is checked and when the duplicate-appointment rule runs.</p>' +
        '<div class="af-svg-wrap">' +
          '<svg class="af-svg" viewBox="0 0 1040 444" role="img" aria-label="FCS big picture swimlane flowchart">' +
            SVG_DEFS +

            '<!-- Swimlane backgrounds -->' +
            '<rect class="lane-bg lane-top" x="8" y="10" width="1024" height="196" rx="12" />' +
            '<rect class="lane-bg lane-bot" x="8" y="218" width="1024" height="218" rx="12" />' +
            '<text class="lane-title t-accent" x="24" y="34">TRACK 1 · EXISTING ORDER IN FCS (MOE Order No. / Drug Receipt No. / EDS No.)</text>' +
            '<text class="lane-title t-queue" x="24" y="242">TRACK 2 · NEW MANUAL ORDER (Case No. / HKID — no existing drug order loaded)</text>' +

            '<!-- Track 1 Nodes -->' +
            svgBox(24, 52, 165, 64, "n-accent", ["1. Search FCS DB", "Loads existing order", "service_dtm = FILLED"]) +
            svgBox(228, 52, 182, 64, "n-decision", ["2. Linked or Spec set?", "appt_seq > 0 OR", "Spec & Unit filled"]) +
            svgBox(462, 128, 194, 64, "n-opas", ["OPAS Today Only (1 day)", "Arrived today → Attendance List", "None today → skip list"]) +
            svgBox(698, 52, 148, 64, "n-fcs", ["Payment Screen", "Refreshes OPAS if", "already linked"]) +
            svgBox(880, 52, 136, 64, "n-ok", ["Save: UPDATE", "Outcome C", "No dup-appt check"]) +

            '<!-- Track 1 Arrows -->' +
            svgEdge("M 189 84 L 226 84", "") +
            svgEdge("M 410 76 L 696 76", "e-accent", "YES → straight to Payment Screen", 552, 69) +
            svgEdge("M 319 116 L 319 160 L 460 160", "e-queue", "NO (unlinked)", 390, 152) +
            svgEdge("M 656 160 L 772 160 L 772 118", "e-queue") +
            svgEdge("M 846 84 L 878 84", "e-ok") +

            '<!-- Track 2 Nodes -->' +
            svgBox(24, 264, 182, 64, "n-opas", ["1. Query OPAS (7 days)", "Reads recent arrivals", "service_dtm = BLANK"]) +
            svgBox(246, 264, 174, 64, "n-decision", ["2. Arrivals in 7 days?", "And did shroff pick", "an attended visit?"]) +
            svgBox(466, 254, 186, 64, "n-fcs", ["Attendance History", "Row picked → appt_seq > 0", "→ Payment Screen"]) +
            svgBox(466, 352, 186, 64, "n-muted", ["Spec / Unit Picker", "0 rows or Do Not Assoc.", "appt_seq = -1 → Payment"]) +
            svgBox(692, 254, 154, 64, "n-decision", ["Save: Dup Check", "fc_opas_attn JOIN", "fc_drug_charging"]) +

            svgBox(880, 242, 136, 46, "n-ok", ["A · Free → Saved", "INSERT 4 tables"]) +
            svgBox(880, 298, 136, 46, "n-warn", ["B · Used → Blocked", "Error 20012"]) +
            svgBox(880, 358, 136, 50, "n-muted", ["C · Skip Dup Check", "INSERT appt_seq = -1"]) +

            '<!-- Track 2 Arrows -->' +
            svgEdge("M 206 296 L 244 296", "") +
            svgEdge("M 420 286 L 464 286", "e-ok") +
            svgEdge("M 333 328 L 333 384 L 464 384", "e-muted", "0 rows / Do Not Assoc.", 398, 376) +
            svgEdge("M 652 286 L 690 286", "e-ok") +
            svgEdge("M 846 276 L 878 265", "e-ok") +
            svgEdge("M 846 300 L 878 318", "e-warn") +
            svgEdge("M 652 384 L 878 384", "e-muted", "No appt_seq → skips check", 765, 376) +
          '</svg>' +
        '</div>' +
      '</section>'
    );
  }

  var ALL_PATHS = [
    {
      num: 1,
      group: "track1",
      trackLabel: "Track 1 · Existing",
      trackClass: "tag-existing",
      happy: true,
      happyLabel: "Happy flow (MOE)",
      searchKey: "MOE / Receipt / EDS",
      condition: "Already linked (appt_seq > 0), OPAS appointment valid & attended",
      screens: "Payment Screen directly (OPAS info refreshed)",
      outcome: "Saved · UPDATE (C)",
      outcomeClass: "out-ok",
      dbNote: "Updates existing order rows (service_dtm unchanged); inserts receipt."
    },
    {
      num: 2,
      group: "track1",
      trackLabel: "Track 1 · Existing",
      trackClass: "tag-existing",
      happy: false,
      searchKey: "MOE / Receipt / EDS",
      condition: "Already linked (appt_seq > 0), but appointment was cancelled in OPAS",
      screens: "Payment Screen → Delink confirmation prompt",
      outcome: "Delink & re-search",
      outcomeClass: "out-queue",
      dbNote: "Delinks old appt_seq in FCS & NBI, then automatically re-runs the search."
    },
    {
      num: 3,
      group: "track1",
      trackLabel: "Track 1 · Existing",
      trackClass: "tag-existing",
      happy: false,
      searchKey: "MOE / Receipt / EDS",
      condition: "Already linked (appt_seq > 0), but patient has not marked attendance in OPAS",
      screens: "Payment Screen → Alert: \"Please mark attendance before proceeding to drug payment!\"",
      outcome: "Blocked · Alert",
      outcomeClass: "out-warn",
      dbNote: "Nothing written until attendance is marked in OPAS."
    },
    {
      num: 4,
      group: "track1",
      trackLabel: "Track 1 · Existing",
      trackClass: "tag-existing",
      happy: false,
      searchKey: "MOE / Receipt / EDS",
      condition: "Not linked (appt_seq < 1 & Spec/Unit blank) and patient arrived TODAY",
      screens: "Attendance History (Today only) → pick visit (or Do Not Assoc. → Spec/Unit) → Payment Screen",
      outcome: "Saved · UPDATE (C)",
      outcomeClass: "out-ok",
      dbNote: "Updates existing fc_opas_attn row; logs fc_moe_auto_delink_log if appt_seq changes from -1."
    },
    {
      num: 5,
      group: "track1",
      trackLabel: "Track 1 · Existing",
      trackClass: "tag-existing",
      happy: false,
      searchKey: "MOE / Receipt / EDS",
      condition: "Not linked & no arrival today (OR OPAS Spec & Unit already filled)",
      screens: "Payment Screen directly (no attendance list)",
      outcome: "Saved · UPDATE (C)",
      outcomeClass: "out-ok",
      dbNote: "Updates existing order rows using original service_dtm; no duplicate-appt check."
    },
    {
      num: 6,
      group: "track2",
      trackLabel: "Track 2 · Manual",
      trackClass: "tag-new",
      happy: true,
      happyLabel: "Happy flow (Manual)",
      searchKey: "Case No. / HKID",
      condition: "Arrived within past 7 days → shroff picks a FREE visit",
      screens: "Attendance History (7 days) → Payment Screen (Spec & Unit auto-filled)",
      outcome: "Saved · INSERT (A)",
      outcomeClass: "out-ok",
      dbNote: "Dup check passes → INSERTs fc_opas_attn (appt_seq > 0), fc_drug_charging (from 1001), fc_case_services, fc_receipts."
    },
    {
      num: 7,
      group: "track2",
      trackLabel: "Track 2 · Manual",
      trackClass: "tag-new",
      happy: false,
      searchKey: "Case No. / HKID",
      condition: "Arrived within past 7 days → shroff picks a visit ALREADY USED by another active drug order",
      screens: "Attendance History (7 days) → Payment Screen (Spec & Unit auto-filled)",
      outcome: "Blocked · Error 20012",
      outcomeClass: "out-warn",
      dbNote: "Dup check finds active row (status_cde <> 'CC') at this hospital → aborts Save; nothing written."
    },
    {
      num: 8,
      group: "track2",
      trackLabel: "Track 2 · Manual",
      trackClass: "tag-new",
      happy: false,
      searchKey: "Case No. / HKID",
      condition: "OPAS row in past 7 days has NO Attn Time (booked only, not arrived)",
      screens: "Attendance History (7 days) → clicking OK is blocked (\"has not marked attendance\")",
      outcome: "Blocked · Selection",
      outcomeClass: "out-warn",
      dbNote: "Cannot proceed to Payment Screen with an unattended row."
    },
    {
      num: 9,
      group: "track2",
      trackLabel: "Track 2 · Manual",
      trackClass: "tag-new",
      happy: false,
      searchKey: "Case No. / HKID",
      condition: "Arrived within past 7 days → shroff ticks \"Do Not Associate Attendance\"",
      screens: "Attendance History → Spec / Unit Picker → Payment Screen",
      outcome: "Saved · INSERT -1 (C)",
      outcomeClass: "out-neutral",
      dbNote: "Dup check skipped → INSERTs 4 tables with fc_opas_attn.appt_seq = -1 (no OPAS appointment/attendance linked)."
    },
    {
      num: 10,
      group: "track2",
      trackLabel: "Track 2 · Manual",
      trackClass: "tag-new",
      happy: false,
      searchKey: "Case No. / HKID",
      condition: "No attendance in past 7 days (0 rows returned from OPAS)",
      screens: "Spec / Unit Picker directly → Payment Screen",
      outcome: "Saved · INSERT -1 (C)",
      outcomeClass: "out-neutral",
      dbNote: "Dup check skipped → INSERTs 4 tables with fc_opas_attn.appt_seq = -1 (Spec & Unit only; dummy OP case if blank)."
    },
    {
      num: 11,
      group: "btn",
      trackLabel: "Payment Screen",
      trackClass: "tag-mid",
      happy: false,
      searchKey: "Attendance List btn",
      condition: "Order is ALREADY linked (appt_seq > 0)",
      screens: "Attendance History (7 days, LOCKED: OK & checkbox disabled; banner if 0 rows)",
      outcome: "Read-only",
      outcomeClass: "out-neutral",
      dbNote: "Inspect only — click Cancel to return to Payment Screen."
    },
    {
      num: 12,
      group: "btn",
      trackLabel: "Payment Screen",
      trackClass: "tag-mid",
      happy: false,
      searchKey: "Attendance List btn",
      condition: "Order is NOT linked (appt_seq <= 0) and 1+ arrivals exist in past 7 days",
      screens: "Attendance History (7 days, editable) → confirm \"override appointment association?\" → Payment Screen",
      outcome: "Keeps A/B/C mode",
      outcomeClass: "out-ok",
      dbNote: "Attaches visit in memory; Save still follows UPDATE (if MOE/Receipt) or INSERT A/B (if new manual)."
    },
    {
      num: 13,
      group: "btn",
      trackLabel: "Payment Screen",
      trackClass: "tag-mid",
      happy: false,
      searchKey: "Attendance List btn",
      condition: "Order is NOT linked (appt_seq <= 0) and 0 arrivals exist in past 7 days",
      screens: "Spec / Unit Picker → Payment Screen",
      outcome: "Keeps C mode",
      outcomeClass: "out-neutral",
      dbNote: "Sets manual Spec & Unit only; no appointment linked."
    }
  ];

  var matrixFilter = "all";

  function renderMatrixRows(filter) {
    var list = ALL_PATHS.filter(function (p) {
      if (filter === "all") return true;
      if (filter === "happy") return p.happy;
      return p.group === filter;
    });

    return list.map(function (p) {
      var rowCls = p.happy ? ' class="af-row-happy"' : "";
      var happyBadge = p.happy
        ? '<span class="af-happy-pill">★ ' + esc(p.happyLabel) + '</span>'
        : "";
      return (
        '<tr' + rowCls + '>' +
          '<td class="af-col-num"><b>#' + p.num + '</b></td>' +
          '<td><span class="af-tag ' + p.trackClass + '">' + esc(p.trackLabel) + '</span><div class="af-subkey">' + esc(p.searchKey) + '</div></td>' +
          '<td>' + happyBadge + esc(p.condition) + '</td>' +
          '<td>' + esc(p.screens) + '</td>' +
          '<td><span class="af-out ' + p.outcomeClass + '">' + esc(p.outcome) + '</span><div class="af-dbnote">' + esc(p.dbNote) + '</div></td>' +
        '</tr>'
      );
    }).join("");
  }

  function renderCompleteMatrix() {
    var filters = [
      ["all", "All paths (13)"],
      ["happy", "★ Happy flows (2)"],
      ["track1", "Track 1 · Existing (5)"],
      ["track2", "Track 2 · Manual (5)"],
      ["btn", "Attendance List btn (3)"]
    ];

    var pills = filters.map(function (f) {
      var on = f[0] === matrixFilter ? " on" : "";
      return '<button type="button" class="af-mfilter' + on + '" data-mf="' + f[0] + '">' + esc(f[1]) + '</button>';
    }).join("");

    return (
      '<section class="af-card">' +
        '<div class="af-head">' +
          '<div>' +
            '<p class="af-kicker">4 · Complete scenario matrix</p>' +
            '<h2>All 13 possible paths — not infinite</h2>' +
          '</div>' +
          '<span class="af-pill">5 Existing + 5 Manual + 3 Attendance List button</span>' +
        '</div>' +
        '<p class="af-lead">Every appointment &amp; attendance scenario in FCS Drug Payment falls into one of the <b>13 finite paths</b> below. The two <b>Happy Flows</b> (#1 for MOE and #6 for Case No. / HKID) are highlighted.</p>' +
        '<div class="af-mfilters" role="group" aria-label="Filter scenario matrix">' + pills + '</div>' +
        '<div class="af-table-wrap">' +
          '<table class="plain af-table af-matrix-table">' +
            '<thead><tr>' +
              '<th>#</th>' +
              '<th>Track &amp; Search</th>' +
              '<th>Condition &amp; Shroff Action</th>' +
              '<th>Screens Shown</th>' +
              '<th>Outcome &amp; DB Impact</th>' +
            '</tr></thead>' +
            '<tbody id="af-matrix-body">' + renderMatrixRows(matrixFilter) + '</tbody>' +
          '</table>' +
        '</div>' +
        '<p class="af-sql-note"><b>Early routing exits (before any order opens):</b> HN/AE case numbers and non-FCS receipts auto-route to <b>SFI</b>. Unknown Case/HKID returns <b>Record Not Found</b>. Unfound MOE checks check digit, missing chargeable unit (9999), CMS sync wait, or pay flag X (not required).</p>' +
      '</section>'
    );
  }

  function renderSaveComparison() {
    return (
      '<section class="af-card">' +
        '<div class="af-head">' +
          '<div>' +
            '<p class="af-kicker">5 · System &amp; database impact on Save</p>' +
            '<h2>Which tables and columns change for Outcomes A, B, and C</h2>' +
          '</div>' +
          '<span class="af-pill">Decided by whether service_dtm is blank or already filled</span>' +
        '</div>' +
        '<table class="plain af-table">' +
          '<thead><tr>' +
            '<th>Table / Rule</th>' +
            '<th>Outcome A · New manual + Visit</th>' +
            '<th>Outcome B · New manual + Used visit</th>' +
            '<th>Outcome C · Existing order OR No visit</th>' +
          '</tr></thead>' +
          '<tbody>' +
            '<tr><td><b>How you got here</b></td><td>Case / HKID → picked a free arrival</td><td>Case / HKID → picked an already-used arrival</td><td>MOE / Receipt (existing), OR Case / HKID with no visit</td></tr>' +
            '<tr><td><b><span class="mono">service_dtm</span> before Save</b></td><td>Blank (Save creates new timestamp)</td><td>Blank</td><td>Already filled (existing) or Blank (no visit)</td></tr>' +
            '<tr><td><b>Duplicate appt check</b></td><td class="c-ok">Runs → 0 rows found (Pass)</td><td class="c-warn">Runs → 1 row found (<b>Error 20012</b>)</td><td>Skipped (not run)</td></tr>' +
            '<tr><td><b><span class="mono">fc_opas_attn</span></b></td><td><b>INSERT</b> row: <span class="mono">appt_seq &gt; 0</span>, <span class="mono">service_dtm = Save time</span>, <span class="mono">slot_datetime</span>, <span class="mono">payment_dtm</span>, <span class="mono">opas_spec/unit</span>, new <span class="mono">nbi_seq_num</span></td><td>No row written (aborted)</td><td>Existing: <b>UPDATE</b> row (logs <span class="mono">fc_moe_auto_delink_log</span> if <span class="mono">-1 → appt_seq</span>). No visit: <b>INSERT</b> with <span class="mono">appt_seq = -1</span></td></tr>' +
            '<tr><td><b><span class="mono">fc_drug_charging</span></b></td><td><b>INSERT</b> manual line(s): <span class="mono">moe_order_no = blank</span>, <span class="mono">seq_no</span> from <span class="mono">1001</span>, <span class="mono">status_cde = \'IS\'</span></td><td>No row written (aborted)</td><td>Existing: <b>UPDATE</b> existing order rows. No visit: <b>INSERT</b> from <span class="mono">1001</span></td></tr>' +
            '<tr><td><b><span class="mono">fc_case_services</span></b></td><td><b>INSERT</b> new drug service (<span class="mono">hospital_cde, case_no, service_dtm, pay_cde, charge_amt</span>)</td><td>No row written (aborted)</td><td>Existing: <b>UPDATE</b> service row. No visit: <b>INSERT</b> (auto-generates dummy <span class="mono">OP</span> case if blank)</td></tr>' +
            '<tr><td><b><span class="mono">fc_receipts</span></b></td><td><b>INSERT</b> new receipt (<span class="mono">status_cde = \'IS\'</span>, debit)</td><td>No row written (aborted)</td><td><b>INSERT</b> new receipt tied to the order\'s <span class="mono">service_dtm</span></td></tr>' +
          '</tbody>' +
        '</table>' +
        '<div class="af-callout">' +
          '<strong>Key distinction: does filling in OPAS Spec &amp; Unit mean there is an attendance or appointment? No.</strong>' +
          '<p>When no OPAS arrival is linked (Paths #9 &amp; #10), Save still inserts a row into <span class="mono">fc_opas_attn</span> purely to store the manually chosen <span class="mono">opas_spec</span> &amp; <span class="mono">opas_unit</span>. Nothing is created in OPAS: <span class="mono">appt_seq = -1</span>, <span class="mono">slot_datetime = NULL</span>, and <span class="mono">payment_dtm = NULL</span>.</p>' +
        '</div>' +
        '<p class="af-sql-note"><b>Duplicate-appointment rule:</b> Checks <span class="mono">fc_opas_attn</span> joined to <span class="mono">fc_drug_charging</span> (on <span class="mono">hospital_cde + case_no + service_dtm</span>) for any row at the same <b>hospital</b> with matching <span class="mono">appt_seq</span> and <span class="mono">status_cde &lt;&gt; \'CC\'</span>. Because it checks hospital-wide (not per case), a visit already used under another case number still blocks Save.</p>' +
      '</section>'
    );
  }

  function renderFaq() {
    var items = FAQ_ITEMS.map(function (it, idx) {
      return (
        '<details class="af-faq"' + (idx === 0 ? " open" : "") + '>' +
          '<summary>' + esc(it.q) + '</summary>' +
          '<p>' + esc(it.a) + '</p>' +
        '</details>'
      );
    }).join("");

    return (
      '<section class="af-card">' +
        '<div class="af-head">' +
          '<div>' +
            '<p class="af-kicker">6 · Common confusion decoder</p>' +
            '<h2>Why did FCS do that?</h2>' +
          '</div>' +
          '<span class="af-pill">Quick answers for users &amp; reviewers</span>' +
        '</div>' +
        '<div class="af-faq-list">' + items + '</div>' +
      '</section>'
    );
  }

  function render() {
    root.innerHTML =
      '<div class="af-wrap">' +
        renderTimeline() +
        renderInteractiveSearch() +
        renderArchitectureDiagram() +
        renderCompleteMatrix() +
        renderSaveComparison() +
        renderFaq() +
      '</div>';
  }

  root.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-sc]");
    if (btn) {
      activeScenario = btn.getAttribute("data-sc");
      root.querySelectorAll("[data-sc]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-sc") === activeScenario);
      });
      var sc = SCENARIOS.filter(function (s) { return s.id === activeScenario; })[0];
      if (sc) {
        document.getElementById("af-scenario-body").innerHTML = renderScenarioPanel(sc);
      }
      return;
    }

    var mf = e.target.closest("[data-mf]");
    if (mf) {
      matrixFilter = mf.getAttribute("data-mf");
      root.querySelectorAll("[data-mf]").forEach(function (b) {
        b.classList.toggle("on", b.getAttribute("data-mf") === matrixFilter);
      });
      var tbody = document.getElementById("af-matrix-body");
      if (tbody) tbody.innerHTML = renderMatrixRows(matrixFilter);
    }
  });

  render();
})();
