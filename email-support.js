(function () {
  var root = document.getElementById("view-email-support");
  if (!root) return;

  var seed = {
    items: [
      {
        title: "Duplicate mobile receipt",
        points: [
          "PayHa called FCS save and then retried, so two receipts were written in fcs.fc_receipts.",
          "Remove one receipt, and set the receipt amount on fc_case_services.",
          "Do this before FCS dayend. After the receipt is interfaced to NBI, other PBRC work is involved."
        ],
        sqlNote: "Paste this into SQL Developer on the FCS production database. Run the two selects first, then the delete and the update.",
        sql: "select * from fcs.fc_receipts where  hospital_cde ='QMH' and receipt_no ='DRQ3877580'\nselect * from fcs.fc_receipts where  hospital_cde ='QMH' and receipt_no ='DRQ387759Y'\n\ndelete from fcs.fc_receipts where  hospital_cde ='QMH' and receipt_no ='DRQ3877580'\nupdate fcs.fc_case_services set receipt_amt =60 ,  upd_dtm = systimestamp   where hospital_cde ='QMH' and case_no ='MECW26102664' and trunc(service_dtm )>=  TO_DATE('20261214' , 'YYYYMMDD')\n"
      }
    ]
  };

  var timer = null;
  var ready = false;

  root.innerHTML =
    '<div class="health-page">' +
    '<div class="dash-top"><h1>FCS email support</h1>' +
    '<p class="src">Click the text to edit. A saved change is written to <span class="mono">notes/email-support.json</span>, so restarting this page server keeps it. <span id="email-support-status"></span></p></div>' +
    '<ol class="mail-list" id="email-support-list"></ol>' +
    '<button type="button" id="email-support-add">Add mail</button>' +
    "</div>";

  var list = document.getElementById("email-support-list");
  var status = document.getElementById("email-support-status");
  paint(seed.items);
  ready = true;

  list.addEventListener("input", queue);
  document.getElementById("email-support-add").addEventListener("click", function () {
    var data = collect();
    data.push({ title: "New mail", points: [""], sqlNote: "", sql: "" });
    paint(data);
    var titles = list.querySelectorAll(":scope > li > h2");
    var last = titles[titles.length - 1];
    if (last) last.focus();
    save();
  });

  fetch("/notes/email-support").then(function (res) { return res.json(); }).then(function (data) {
    if (!data || !data.saved || !Array.isArray(data.items)) return;
    ready = false;
    paint(data.items);
    ready = true;
    setStatus("Loaded the saved page.");
  }).catch(function () {
    setStatus("Showing the page in the script. The page server needs a restart before an edit can be kept.");
  });

  function paint(items) {
    list.innerHTML = "";
    items.forEach(function (item) {
      var li = document.createElement("li");
      var title = editable("h2", item.title || "");
      li.appendChild(title);

      var card = document.createElement("article");
      card.className = "self-card";
      var head = document.createElement("h2");
      head.textContent = "Email triggered by";
      card.appendChild(head);
      var points = document.createElement("ul");
      points.className = "story";
      (item.points || [""]).forEach(function (point) {
        points.appendChild(pointItem(point));
      });
      card.appendChild(points);
      var addPoint = document.createElement("button");
      addPoint.type = "button";
      addPoint.className = "mail-add";
      addPoint.textContent = "Add point";
      addPoint.addEventListener("click", function () {
        var row = pointItem("");
        points.appendChild(row);
        row.focus();
        save();
      });
      card.appendChild(addPoint);
      li.appendChild(card);

      var section = document.createElement("section");
      section.className = "sql-block";
      var bar = document.createElement("div");
      bar.className = "sql-head";
      var sqlHead = document.createElement("h3");
      sqlHead.textContent = "SQL to run";
      var copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = "Copy";
      bar.appendChild(sqlHead);
      bar.appendChild(copy);
      var note = editable("p", item.sqlNote || "");
      note.className = "src";
      var pre = editable("pre", item.sql || "");
      pre.className = "sql";
      copy.addEventListener("click", function () {
        var text = pre.textContent;
        var done = function () {
          copy.textContent = "Copied";
          setTimeout(function () { copy.textContent = "Copy"; }, 1200);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(function () { fallback(text, done); });
        } else {
          fallback(text, done);
        }
      });
      section.appendChild(bar);
      section.appendChild(note);
      section.appendChild(pre);
      li.appendChild(section);
      list.appendChild(li);
    });
  }

  function pointItem(text) {
    return editable("li", text);
  }

  function editable(tag, text) {
    var el = document.createElement(tag);
    el.contentEditable = "plaintext-only";
    el.spellcheck = false;
    el.textContent = text;
    return el;
  }

  function collect() {
    return Array.prototype.map.call(list.children, function (li) {
      var title = li.querySelector(":scope > h2");
      var points = li.querySelectorAll("ul.story > li");
      var note = li.querySelector("p.src");
      var pre = li.querySelector("pre.sql");
      return {
        title: title ? title.textContent : "",
        points: Array.prototype.map.call(points, function (point) { return point.textContent.replace(/\n/g, " "); }),
        sqlNote: note ? note.textContent : "",
        sql: pre ? pre.textContent : ""
      };
    });
  }

  function queue() {
    if (!ready) return;
    clearTimeout(timer);
    timer = setTimeout(save, 400);
  }

  function save() {
    if (!ready) return;
    setStatus("Saving.");
    fetch("/notes/email-support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: collect() })
    }).then(function (res) {
      setStatus(res.ok ? "Saved. Restarting this page server keeps the page." : "Not saved.");
    }).catch(function () {
      setStatus("Not saved. The page server needs a restart before an edit can be kept.");
    });
  }

  function setStatus(text) {
    status.textContent = text;
  }

  function fallback(text, done) {
    var area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } catch (e) { /* the script stays on the page */ }
    area.remove();
    done();
  }
})();
