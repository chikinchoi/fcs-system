const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const outputRoot = "D:\\FCS\\self-scripts-output\\fcs-regression-scripts";
const environments = {
  sit: { folder: "out_sit", origin: "https://fcs-corp-sit.server.ha.org.hk:16495" },
  uat: { folder: "out_uat", origin: "https://fcs-corp-uat.server.ha.org.hk:28495" },
  fps: { folder: "out_fps", origin: "https://fcs-corp-fps.server.ha.org.hk:25495" },
  prod: { folder: "out_prod", origin: "https://fcs-corp-prd.server.ha.org.hk:34495" }
};
let chosenEnv = null;
let frontendOrigin = "";
let runDir = "";
let browserRef = null;
const reportResults = [];

function runStamp() {
  const now = new Date();
  function pad(value) { return String(value).padStart(2, "0"); }
  return now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "_" + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
}

function yesterday() {
  const day = new Date();
  day.setDate(day.getDate() - 1);
  function pad(value) { return String(value).padStart(2, "0"); }
  return day.getFullYear() + "-" + pad(day.getMonth() + 1) + "-" + pad(day.getDate());
}

function reportDay() {
  const fromArg = process.argv[3] ? String(process.argv[3]).trim() : "";
  let chosen = fromArg;
  if (!chosen) {
    const file = path.join(envFolder(), "data.json");
    if (fs.existsSync(file)) {
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      chosen = data && data.reportDate ? String(data.reportDate).trim() : "";
    }
  }
  if (!chosen) return yesterday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chosen)) {
    console.log("Report date must be YYYY-MM-DD.");
    process.exit(1);
  }
  return chosen;
}

function envFolder() {
  return path.join(__dirname, chosenEnv.name);
}

function readEnvironment() {
  const name = process.argv[2] ? String(process.argv[2]).trim().toLowerCase() : "";
  const env = environments[name];
  if (!env) {
    console.log("Pass sit, uat, fps, or prod.");
    console.log("Example: node download-reports.js sit");
    process.exit(1);
  }
  return { name: name, folder: env.folder, origin: env.origin };
}

function readLogin() {
  const file = path.join(envFolder(), "login.local.json");
  if (!fs.existsSync(file)) {
    console.log("Missing " + file);
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return {
    username: data && data.username ? String(data.username) : "",
    password: data && data.password ? String(data.password) : "",
    workstation: data && data.workstation ? String(data.workstation) : "",
    location: data && data.location ? String(data.location) : "VH1234"
  };
}

function readLoginHospital() {
  const file = path.join(envFolder(), "data.json");
  if (!fs.existsSync(file)) {
    console.log("Missing " + file);
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const group = data && data.groups && data.groups[0];
  return group && group.loginHospital ? String(group.loginHospital) : "";
}

function loginUrl(account, hosp) {
  return frontendOrigin + "/fcsys/login/opas_login.jsp?hospital_cde=" + encodeURIComponent(hosp) + "&user_id=" + encodeURIComponent(account.username) + "&workstation_id=" + encodeURIComponent(account.workstation) + "&location_id=" + encodeURIComponent(account.location);
}

function look(page) {
  if (!page) return Promise.resolve();
  return page.waitForTimeout(500).catch(function () {});
}

function noteDialogs(page) {
  page.on("dialog", async function (dialog) {
    var message = dialog.message().replace(/\s+/g, " ");
    console.log("POPUP " + message);
    console.log("STOP. A popup appeared. The script will not continue.");
    await new Promise(function (resolve) { setTimeout(resolve, 500); });
    await dialog.dismiss();
    throw new Error("STOP popup: " + message);
  });
}

async function findPage(context, selector) {
  for (const page of context.pages()) {
    if (page.isClosed()) continue;
    const count = await page.locator(selector).count().catch(function () { return 0; });
    if (count) return page;
  }
  return null;
}

async function waitForPage(context, selector, timeout) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const page = await findPage(context, selector);
    if (page) return page;
    await new Promise(function (resolve) { setTimeout(resolve, 500); });
  }
  return null;
}

function reportFileName(label, day) {
  const safe = String(label).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return (safe || "report") + "_" + day + ".pdf";
}

function addResult(name, status, detail) {
  reportResults.push({ name: name, status: status, detail: detail || "" });
}

function writeResultList() {
  if (!reportResults.length) return;
  console.log("Report results");
  const lines = [];
  for (let i = 0; i < reportResults.length; i++) {
    const row = reportResults[i];
    const line = row.name + " " + row.status + (row.detail ? " " + row.detail : "");
    console.log(line);
    lines.push(line);
  }
  const file = path.join(runDir, "result.txt");
  fs.writeFileSync(file, lines.join("\r\n") + "\r\n");
  console.log("Saved " + file);
}

