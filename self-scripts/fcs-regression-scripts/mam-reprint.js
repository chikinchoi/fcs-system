const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const mamForm = "form[name='mamSearchForm']";
const outputRoot = "D:\\FCS\\self-scripts-output\\fcs-regression-scripts";
const environments = {
  sit: { folder: "out_sit", origin: "https://fcs-corp-sit.server.ha.org.hk:16495" },
  uat: { folder: "out_uat", origin: "https://fcs-corp-uat.server.ha.org.hk:28495" },
  fps: { folder: "out_fps", origin: "https://fcs-corp-fps.server.ha.org.hk:25495" },
  prod: { folder: "out_prod", origin: "https://fcs-corp-prd.server.ha.org.hk:34495" }
};
const reprintOk = {
  "Reprint Medication Amendment Notice successfully": 1,
  "Reprint Medication Amendment Notice successful.": 1
};
let chosenEnv = null;
let frontendOrigin = "";
let healthyEnvDir = "";
let runDir = "";
let browserRef = null;
let expectedDialog = "";
let seenExpectedDialog = "";
const screenResults = [];

function runStamp() {
  const now = new Date();
  function pad(value) { return String(value).padStart(2, "0"); }
  return now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "_" + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
}

function envFolder() {
  return path.join(__dirname, chosenEnv.name);
}

function readEnvironment() {
  const name = process.argv[2] ? String(process.argv[2]).trim().toLowerCase() : "";
  const env = environments[name];
  if (!env) {
    console.log("Pass sit, uat, fps, or prod.");
    console.log("Example: node mam-reprint.js prod");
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
    password: data && data.password ? String(data.password) : ""
  };
}

function readMam() {
  const file = path.join(envFolder(), "mam.json");
  if (!fs.existsSync(file)) {
    console.log("Missing " + file);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(file, "utf8")) || {};
}

