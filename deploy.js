(function () {
  var root = document.getElementById("view-deploy");
  if (!root) return;

  var groups = [
    {
      title: "Build",
      id: "deploy-build",
      rows: [
        { env: "kiosk", command: "mvn clean package" },
        { env: "payha", command: "mvn -Dapp.version=1.0.0 -Ddeploy.version=1.0.0.999 -Dmaven.test.skip=true clean package" },
        { env: "generic_wss", command: "mvn clean package" }
      ]
    },
    {
      title: "FCS_MAIN_APP",
      id: "deploy-main",
      rows: [
        { env: "dev", command: "deploy_eap.sh redeploy wls1_fcs_dev fcsNONPRD1 1.0.0" },
        {
          env: "sit",
          command: "deploy_eap.sh redeploy wls1_fcs_sit PBRC_EFCS_MAIN_APP 1.0.0",
          note: "(it's normal using PBRC_EFCS_MAIN_APP in command but use fcsNONPRD1 when upload.)"
        },
        { env: "uat", command: "deploy_eap.sh redeploy wls1_fcs_uat PBRC_EFCS_MAIN_APP 1.0.0" },
        { env: "fps", command: "deploy_eap.sh redeploy wls1_fcs_fps fcsNONPRD1 1.0.0" },
        { env: "prd", sub: "dc6, wls1_fcs_prd", prd: true, command: "deploy_eap.sh redeploy wls1_fcs_prd PBRC_EFCS_MAIN_APP 1.0.0" },
        { env: "prd", sub: "dc8, wls2_fcs_prd", prd: true, command: "deploy_eap.sh redeploy wls2_fcs_prd PBRC_EFCS_MAIN_APP 1.0.0" }
      ]
    },
    {
      title: "FCS_GENERIC_WSS",
      id: "deploy-generic",
      rows: [
        { env: "dev", note: "Deploy by WebLogic manually." },
        { env: "sit", command: "deploy_eap.sh redeploy wls1_fcs_sit FCS_GENERIC_WSS 1.0.0" },
        { env: "uat", command: "deploy_eap.sh redeploy wls1_fcs_uat FCS_GENERIC_WSS 1.0.0" },
        { env: "fps", note: "Deploy by WebLogic manually." },
        { env: "prd", sub: "dc6, wls1_fcs_prd", prd: true, command: "deploy_eap.sh redeploy wls1_fcs_prd FCS_GENERIC_WSS 1.0.0" },
        { env: "prd", sub: "dc8, wls2_fcs_prd", prd: true, command: "deploy_eap.sh redeploy wls2_fcs_prd FCS_GENERIC_WSS 1.0.0" }
      ]
    },
    {
      title: "PAYHA_GENERIC_WSS",
      id: "deploy-payha",
      rows: [
        { env: "dev" },
        { env: "sit", command: "deploy_eap.sh redeploy wls1_fcs_sit FCS_PAYHA_GENERIC_WSS 1.0.0" },
        { env: "uat", command: "deploy_eap.sh redeploy wls1_fcs_uat FCS_PAYHA_GENERIC_WSS 1.0.0" },
        { env: "fps", command: "deploy_eap.sh redeploy wls1_fcs_fps FCS_PAYHA_GENERIC_WSS 1.0.0" },
        { env: "prd", sub: "dc6, wls1_fcs_prd", prd: true, command: "deploy_eap.sh redeploy wls1_fcs_prd FCS_PAYHA_GENERIC_WSS 1.0.0" },
        { env: "prd", sub: "dc8, wls2_fcs_prd", prd: true, command: "deploy_eap.sh redeploy wls2_fcs_prd FCS_PAYHA_GENERIC_WSS 1.0.0" }
      ]
    },
    {
      title: "KIOSK_GENERIC_WSS",
      id: "deploy-kiosk",
      rows: [
        { env: "dev", command: "deploy_eap.sh redeploy wls1_fcs_dev KIOSK_KIOSK_GENERIC_WSS 1.0.0" },
        { env: "sit", command: "deploy_eap.sh redeploy wls1_fcs_sit KIOSK_KIOSK_GENERIC_WSS 1.0.0" },
        { env: "uat", command: "deploy_eap.sh redeploy wls1_fcs_uat KIOSK_KIOSK_GENERIC_WSS 1.0.0" },
        { env: "fps" },
        { env: "prd", sub: "dc6, wls1_fcs_prd", prd: true, command: "deploy_eap.sh redeploy wls1_fcs_prd KIOSK_KIOSK_GENERIC_WSS 1.0.0" },
        { env: "prd", sub: "dc8, wls2_fcs_prd", prd: true, command: "deploy_eap.sh redeploy wls2_fcs_prd KIOSK_KIOSK_GENERIC_WSS 1.0.0" }
      ]
    }
  ];

  var jumps = groups.filter(function (group) { return group.id !== "deploy-build"; });

  root.innerHTML =
    '<div class="deploy-page">' +
    '<div class="deploy-jump">' +
    jumps.map(function (group) {
      return '<button type="button" data-jump="' + group.id + '">' + esc(group.title) + "</button>";
    }).join("") +
    "</div>" +
    card(groups[0], 0) +
    '<div class="deploy-run">' +
    '<p class="deploy-lead">Copy a line and run it on the server. A red row is production.</p>' +
    groups.slice(1).map(function (group, index) { return card(group, index + 1); }).join("") +
    "</div></div>";

  root.addEventListener("click", function (event) {
    var jump = event.target.closest("[data-jump]");
    if (jump) {
      var section = document.getElementById(jump.getAttribute("data-jump"));
      if (section) section.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    var button = event.target.closest("[data-copy]");
    if (!button) return;
    var parts = button.getAttribute("data-copy").split(":");
    var group = groups[Number(parts[0])];
    var text = group.rows[Number(parts[1])].command;
    var label = button.textContent;
    var done = function () {
      button.textContent = "Copied";
      setTimeout(function () { button.textContent = label; }, 1200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(text); done(); });
    } else {
      fallback(text);
      done();
    }
  });

  function card(group, index) {
    var rows = group.rows.map(function (row, rowIndex) {
      var sub = row.sub ? "<small>" + esc(row.sub) + "</small>" : "";
      var body = row.command
        ? "<code>" + esc(row.command) + "</code>" + (row.note ? '<p class="deploy-note">' + esc(row.note) + "</p>" : "")
        : '<span class="deploy-empty">' + esc(row.note || "N/A") + "</span>";
      var copy = row.command
        ? '<button type="button" data-copy="' + index + ":" + rowIndex + '">Copy</button>'
        : "<span></span>";
      return '<div class="deploy-row' + (row.prd ? " prd" : "") + '"><div class="deploy-env"><span>' + esc(row.env) + "</span>" + sub + "</div><div class=\"deploy-cmd\">" + body + "</div>" + copy + "</div>";
    }).join("");
    var kind = group.id === "deploy-build" ? " build" : "";
    var lead = group.id === "deploy-build" ? '<p class="deploy-lead">Run these in the project folder. They are not split by environment.</p>' : "";
    return '<section class="deploy-app' + kind + '" id="' + group.id + '"><h2>' + esc(group.title) + "</h2>" + lead + '<div class="deploy-list">' + rows + "</div></section>";
  }

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function fallback(text) {
    var area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
})();
