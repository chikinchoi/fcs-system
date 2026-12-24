(function () {
  var root = document.getElementById("view-incident");
  if (!root) return;

  var apps = ["Frontend", "API", "Kiosk", "PayHA"];
  var servers = ["76a", "76b", "78a", "78b"];
  var started = false;
  var scanToken = 0;

  root.innerHTML =
    '<div class="health-page incident-page">' +
    '<div class="dash-top"><h1>Production incident</h1></div>' +
    '<p class="incident-note">One check for every application module on 76a, 76b, 78a, and 78b. Latest copy reads the end of the current log. A log day reads that whole copied file. The list above the grid is the red set. A day with no incident has no red message. Yellow is on the Noise list, including the ordinary errors that also show up on 4 Dec.</p>' +
    '<p class="incident-note">A charge that the database exits on purpose, and a parameter an application has not reloaded, do not appear in these logs.</p>' +
    '<p id="incident-pulled" class="incident-note"></p>' +
    '<div class="picks"><label class="dayend-pick">Log day <select id="incident-day"><option value="">Latest copy</option></select></label>' +
    '<button type="button" class="primary" id="incident-again">Check again</button></div>' +
    '<div id="incident-result">Open this page to run the check.</div></div>';

  var dayBox = document.getElementById("incident-day");
  document.getElementById("incident-again").addEventListener("click", function () { scan(); });
  dayBox.addEventListener("change", function () { if (started) scan(); });
  document.querySelector(".side").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-module='incident']");
    if (!btn) return;
    if (!started) {
      loadDays();
      scan();
    }
  });

  function loadDays() {
    fetch("/incident-days").then(function (res) { return res.json(); }).then(function (body) {
      var current = dayBox.value;
      var options = '<option value="">Latest copy</option>' + (body.days || []).map(function (day) {
        return '<option value="' + esc(day) + '">' + esc(day) + "</option>";
      }).join("");
      dayBox.innerHTML = options;
      dayBox.value = current;
      if (dayBox.value !== current) dayBox.value = "";
    }).catch(function () {});
  }

  function scan() {
    var token = ++scanToken;
    started = true;
    var result = document.getElementById("incident-result");
    var again = document.getElementById("incident-again");
    var day = dayBox.value;
    again.disabled = true;
    dayBox.disabled = true;
    result.textContent = day
      ? "Reading the " + day + " copies. A large file can take a minute."
      : "Checking frontend, API, kiosk, and PayHA.";
    var query = "/incident-scan?pair=all" + (day ? "&day=" + encodeURIComponent(day) : "");
    fetch(query).then(function (res) { return res.json(); }).then(function (body) {
      if (token !== scanToken) return;
      var pulled = document.getElementById("incident-pulled");
      var when = body && body.pulledAt ? "Local production copy was written at " + body.pulledAt + "." : "No production pull manifest was found.";
      pulled.textContent = body && body.day
        ? when + " This grid is the whole " + body.day + " file for each module."
        : when + " This grid is the end of the current log.";
      result.innerHTML = render(body && body.files || [], body && body.day);
    }).catch(function () {
      if (token !== scanToken) return;
      result.textContent = "The check could not be read.";
    }).then(function () {
      if (token !== scanToken) return;
      again.disabled = false;
      dayBox.disabled = false;
    });
  }

  function render(files, day) {
    var byKey = {};
    files.forEach(function (file) { byKey[file.app + "|" + file.server] = file; });
    var head = "<tr><th>Module</th>" + servers.map(function (id) {
      return "<th>" + esc(id) + "</th>";
    }).join("") + "</tr>";
    var body = apps.map(function (app) {
      return "<tr><td>" + esc(app) + "</td>" + servers.map(function (id) {
        return "<td class=\"" + cellClass(byKey[app + "|" + id]) + "\">" + cellText(byKey[app + "|" + id]) + "</td>";
      }).join("") + "</tr>";
    }).join("");
    var detail = files.filter(function (file) {
      return !file.missing && (file.matches || 0) > 0;
    }).map(detailBlock).join("");
    var missing = files.filter(function (file) { return file.missing; }).map(function (file) {
      return esc(file.server + " " + file.app);
    });
    return standout(files) +
      '<div class="dash-table-wrap"><table class="dash-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>" +
      (missing.length ? "<p class=\"incident-note\">Not in the local copy: " + missing.join(", ") + ".</p>" : "") +
      (detail || "<p>" + (day ? "No red lines in the copied files for that day." : "Every copied log is clear at the end.") + "</p>");
  }

  function standout(files) {
    var map = {};
    files.forEach(function (file) {
      if (!file || file.missing) return;
      (file.messages || []).forEach(function (item) {
        var row = map[item.name] || { name: item.name, count: 0, where: {} };
        var place = file.server + " " + file.app;
        row.count += item.count;
        row.where[place] = (row.where[place] || 0) + item.count;
        map[item.name] = row;
      });
    });
    var rows = Object.keys(map).map(function (name) { return map[name]; })
      .sort(function (a, b) { return b.count - a.count; });
    if (!rows.length) return '<p class="incident-clear">No red message.</p>';
    var body = rows.map(function (row) {
      var where = Object.keys(row.where).map(function (place) {
        return place + " " + row.where[place];
      }).join(", ");
      return "<tr><td class=\"incident-line mark-diff\">" + esc(row.name) + "</td><td class=\"mark-diff\">" +
        row.count + "</td><td>" + esc(where) + "</td></tr>";
    }).join("");
    return '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Red message</th><th>Count</th><th>Where</th></tr></thead><tbody>' +
      body + "</tbody></table></div>";
  }

  function cellClass(file) {
    if (!file || file.missing) return "mark-stop";
    if ((file.messages || []).length || (file.matches || 0) > 0) return "mark-diff";
    if ((file.noise || 0) > 0) return "mark-review";
    return "mark-go";
  }

  function cellText(file) {
    if (!file || file.missing) return "No copy";
    var when = file.lastAt ? file.lastAt.slice(5, 16) : "";
    var n = (file.messages || []).length;
    var state = "OK";
    if (n > 0) state = n === 1 ? "1 message" : n + " messages";
    else if ((file.matches || 0) > 0) state = file.matches + " lines";
    else if ((file.noise || 0) > 0) state = "noise";
    return esc(state) + (when ? "<br>" + esc(when) : "");
  }

  function detailBlock(file) {
    var messages = (file.messages || []).map(function (item) {
      return "<tr><td class=\"incident-line mark-diff\">" + esc(item.name) + "</td><td class=\"mark-diff\">" + item.count + "</td></tr>";
    }).join("");
    var realRows = messages || sampleRows(file.samples, "mark-diff");
    return "<h3>" + esc(file.server + " " + file.app) + (file.copy ? " " + esc(file.copy) : "") + "</h3>" +
      "<p class=\"incident-note\">Last log line " + esc(file.lastAt || "unknown") +
      ". Red lines: " + (file.matches || 0) + ". Yellow noise: " + (file.noise || 0) + ".</p>" +
      table(realRows);
  }

  function nameList(items) {
    return (items || []).map(function (item) {
      return esc(item.name) + " " + item.count;
    }).join(", ");
  }

  function sampleRows(lines, mark) {
    return (lines || []).map(function (line) {
      return "<tr><td class=\"incident-line " + mark + "\">" + esc(line) + "</td></tr>";
    }).join("");
  }

  function table(rows) {
    return rows ? '<div class="dash-table-wrap"><table class="dash-table"><tbody>' + rows + "</tbody></table></div>" : "";
  }

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
})();

