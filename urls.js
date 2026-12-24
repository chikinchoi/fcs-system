(function () {
  var root = document.getElementById("view-urls");
  if (!root) return;

  var fronts = [
    ["SIT", "https://fcs-corp-sit.server.ha.org.hk:16495"],
    ["UAT", "https://fcs-corp-uat.server.ha.org.hk:28495"],
    ["FPS", "https://fcs-corp-fps.server.ha.org.hk:25495"],
    ["Production", "https://fcs-corp-prd.server.ha.org.hk:34495"]
  ];

  var services = [
    ["SIT", "http://eaptst72a:14495/fcs", "http://eaptst72a:14497/payha", "http://eaptst72a:14496/kiosk"],
    ["UAT", "http://eaptst72e:26495/fcs", "http://eaptst72e:26497/payha", "http://eaptst72e:26496/kiosk"],
    ["FPS", "http://eaptst72g:23495/fcs", "http://eaptst72g:23497/payha", "http://eaptst72g:23496/kiosk"],
    ["Production server", "http://eapsrv76a:32495/fcs", "http://eapsrv76a:32497/payha", "http://eapsrv76a:32496/kiosk"],
    ["Production DNS", "http://fcs-corp-prd.server.ha.org.hk:32495/fcs", "http://fcs-corp-prd.server.ha.org.hk:32497/payha", "http://fcs-corp-prd.server.ha.org.hk:32497/kiosk"],
    ["Production list", "", "https://fcs-corp-hapay-prd.server.ha.org.hk:34497/payha", "https://fcs-corp-prd.server.ha.org.hk:34496/kiosk"]
  ];

  root.innerHTML =
    '<div class="charge-read">' +
    "<h2>Frontend pages</h2>" +
    "<p>OPAS login is <span class=\"mono\">opas_login.jsp</span>. Standalone is <span class=\"mono\">slogin.jsp</span>. MAM is <span class=\"mono\">mlogin.jsp</span>. Each environment uses the same host. The page opens without a query string. Login still needs a user id and a password, typed on the form.</p>" +
    "<p>OPAS and MAM read <span class=\"mono\">hospital_cde</span>, <span class=\"mono\">user_id</span>, <span class=\"mono\">workstation_id</span>, and <span class=\"mono\">location_id</span>. A missing hospital is an empty string. There is no default hospital code. On submit, <span class=\"mono\">proc_web_s_host_registered_ma7</span> looks up the workstation and skips the hospital filter when the code is empty. One approved row supplies that row's hospital. No row, or more than one row, returns not registered. A missing workstation is replaced by the caller PC name. <span class=\"mono\">user_id</span> only fills the box.</p>" +
    "<p>Standalone ignores <span class=\"mono\">hospital_cde</span> on the URL. The hospital list is alphabetical. The selected row comes from <span class=\"mono\">proc_web_s_host_registered_132</span> for the caller PC. When that PC has several approved rows, the procedure keeps one: station id, thermal port, octopus port, then hospital code, each descending. When the PC is not registered, no row is selected, so the browser shows the first hospital in the list.</p>" +
    '<table class="means-map"><thead><tr><th>Environment</th><th>OPAS login</th><th>Standalone</th><th>MAM</th></tr></thead><tbody>' +
    fronts.map(function (row) {
      var base = row[1];
      return "<tr><td>" + esc(row[0]) + "</td>" +
        link(base + "/fcsys/login/opas_login.jsp") +
        link(base + "/fcsys/login/slogin.jsp") +
        link(base + "/fcsys/login/mlogin.jsp") +
        "</tr>";
    }).join("") +
    "</tbody></table>" +

    "<h2>Web services</h2>" +
    "<p>FCS Generic WSS, PayHA, and Kiosk are the context roots used by the regression page. The production DNS kiosk line is stored as port 32497, the same port as PayHA. The published kiosk list uses port 34496.</p>" +
    '<table class="means-map"><thead><tr><th>Environment</th><th>FCS Generic WSS</th><th>PayHA</th><th>Kiosk</th></tr></thead><tbody>' +
    services.map(function (row) {
      return "<tr><td>" + esc(row[0]) + "</td>" + link(row[1]) + link(row[2]) + link(row[3]) + "</tr>";
    }).join("") +
    "</tbody></table>" +
    "</div>";

  function link(url) {
    if (!url) return "<td></td>";
    return '<td><a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(url) + "</a></td>";
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
