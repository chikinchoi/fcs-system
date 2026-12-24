(function () {
  var lead = "White text is the team HTML. Blue text is the Notion export from 14 Dec 2026.";
  var pages = [
    {
      id: "pbrc-pre",
      title: "PBRC pre-requisite",
      lead: "These task titles are in the team HTML. That file has no procedure for them. Blue text is the Notion export from 14 Dec 2026.",
      steps: [
        {
          title: "blackout EAP, DB, WLS servers during downtime (OEM) – before 00:00 and Auto-Messaging Blackout System (for pager)"
        },
        {
          title: "Submit CyberAck Request for EAP admin account (2 working days before maintenance)"
        },
        {
          title: "Send SOI (2 working days before downtime) to IOC to inform our downtime"
        }
      ]
    },
    {
      id: "pbrc-stop",
      title: "PBRC stop",
      lead: lead,
      steps: [
        {
          title: "Disable global audit 10-11:00 pm",
          task: 6
        },
        {
          title: "Disable Waiver Monitoring (after 23:50 and before 00:00)",
          task: 7
        },
        {
          title: "Deactivate PBRC Scheduler for day end assessment list and swap pager/callMyIT (stop service from 00:00 to 01:00)",
          task: 8
        },
        {
          title: "Stop NBI Cloud Scheduler & O/S balance checking for NBI @cdcpbr02 (stop service from 00:00 to 01:00) and managed server (until PBRC stopped)",
          task: 9
        },
        {
          title: "Stop xlogPBRC & OALA waiver processes (stop service from 00:00 to 01:00) (EAP Cloud)",
          task: 10
        },
        {
          title: "Stop miniBAR senders OCP4 ****select max(id) from billing_schema.as_encounter**** <--New step for performance of resume service",
          task: 11
        },
        {
          title: "Disable PBRC Load Balancer (by redeploy)",
          task: 12
        },
        {
          title: "Disable all schedulers in application servers including the agent restart at 00:45",
          task: 13
        },
        {
          title: "PayHA/Kiosk - Change to Maintenance Mode / Stop Managed servers (EAP) - ALL -> Maintenance mode",
          task: 14
        },
        {
          title: "Stop all PBRC WebLogic instances (skip IMM and stop IMM agent only)",
          task: 15
        }
      ]
    },
    {
      id: "pbrc-deploy",
      title: "PBRC deploy changes",
      lead: lead,
      steps: [
        {
          title: "Housekeeping of IMM Logging",
          task: 26
        },
        {
          title: "Housekeeping of global audit",
          task: 28
        },
        {
          title: "Post-Archive script - Grant access right",
          task: 29
        }
      ]
    },
    {
      id: "pbrc-resume",
      title: "PBRC resume",
      lead: lead,

      steps: [
        {
          title: "Start O/S balance checking for NBI@cdcpbr02 and NBI Cloud O/S",
          task: 37
        },
        {
          title: "Start NBI Scheduler at NBI Cloud Scheduler",
          task: 38
        },
        {
          title: "Start XlogPBRC & OALA Waiver processes (EAP Cloud)",
          task: 39
        },
        {
          title: "Enable global audit (need to manual run GATHER_GLOBAL_AUDIT_NO_PARSING if resume after 3am)",
          task: 41
        },
        {
          title: "Enable Waiver Monitoring",
          task: 42
        },
        {
          title: "Enable load balancer",
          task: 36
        },
        {
          title: "Enable all scheduled tasks in each App Server including agent restart at 00:45",
          task: 40
        },
        {
          title: "enable Pay HA and Kiosk after pbrc_gateway resumed",
          task: 33
        }
      ]
    }
  ];

  var STORE = "fcs-pbrc-text";
  pages.forEach(render);

  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE) || "{}"); }
    catch (e) { return {}; }
  }

  function render(page) {
    var store = loadStore();
    var notion = (window.PBRC_NOTION || {})[page.id] || {};
    var notes = notion.steps || [];
    var root = document.getElementById("view-" + page.id);
    if (!root) return;
    root.innerHTML =
      '<div class="pbrc-page">' +
      "<h1>" + esc(page.title) + "</h1>" +
      '<p class="pbrc-lead">' + esc(page.lead) + " Click the white or blue text to edit. The change stays in this browser.</p>" +
      '<div class="pbrc-jump">' +
      page.steps.map(function (step, i) {
        return '<button type="button" data-jump="' + page.id + "-" + i + '">' + esc(short(step.title)) + "</button>";
      }).join("") +
      "</div>" +
      page.steps.map(function (step, i) {
        return '<section class="pbrc-step" id="' + page.id + "-" + i + '">' +
          "<h2>" + esc(step.title) + "</h2>" +
          proc(store, page.id + ":" + i + ":html", step.task) +
          field(store, "pbrc-extra", page.id + ":" + i + ":notion", notes[i]) +
          "</section>";
      }).join("") +
      field(store, "pbrc-extra", page.id + ":page:notion", notion.page) +
      "</div>";
    root.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-jump]");
      if (btn && root.contains(btn)) {
        var target = document.getElementById(btn.getAttribute("data-jump"));
        if (target) target.scrollIntoView({ block: "start" });
        return;
      }
      var view = e.target.closest(".pbrc-note-view");
      if (!view || !root.contains(view) || e.target.closest("a")) return;
      var note = view.parentElement;
      note.classList.add("editing");
      var src = note.querySelector(".pbrc-note-src");
      src.focus();
    });
    root.addEventListener("focusout", function (e) {
      var src = e.target.closest(".pbrc-note-src");
      if (!src || !root.contains(src)) return;
      var note = src.parentElement;
      var text = src.innerText.replace(/\u00a0/g, " ");
      var next = loadStore();
      next[src.getAttribute("data-key")] = text;
      localStorage.setItem(STORE, JSON.stringify(next));
      note.querySelector(".pbrc-note-view").innerHTML = formatNotion(text);
      note.classList.remove("editing");
    });
    root.addEventListener("input", function (e) {
      var box = e.target.closest(".pbrc-proc");
      var pre = e.target.closest("pre[data-key]");
      if (box && root.contains(box)) {
        var next = loadStore();
        next[box.getAttribute("data-key")] = box.innerHTML;
        localStorage.setItem(STORE, JSON.stringify(next));
        return;
      }
      if (!pre || !root.contains(pre)) return;
      var next = loadStore();
      next[pre.getAttribute("data-key")] = pre.innerText.replace(/\u00a0/g, " ");
      localStorage.setItem(STORE, JSON.stringify(next));
    });
  }

  function proc(store, key, task) {
    var html = (window.PBRC_PROC || {})[String(task)];
    if (html == null && !Object.prototype.hasOwnProperty.call(store, key)) return "";
    var value = Object.prototype.hasOwnProperty.call(store, key) ? store[key] : html;
    return '<div class="pbrc-proc" contenteditable="true" spellcheck="false" data-key="' + key + '">' + value + "</div>";
  }

  function field(store, cls, key, source) {
    if ((source == null || source === "") && !Object.prototype.hasOwnProperty.call(store, key)) return "";
    var value = Object.prototype.hasOwnProperty.call(store, key) ? store[key] : source;
    return '<div class="pbrc-note ' + cls + '" data-key="' + key + '">' +
      '<div class="pbrc-note-view">' + formatNotion(value) + "</div>" +
      '<pre class="pbrc-note-src" contenteditable="plaintext-only" spellcheck="false" data-key="' + key + '">' + esc(value) + "</pre>" +
      "</div>";
  }

  function formatNotion(text) {
    var lines = String(text).replace(/\r\n/g, "\n").split("\n");
    var blocks = [];
    lines.forEach(function (raw) {
      var t = raw.trim();
      if (!t) {
        blocks.push({ type: "blank" });
        return;
      }
      var k = notionKind(t);
      var last = blocks[blocks.length - 1];
      if (k === "text" && last && /^[a-z("']/.test(t)) {
        if (last.type === "text" || last.type === "head" || last.type === "bullet") {
          last.text += " " + t;
          return;
        }
        if (last.type === "step") {
          last.body += " " + t;
          return;
        }
      }
      if (last && last.type === "code" && (k === "code" || k === "text") && notionCodeFollow(t)) {
        last.lines.push(t);
        return;
      }
      if (k === "head") blocks.push({ type: "head", text: t });
      else if (k === "rule") blocks.push({ type: "rule" });
      else if (k === "bullet") blocks.push({ type: "bullet", text: t.replace(/^[-–•]\s+/, "") });
      else if (k === "step") {
        var m = t.match(/^(\d+(?:\.\d+)?[.:]?)\s+([\s\S]*)$/);
        blocks.push({ type: "step", n: m[1], body: m[2] });
      } else if (k === "code") blocks.push({ type: "code", lines: [t] });
      else blocks.push({ type: "text", text: t });
    });
    var html = [];
    var bullets = [];
    function flushBullets() {
      if (!bullets.length) return;
      html.push("<ul>" + bullets.map(function (item) {
        return "<li>" + inline(item) + "</li>";
      }).join("") + "</ul>");
      bullets = [];
    }
    blocks.forEach(function (block) {
      if (block.type !== "bullet") flushBullets();
      if (block.type === "blank" || block.type === "rule") {
        if (block.type === "rule") html.push("<hr>");
        return;
      }
      if (block.type === "head") html.push("<h3>" + inline(block.text) + "</h3>");
      else if (block.type === "bullet") bullets.push(block.text);
      else if (block.type === "step") html.push('<p class="pbrc-step-line"><b>' + esc(block.n) + "</b><span>" + inline(block.body) + "</span></p>");
      else if (block.type === "code") html.push("<pre>" + esc(block.lines.join("\n")) + "</pre>");
      else if (/\*{3,}/.test(block.text)) html.push('<p class="pbrc-warn">' + inline(block.text) + "</p>");
      else html.push("<p>" + inline(block.text) + "</p>");
    });
    flushBullets();
    return html.join("");
  }

  function notionKind(t) {
    if (/^(steps|verify|note|result|task)\s*:/i.test(t)) return "head";
    if (/summary\s*:/i.test(t) && t.length < 180) return "head";
    if (/^(-{3,}|\*{5,}|#{3,})$/.test(t) || t === "---///") return "rule";
    if (/^[-–•]\s+/.test(t)) return "bullet";
    if (/^\d+(?:\.\d+)?[.:]\s+\S/.test(t) || /^\d+\.\s+\S/.test(t)) return "step";
    if (notionCode(t)) return "code";
    return "text";
  }

  function notionCodeFollow(t) {
    if (notionCode(t)) return true;
    if (/^[a-z]/.test(t) && t.split(/\s+/).length > 5) return false;
    return true;
  }

  function notionCode(t) {
    if (/^(~|>|#|ssh |cd |ksh |bash |nohup |ps |crontab |exec |begin\b|end;|select |update |commit;?|POST |GET |\\\\)/i.test(t)) return true;
    if (/^(ORA-|ERROR |PL\/SQL|JOB_NAME\b|BEGIN |DBMS_|[{}]|"[a-zA-Z]+":)/.test(t)) return true;
    if (/^[A-Z0-9_]+ (TRUE|FALSE)$/.test(t)) return true;
    if (/^[0-9a-f]{32,}$/i.test(t)) return true;
    if (/^(-{5,}|\s*-{5,})/.test(t)) return true;
    return false;
  }

  function inline(s) {
    return linkify(esc(s)).replace(/([A-Za-z]:\\(?:\\.|[^\s<])+)/g, "<code>$1</code>");
  }

  function linkify(s) {
    return s.replace(/https?:\/\/[^\s<]+/g, function (url) {
      var clean = url.replace(/[),.;]+$/, "");
      return '<a href="' + clean + '">' + clean + "</a>" + url.slice(clean.length);
    });
  }

  function short(title) {
    return title.length > 42 ? title.slice(0, 40) + "…" : title;
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
})();
