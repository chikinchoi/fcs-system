(function () {
  var root = document.getElementById("view-map");
  if (!root) return;

  var rows = [
    { y: 56, from: ["CMS / MOE", ["Charge header and detail", "replication into FCS"], "path", "out"], to: ["SDC creation", ["Header and detail triggers", "Case, charging, PayHA queue"], "sdc", "app"] },
    { y: 164, from: ["Cashier PC", ["Shroff workstation", "Opens the frontend"], "", "out"], to: ["Frontend", ["opas_login.jsp and shroff", "16495 / 28495 / 34495"], "reg-frontend", "app"] },
    { y: 272, from: ["HA Pay", ["HA Pay client", "Calls the PayHA API"], "", "out"], to: ["PayHA API", ["Service /payha", "Ports ending 497"], "reg-payha", "app"] },
    { y: 380, from: ["Kiosk", ["Kiosk client", "Calls the Kiosk API"], "", "out"], to: ["Kiosk API", ["Service /kiosk", "Ports ending 496"], "reg-kiosk", "app"] },
    { y: 488, from: ["PMS", ["PMS client", "PMS searches use Generic"], "", "out"], to: ["FCS Generic", ["Service /fcs", "Ports ending 495"], "reg-generic", "app"] },
    { y: 596, from: ["Day-end", ["Drug interface cron", "Non-prod jobs are listed"], "dayend", "batch"], to: ["Drug interface", ["Shell jobs per hospital", "Writes the FCS database"], "dayend", "batch"] }
  ];

    var parts = rows.map(function (row) {
    var midY = row.y + 46;
    var intoData = row.to[0] === "SDC creation"
      ? arrow(584, midY, 620, midY) +
        '<line class="map-line" x1="620" y1="' + midY + '" x2="620" y2="200"/>' +
        arrow(620, 200, 756, 200)
      : arrow(584, midY, 708, midY);
    return node(24, row.y, 226, 92, row.from) +
      node(348, row.y, 236, 92, row.to) +
      arrow(250, midY, 348, midY) +
      intoData;
  }).join("");

  root.innerHTML =
    '<div class="fcs-map">' +
    "<h1>FCS map</h1>" +
    "<p class=\"src\">Callers are on the left, FCS services in the middle, and the shared database on the right. A clickable box opens that page. Frontend and PayHA also call OPAS.</p>" +
    '<svg viewBox="0 0 1080 720" role="img" aria-label="FCS component map">' +
    "<defs><marker id=\"map-arrow\" markerWidth=\"8\" markerHeight=\"8\" refX=\"7\" refY=\"4\" orient=\"auto\"><path d=\"M0,0 L8,4 L0,8 Z\"></path></marker></defs>" +
    '<rect class="map-frame" x="12" y="36" width="250" height="664" rx="10"/>' +
    '<rect class="map-frame" x="336" y="36" width="260" height="664" rx="10"/>' +
    '<rect class="map-frame" x="744" y="36" width="316" height="664" rx="10"/>' +
    '<text class="map-lane" x="24" y="28">CALLERS</text>' +
    '<text class="map-lane" x="348" y="28">FCS SERVICES</text>' +
    '<text class="map-lane" x="756" y="28">OUTSIDE AND DATA</text>' +
    parts +
    '<line class="map-line" x1="708" y1="210" x2="708" y2="642"/>' +
    arrow(708, 390, 756, 390) +
    node(756, 56, 288, 100, ["OPAS", ["Login, DHP, and patient name", "Frontend and PayHA call it"], "dhp-flow", "out"]) +
    arrow(584, 210, 660, 210) +
    '<line class="map-line" x1="660" y1="210" x2="660" y2="106"/>' +
    arrow(660, 106, 756, 106) +
    arrow(584, 318, 640, 318) +
    '<line class="map-line" x1="640" y1="318" x2="640" y2="140"/>' +
    arrow(640, 140, 756, 140) +
    node(756, 188, 288, 470, ["Oracle FCS", [
      "Procedures for the four services",
      "SDC case, charging, attendance",
      "PayHA queue fc_sdc_txn_index",
      "Station row HOSP_STATION_MAPPING",
      "MOE and receipts reads this"
    ], "health", "data"]) +
    "</svg></div>";

  root.addEventListener("click", openBox);
  root.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    openBox(e);
  });

  function openBox(e) {
    var nodeEl = e.target.closest ? e.target.closest("[data-go]") : null;
    if (!nodeEl) return;
    var id = nodeEl.getAttribute("data-go");
    if (!id) return;
    var btn = document.querySelector('.side [data-module="' + id + '"]');
    if (btn) btn.click();
  }

  function node(x, y, w, h, spec) {
    var go = spec[2];
    var lines = spec[1].map(function (line, i) {
      return '<text class="map-sub" x="' + (x + 14) + '" y="' + (y + 46 + i * 16) + '">' + esc(line) + "</text>";
    }).join("");
    return '<g class="map-node' + (go ? " map-go" : "") + '" data-tone="' + spec[3] + '" data-go="' + go + '"' +
      (go ? ' tabindex="0" role="button"' : "") + ">" +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="8"/>' +
      '<text class="map-title" x="' + (x + 14) + '" y="' + (y + 26) + '">' + esc(spec[0]) + "</text>" +
      lines +
      "</g>";
  }

  function arrow(x1, y1, x2, y2) {
    return '<line class="map-line" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" marker-end="url(#map-arrow)"/>';
  }

  function esc(text) {
    return String(text).replace(/[&<>"]/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch];
    });
  }
})();