(function () {
  var root = document.getElementById("view-incident-noise");
  if (!root) return;
  var started = false;
  root.innerHTML =
    '<div class="health-page incident-page">' +
    '<div class="dash-top"><h1>Noise list</h1></div>' +
    '<p class="incident-note">These lines stay yellow on Production incident. They repeated on ordinary days from 12 Nov through 9 Dec. A line that is not here stays red. A stack line that follows a yellow line is yellow too.</p>' +
    '<div id="incident-noise-list">Open this page to load the list.</div></div>';

  document.querySelector(".side").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-module='incident-noise']");
    if (!btn || started) return;
    started = true;
    var list = document.getElementById("incident-noise-list");
    fetch("/incident-noise").then(function (res) { return res.json(); }).then(function (body) {
      var rows = (body.rows || []).map(function (row) {
        return "<tr><td>" + esc(row.text) + "</td><td>" + esc(row.where) + "</td><td>" + esc(row.why) + "</td></tr>";
      }).join("");
      list.innerHTML = '<div class="dash-table-wrap"><table class="dash-table"><thead><tr><th>Log text</th><th>Module</th><th>Why it is yellow</th></tr></thead><tbody>' +
        rows + "</tbody></table></div>";
    }).catch(function () {
      started = false;
      list.textContent = "The list could not be read.";
    });
  });

  function esc(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
})();
