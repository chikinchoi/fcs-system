(function () {
  var root = document.getElementById("view-switchover");
  if (!root) return;

  var programs = [
    "PBRC_EFCS_MAIN_APP",
    "FCS_GENERIC_WSS",
    "FCS_PAYHA_GENERIC_WSS",
    "KIOSK_KIOSK_GENERIC_WSS"
  ];

  var sides = [
    {
      title: "DC6 → DC8",
      server: "wls2_fcs_prd",
      fromHost: "76a",
      toHost: "78a",
      fromWls: "wls1",
      toWls: "wls2"
    },
    {
      title: "DC8 → DC6",
      server: "wls1_fcs_prd",
      fromHost: "78a",
      toHost: "76a",
      fromWls: "wls2",
      toWls: "wls1"
    }
  ];

  root.innerHTML =
    '<div class="switch-grid">' +
    sides.map(column).join("") +
    "</div>";

  function column(side) {
    return '<section class="switch-col"><h2>' + esc(side.title) + "</h2><ol>" +
      soiStep() +
      "<li>Deploy the four programs on <span class=\"mono\">" + esc(side.server) + "</span> when DC6 and DC8 are not in sync." +
      "<ul>" + programs.map(function (name) { return "<li><span class=\"mono\">" + esc(name) + "</span></li>"; }).join("") + "</ul></li>" +
      "<li>Update <span class=\"mono\">fcs_config_parameter</span>. Preview, then update, then verify.</li>" +
      "<li>" + sqlBlock(side) + "</li>" +
      "<li>Restart <span class=\"mono\">" + esc(side.server) + "</span>. That server is primary after this switch.</li>" +
      "</ol></section>";
  }

  function soiStep() {
    return "<li>Fill in the SOI according to the GTM status. The number in the SOI and in <span class=\"mono\">switchip</span> is the number GTM shows as Disabled." +
      "<ul>" +
      "<li>SOI: <a href=\"https://soi-ui.prdcld1.ha.org.hk/ExSOI/Home\" target=\"_blank\" rel=\"noopener\">https://soi-ui.prdcld1.ha.org.hk/ExSOI/Home</a></li>" +
      "<li>GTM: <a href=\"http://t3portal-corp-is1/GTM/PROD\" target=\"_blank\" rel=\"noopener\">http://t3portal-corp-is1/GTM/PROD</a></li>" +
      "<li>Search FCS, then <span class=\"mono\">fcs-corp-prd.server.ha.org.hk</span>. When 1 is Disabled, fill <span class=\"mono\">fcs-corp-prd 1</span>.</li>" +
      "<li>Search <span class=\"mono\">fcs-corp-hapay-prd.server.ha.org.hk</span>. When 2 is Disabled, fill <span class=\"mono\">fcs-corp-hapay-prd 2</span>.</li>" +
      "</ul>" +
      "<p>IP switchover is performed by DC Operation.</p>" +
      "<ol>" +
      "<li>Login <span class=\"mono\">isssrv01</span> as <span class=\"mono\">pdcopr</span>. When isssrv01 is down, login <span class=\"mono\">isssrv02</span> as <span class=\"mono\">pdcopr</span>.</li>" +
      "<li>Type <span class=\"mono\">/usr/local/bin/switchip</span> with the value filled for <span class=\"mono\">fcs-corp-prd</span>. When 1 is Disabled, that is <span class=\"mono\">/usr/local/bin/switchip fcs-corp-prd 1</span>.</li>" +
      "<li>Type <span class=\"mono\">/usr/local/bin/switchip</span> with the value filled for <span class=\"mono\">fcs-corp-hapay-prd</span>. When 2 is Disabled, that is <span class=\"mono\">/usr/local/bin/switchip fcs-corp-hapay-prd 2</span>.</li>" +
      "<li>When the output is Failover failed, inform PBRC support Andy Tse 61213690.</li>" +
      "</ol></li>";
  }

  function sqlBlock(side) {
    var fromLike = like(side.fromHost, side.fromWls);
    var toLike = like(side.toHost, side.toWls);
    return "Preview" +
      sql(
        "SELECT id, value\n" +
        "FROM fcs_config_parameter\n" +
        "WHERE " + fromLike + ";"
      ) +
      "Update" +
      sql(
        "UPDATE fcs_config_parameter\n" +
        "SET value = REPLACE(REPLACE(value, '" + side.fromHost + "', '" + side.toHost + "'), '" + side.fromWls + "', '" + side.toWls + "')\n" +
        "WHERE " + fromLike + ";\n\n" +
        "COMMIT;"
      ) +
      "Verify" +
      sql(
        "SELECT id, value\n" +
        "FROM fcs_config_parameter\n" +
        "WHERE " + toLike + ";"
      );
  }

  function like(host, wls) {
    return "value LIKE '%" + host + "%'\n   OR value LIKE '%" + wls + "%'";
  }

  function sql(text) {
    return '<pre class="sql">' + esc(text) + "</pre>";
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
})();