async function downloadFcsReports(context) {
  const reportPage = await waitForPage(context, "form[name='fcsRptForm']", 60000);
  if (!reportPage) {
    console.log("FAIL the FCS Report page did not open");
    addResult("fcs-reports", "FAIL", "report page did not open");
    return;
  }
  const day = reportDay();
  const reportDir = path.join(runDir, "reports");
  fs.mkdirSync(reportDir, { recursive: true });
  const options = await reportPage.locator("select[name='reportId'] option").evaluateAll(function (nodes) {
    return nodes.map(function (node) { return { value: node.value, label: node.textContent || node.value }; });
  });
  console.log("Report date " + day);
  console.log("FCS reports " + options.length + " for " + day + " user ALL workstation ALL");
  for (let i = 0; i < options.length; i++) {
    const option = options[i];
    const page = await findPage(context, "form[name='fcsRptForm']");
    if (!page) {
      console.log("FAIL report form closed before " + option.label);
      addResult(option.label, "FAIL", "report form closed");
      return;
    }
    await page.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
    await page.locator("select[name='reportId']").selectOption(option.value);
    await page.locator("input[name='reportDate']").fill(day);
    await page.evaluate(function () {
      function onlyAll(tableId) {
        var boxes = document.querySelectorAll("#" + tableId + " input[type='checkbox']");
        for (var n = 0; n < boxes.length; n++) boxes[n].checked = boxes[n].value === "ALL";
      }
      onlyAll("userIdTable");
      onlyAll("workstationIdTable");
    });
    await look(page);
    console.log("Report " + option.label + " " + day);
    const popupPromise = page.waitForEvent("popup", { timeout: 60000 }).catch(function () { return null; });
    await page.evaluate(function () {
      var ok = document.querySelector("input[name='OK']");
      if (ok) ok.disabled = false;
      doOK();
    }).catch(function () {});
    const popup = await popupPromise;
    if (!popup) {
      console.log("FAIL report window did not open for " + option.label);
      addResult(option.label, "FAIL", "report window did not open");
      await waitForPage(context, "form[name='fcsRptForm']", 60000);
      continue;
    }
    await popup.waitForLoadState("domcontentloaded").catch(function () {});
    await look(popup);
    const file = path.join(reportDir, reportFileName(option.label, day));
    await popup.pdf({ path: file, format: "A4", landscape: true, printBackground: true }).catch(async function () {
      fs.writeFileSync(file.replace(/\.pdf$/, ".html"), await popup.content());
    });
    console.log("Saved " + file);
    addResult(option.label, "SAVED", day);
    await popup.close().catch(function () {});
    await waitForPage(context, "form[name='fcsRptForm']", 60000);
  }
}

async function main() {
  const env = readEnvironment();
  chosenEnv = env;
  frontendOrigin = env.origin;
  runDir = path.join(outputRoot, env.folder, runStamp());
  fs.mkdirSync(runDir, { recursive: true });
  const account = readLogin();
  const hosp = readLoginHospital();
  if (!hosp) {
    console.log("Set loginHospital in " + path.join(envFolder(), "data.json"));
    process.exit(1);
  }
  console.log("Environment " + env.name);
  console.log("Frontend " + frontendOrigin);
  console.log("Run folder " + runDir);
  const used = { loginHospital: hosp, reportDate: reportDay() };
  fs.writeFileSync(path.join(runDir, "data-used.json"), JSON.stringify(used, null, 2));
  console.log("Data that ran");
  console.log("Login hospital " + hosp);
  console.log("Report date " + used.reportDate);
  const browser = await chromium.launch({ headless: false, channel: "chrome" });
  browserRef = browser;
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1100, height: 800 } });
  context.on("page", function (page) { noteDialogs(page); });
  const opener = await context.newPage();
  const popupPromise = opener.waitForEvent("popup", { timeout: 20000 }).catch(function () { return null; });
  await opener.goto(loginUrl(account, hosp), { waitUntil: "domcontentloaded" });
  await popupPromise;
  console.log("Login URL " + frontendOrigin + " hospital_cde=" + hosp + " workstation_id=" + account.workstation);
  if (account.password) {
    const login = await waitForPage(context, "input[name='AppParamBean_userPassword']", 20000);
    if (!login) {
      console.log("FAIL login form did not open");
      await browser.close();
      process.exit(1);
    }
    await login.locator("input[name='AppParamBean_userId']").fill(account.username);
    await login.locator("input[name='AppParamBean_userPassword']").fill(account.password);
    await look(login);
    await login.locator("button[name='OK']").click();
    console.log("Logon typed for " + account.username + " " + hosp);
  } else {
    console.log("Type the password for " + account.username + " in the browser.");
  }
  const menu = await waitForPage(context, "a[onclick*='goToRptPage']", 180000);
  if (!menu) {
    console.log("FAIL the main menu did not open");
    await browser.close();
    process.exit(1);
  }
  await look(menu);
  await menu.evaluate(function () { goToRptPage("AS-FcsReport", "fcs"); });
  await downloadFcsReports(context);
  writeResultList();
  console.log("Browser stays open. Press Enter here to close it.");
  await waitForEnter();
  await browser.close();
}

function waitForEnter() {
  if (!process.stdin.isTTY) {
    console.log("Browser closed. This run was started without a terminal.");
    return Promise.resolve();
  }
  return new Promise(function (resolve) {
    process.stdin.resume();
    process.stdin.once("data", resolve);
  });
}

main().catch(async function (err) {
  var message = err && err.message ? err.message : "report download failed";
  console.error(message);
  if (message.indexOf("STOP popup:") === 0 && browserRef) {
    writeResultList();
    console.log("Browser stays open. Press Enter here to close it.");
    await waitForEnter();
    await browserRef.close();
  }
  process.exit(1);
});