function loginUrl(account, mam) {
  const page = mam.loginPage ? String(mam.loginPage) : "mlogin.jsp";
  const hospital = mam.hospital ? String(mam.hospital) : "";
  const workstation = mam.workstation ? String(mam.workstation) : "";
  const location = mam.location ? String(mam.location) : "";
  return frontendOrigin + "/fcsys/login/" + page
    + "?hospital_cde=" + encodeURIComponent(hospital)
    + "&user_id=" + encodeURIComponent(account.username)
    + "&workstation_id=" + encodeURIComponent(workstation)
    + "&location_id=" + encodeURIComponent(location);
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

function look(page) {
  if (!page) return Promise.resolve();
  return page.waitForTimeout(500).catch(function () {});
}

function noteDialogs(page) {
  page.on("dialog", async function (dialog) {
    var message = dialog.message().replace(/\s+/g, " ");
    console.log("POPUP " + message);
    await new Promise(function (resolve) { setTimeout(resolve, 500); });
    if (expectedDialog && reprintOk[message]) {
      seenExpectedDialog = message;
      await dialog.dismiss();
      console.log("PASS expected popup " + message);
      return;
    }
    console.log("STOP. A popup appeared. The script will not continue.");
    await dialog.dismiss();
    throw new Error("STOP popup: " + message);
  });
}

function addResult(name, status, detail) {
  screenResults.push({ name: name, status: status, detail: detail || "" });
}

function writeResultList() {
  if (!screenResults.length) return;
  console.log("Screen results");
  const lines = [];
  for (let i = 0; i < screenResults.length; i++) {
    const row = screenResults[i];
    const line = row.name + " " + row.status + (row.detail ? " " + row.detail : "");
    console.log(line);
    lines.push(line);
  }
  const file = path.join(runDir, "result.txt");
  fs.writeFileSync(file, lines.join("\r\n") + "\r\n");
  console.log("Saved " + file);
}

function healthyFileFor(runName) {
  const named = path.join(healthyEnvDir, runName);
  if (fs.existsSync(named)) return named;
  return "";
}

function comparePng(healthyFile, runFile) {
  const { PNG } = require("pngjs");
  const pixelmatch = require("pixelmatch");
  const healthy = PNG.sync.read(fs.readFileSync(healthyFile));
  const run = PNG.sync.read(fs.readFileSync(runFile));
  if (healthy.width !== run.width || healthy.height !== run.height) {
    return { match: false, detail: "size " + healthy.width + "x" + healthy.height + " vs " + run.width + "x" + run.height };
  }
  const diff = new PNG({ width: healthy.width, height: healthy.height });
  const count = pixelmatch(healthy.data, run.data, diff.data, healthy.width, healthy.height, { threshold: 0.1 });
  if (count === 0) return { match: true, detail: "" };
  fs.writeFileSync(runFile.replace(/\.png$/, "-diff.png"), PNG.sync.write(diff));
  return { match: false, detail: count + " pixels" };
}

async function saveAndCompare(app, runName) {
  if (!runName) return;
  fs.mkdirSync(healthyEnvDir, { recursive: true });
  fs.mkdirSync(runDir, { recursive: true });
  const runFile = path.join(runDir, runName);
  const healthyFile = healthyFileFor(runName);
  await app.screenshot({
    path: runFile,
    mask: [app.locator("input[name='datetime']")],
    animations: "disabled"
  });
  console.log("Saved " + runFile);
  if (!healthyFile) {
    console.log("No healthy screen for " + runName);
    addResult(runName, "NO HEALTHY", "");
    return;
  }
  try {
    const diff = comparePng(healthyFile, runFile);
    if (diff.match) {
      console.log("SCREEN MATCH " + runName);
      addResult(runName, "MATCH", "");
    } else {
      console.log("SCREEN DIFFERS " + runName + " " + diff.detail);
      addResult(runName, "DIFFERS", diff.detail);
    }
  } catch (err) {
    console.log("SCREEN DIFFERS " + runName + " compare failed");
    addResult(runName, "DIFFERS", "compare failed");
  }
}

async function waitForMam(context) {
  const started = Date.now();
  while (Date.now() - started < 60000) {
    const page = await findPage(context, mamForm + " select[name='hospitalList'] option");
    if (page) {
      await page.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
      const count = await page.locator(mamForm + " select[name='hospitalList'] option").count().catch(function () { return 0; });
      if (count > 0) return page;
    }
    await new Promise(function (resolve) { setTimeout(resolve, 500); });
  }
  return null;
}

async function clearMam(context) {
  const page = await waitForMam(context);
  if (!page) return null;
  await look(page);
  await page.locator("button[name='Clear']").click();
  return waitForMam(context);
}

async function selectHospital(page, hosp) {
  const picked = await page.evaluate(function (code) {
    var sel = document.querySelector("select[name='hospitalList']");
    if (!sel) return false;
    for (var i = 0; i < sel.options.length; i++) {
      if (String(sel.options[i].value).indexOf(code + "::") === 0) {
        sel.selectedIndex = i;
        return true;
      }
    }
    return false;
  }, hosp);
  if (!picked) {
    console.log("FAIL hospital " + hosp + " is not in the MAM hospital list");
    addResult(hosp, "FAIL", "hospital not in list");
  }
  return picked;
}

async function searchDone(page) {
  await page.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  const started = Date.now();
  while (Date.now() - started < 60000) {
    const ready = await findPage(page.context(), mamForm + " input[name='searchComplete']");
    if (ready) {
      const value = await ready.locator(mamForm + " input[name='searchComplete']").inputValue().catch(function () { return ""; });
      if (value === "y") return ready;
    }
    await new Promise(function (resolve) { setTimeout(resolve, 500); });
  }
  return null;
}

async function loginMam(context, account, mam) {
  const opener = await context.newPage();
  const popupPromise = opener.waitForEvent("popup", { timeout: 20000 }).catch(function () { return null; });
  await opener.goto(loginUrl(account, mam), { waitUntil: "domcontentloaded" });
  if (String(mam.loginPage || "") === "mlogin_opener.jsp") await popupPromise;
  console.log("Login URL " + frontendOrigin + " workstation_id=" + (mam.workstation || ""));
  if (account.password) {
    const login = await waitForPage(context, "input[name='AppParamBean_userPassword']", 20000);
    if (!login) {
      console.log("FAIL MAM login form did not open");
      return false;
    }
    await login.locator("input[name='AppParamBean_userId']").fill(account.username);
    await login.locator("input[name='AppParamBean_userPassword']").fill(account.password);
    await look(login);
    await login.locator("button[name='OK']").click();
    console.log("Logon typed for " + account.username);
  } else {
    console.log("Type the password for " + account.username + " in the browser.");
  }
  console.log("Waiting for Amend Chargeable Unit.");
  const page = await waitForMam(context);
  if (!page) {
    console.log("FAIL Amend Chargeable Unit did not open");
    return false;
  }
  console.log("Amend Chargeable Unit is open");
  await look(page);
  return true;
}

async function searchCaseReceipt(context, step) {
  const page = await clearMam(context);
  if (!page) {
    console.log("FAIL MAM form did not open for case " + step.caseNo);
    addResult(step.file || step.caseNo, "FAIL", "form did not open");
    return false;
  }
  if (!(await selectHospital(page, step.hospital))) return false;
  await page.locator("input[name='caseNoInput']").fill(step.caseNo);
  await page.locator("input[name='drugReceiptNoInput']").fill(step.receiptNo);
  await look(page);
  await page.evaluate(function () { doSearchByReceiptNo(0); }).catch(function () {});
  console.log("Searching " + step.hospital + " case " + step.caseNo + " receipt " + step.receiptNo);
  const result = await searchDone(page);
  if (!result) {
    console.log("FAIL case and receipt search did not finish");
    addResult(step.file || step.caseNo, "FAIL", "search did not finish");
    return false;
  }
  await look(result);
  await saveAndCompare(result, step.file);
  console.log("PASS case and receipt search");
  return true;
}

async function searchMoe(context, step) {
  const page = await clearMam(context);
  if (!page) {
    console.log("FAIL MAM form did not open for MOE " + step.moeOrderNo);
    addResult(step.file || step.moeOrderNo, "FAIL", "form did not open");
    return false;
  }
  if (!(await selectHospital(page, step.hospital))) return false;
  await page.locator("input[name='moeOrderNoInput']").fill(step.moeOrderNo);
  await look(page);
  await page.evaluate(function () { doSearchByMOE(0); }).catch(function () {});
  console.log("Searching " + step.hospital + " MOE " + step.moeOrderNo);
  const result = await searchDone(page);
  if (!result) {
    console.log("FAIL MOE search did not finish");
    addResult(step.file || step.moeOrderNo, "FAIL", "search did not finish");
    return false;
  }
  await look(result);
  await saveAndCompare(result, step.file);
  console.log("PASS MOE search");
  return true;
}

async function reprintSerial(context, serial, fileName) {
  const page = await waitForMam(context);
  if (!page) {
    console.log("FAIL MAM form did not open for reprint " + serial);
    addResult(serial, "FAIL", "form did not open");
    return;
  }
  await look(page);
  await page.locator("button[name='Reprint']").click();
  const box = page.locator("input[name='reprintSerialNoInput']");
  await box.waitFor({ state: "visible", timeout: 15000 });
  await box.fill(serial);
  await look(page);
  await saveAndCompare(page, fileName);
  expectedDialog = "reprint";
  seenExpectedDialog = "";
  await page.locator("#reprintDivLayer input[type='button'][value*='OK']").click();
  console.log("Reprint OK clicked for " + serial);
  const deadline = Date.now() + 60000;
  while (!seenExpectedDialog && Date.now() < deadline) {
    await page.waitForTimeout(200).catch(function () {});
  }
  expectedDialog = "";
  if (seenExpectedDialog && reprintOk[seenExpectedDialog]) {
    console.log("PASS reprint " + serial + " " + seenExpectedDialog);
    addResult(serial, "PASS", seenExpectedDialog);
    return;
  }
  console.log("FAIL reprint success popup did not appear for " + serial);
  addResult(serial, "FAIL", "reprint success popup did not appear");
}

async function main() {
  const env = readEnvironment();
  chosenEnv = env;
  frontendOrigin = env.origin;
  healthyEnvDir = path.join(envFolder(), "healthy-screens");
  runDir = path.join(outputRoot, env.folder, "mam", runStamp());
  fs.mkdirSync(runDir, { recursive: true });
  const account = readLogin();
  const mam = readMam();
  const searches = mam.searches || [];
  const serial = mam.reprintSerial ? String(mam.reprintSerial) : "";
  if (!searches.length && !serial) {
    console.log("No MAM searches in " + path.join(envFolder(), "mam.json"));
    return;
  }
  console.log("Environment " + env.name);
  console.log("Frontend " + frontendOrigin);
  console.log("Run folder " + runDir);
  console.log("Save stays disabled. This run does not click it.");
  fs.writeFileSync(path.join(runDir, "data-used.json"), JSON.stringify({
    loginPage: mam.loginPage || "",
    hospital: mam.hospital || "",
    workstation: mam.workstation || "",
    searches: mam.searches || [],
    reprintSerial: serial
  }, null, 2));
  console.log("Data that ran");
  searches.forEach(function (step) {
    if (step.caseNo) console.log((step.hospital || "") + " case " + step.caseNo + " receipt " + (step.receiptNo || ""));
    else if (step.moeOrderNo) console.log((step.hospital || "") + " MOE " + step.moeOrderNo);
  });
  if (serial) console.log("Reprint serial " + serial);
  const browser = await chromium.launch({ headless: false, channel: "chrome" });
  browserRef = browser;
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1100, height: 800 } });
  await context.addInitScript(function () {
    var saveCmds = { s: 1, ms: 1, rs: 1 };
    var origSubmit = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () {
      var cmd = this.cmd && this.cmd.value ? String(this.cmd.value).toLowerCase() : "";
      if (this.name === "mamSearchForm" && saveCmds[cmd]) {
        console.log("BLOCKED save cmd " + cmd);
        return;
      }
      return origSubmit.call(this);
    };
    function lockSave() {
      var buttons = document.querySelectorAll("button[name='Save']");
      for (var i = 0; i < buttons.length; i++) buttons[i].disabled = true;
      if (typeof window.doSave === "function") {
        window.doSave = function () {
          console.log("BLOCKED save doSave");
          return false;
        };
      }
    }
    document.addEventListener("DOMContentLoaded", lockSave);
    setInterval(lockSave, 1000);
  });
  context.on("page", function (page) {
    noteDialogs(page);
    page.on("console", function (msg) {
      var text = msg.text();
      if (text.indexOf("BLOCKED save") === 0) console.log(text);
    });
  });
  const opened = await loginMam(context, account, mam);
  if (!opened) {
    writeResultList();
    console.log("Browser stays open. Press Enter here to close it.");
    await waitForEnter();
    await browser.close();
    process.exit(1);
  }
  for (let i = 0; i < searches.length; i++) {
    const step = searches[i];
    if (step.caseNo && step.receiptNo) {
      const ok = await searchCaseReceipt(context, step);
      if (!ok) break;
    } else if (step.moeOrderNo) {
      const ok = await searchMoe(context, step);
      if (!ok) break;
    }
  }
  if (serial) await reprintSerial(context, serial, mam.reprintFile || "");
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
  var message = err && err.message ? err.message : "mam reprint failed";
  console.error(message);
  if (message.indexOf("STOP popup:") === 0 && browserRef) {
    writeResultList();
    console.log("Browser stays open. Press Enter here to close it.");
    await waitForEnter();
    await browserRef.close();
  }
  process.exit(1);
});
