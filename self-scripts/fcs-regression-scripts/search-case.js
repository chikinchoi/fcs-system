const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const searchForm = "form[name='drugPaySearchForm']";
const outputRoot = "D:\\FCS\\self-scripts-output\\fcs-regression-scripts";
const environments = {
  sit: { folder: "out_sit", origin: "https://fcs-corp-sit.server.ha.org.hk:16495" },
  uat: { folder: "out_uat", origin: "https://fcs-corp-uat.server.ha.org.hk:28495" },
  fps: { folder: "out_fps", origin: "https://fcs-corp-fps.server.ha.org.hk:25495" },
  prod: { folder: "out_prod", origin: "https://fcs-corp-prd.server.ha.org.hk:34495" }
};
let runsDir = outputRoot;
let frontendOrigin = "";
let chosenEnv = null;
let healthyEnvDir = "";
let runDir = runsDir;
let browserRef = null;
let expectedDialog = "";
let seenExpectedDialog = "";
const screenResults = [];
const previousHealthy = {
  "QEH-search-by-case-no.png": "search-by-case-no.png",
  "QEH-search-by-case-no-unsettle.png": "search-by-case-no-unsettle.png",
  "QEH-search-by-case-no-settle.png": "search-by-case-no-settle.png",
  "QEH-search-by-moe-order-no.png": "search-by-moe-order-no.png",
  "QEH-search-by-receipt-no.png": "search-by-receipt-no.png",
  "QEH-search-by-sfi-no.png": "search-by-sfi-no.png"
};

function runStamp() {
  const now = new Date();
  function pad(value) { return String(value).padStart(2, "0"); }
  return now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "_" + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
}

function envFolder() {
  return path.join(__dirname, chosenEnv.name);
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

function readSearches() {
  const file = path.join(envFolder(), "data.json");
  if (!fs.existsSync(file)) {
    console.log("Missing " + file);
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return data || {};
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

function readEnvironment() {
  const name = process.argv[2] ? String(process.argv[2]).trim().toLowerCase() : "";
  const env = environments[name];
  if (!env) {
    console.log("Pass sit, uat, fps, or prod.");
    console.log("Example: node search-case.js prod");
    process.exit(1);
  }
  return { name: name, folder: env.folder, origin: env.origin };
}

async function main() {
  const env = readEnvironment();
  chosenEnv = env;
  runsDir = path.join(outputRoot, env.folder);
  frontendOrigin = env.origin;
  healthyEnvDir = path.join(envFolder(), "healthy-screens");
  fs.mkdirSync(healthyEnvDir, { recursive: true });
  runDir = path.join(runsDir, runStamp());
  fs.mkdirSync(runDir, { recursive: true });
  console.log("Environment " + env.name);
  console.log("Frontend " + frontendOrigin);
  console.log("Healthy screens " + healthyEnvDir);
  console.log("Run folder " + runDir);
  const spec = readSearches();
  writeRunData(spec);
  printSearchData(spec);
  const account = readLogin();
  const browser = await chromium.launch({ headless: false, channel: "chrome" });
  browserRef = browser;
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1100, height: 800 } });
  await context.addInitScript(function () {
    var saveCmds = { sp: 1, sop: 1, sopb: 1, sccpb: 1, sccp: 1, sahpb: 1, sahp: 1, swcppb: 1, swcpp: 1 };
    var origSubmit = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () {
      var cmd = this.cmd && this.cmd.value ? String(this.cmd.value).toLowerCase() : "";
      if (saveCmds[cmd]) {
        console.log("BLOCKED save cmd " + cmd);
        return;
      }
      return origSubmit.call(this);
    };
    function lockSave() {
      var buttons = document.querySelectorAll("button[name='saveButton'], input[name='saveButton']");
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
  console.log("Save stays disabled. This run does not click it.");
  console.log("Login file " + path.join(envFolder(), "login.local.json"));
  console.log("Searches " + path.join(envFolder(), "data.json"));
  const groups = spec.groups || [];
  const runnable = groups.filter(function (group) { return group && group.searches && group.searches.length; });
  if (!runnable.length) {
    console.log("No searches in " + path.join(envFolder(), "data.json"));
    await browser.close();
    return;
  }
  for (let g = 0; g < runnable.length; g++) {
    if (g > 0) await closePages(context);
    const group = runnable[g];
    const app = await loginAndOpenDrugPayment(context, account, group.loginHospital || "");
    if (!app) {
      writeResultList();
      console.log("Browser stays open. Press Enter here to close it.");
      await waitForEnter();
      await browser.close();
      process.exit(1);
    }
    const searches = group.searches;
    for (let i = 0; i < searches.length; i++) {
      const step = searches[i];
      if (step.orderList) {
        const opened = await captureCaseOrderList(context, browser, step);
        if (!opened) return;
      } else {
        await captureDrugPage(context, step.hospital, step.key, step.file);
      }
    }
    for (let i = 0; i < searches.length; i++) {
      if (searches[i].reprint) await reprintReceipt(context, searches[i]);
    }
  }
  writeResultList();
  console.log("Browser stays open. Press Enter here to close it.");
  await waitForEnter();
  await browser.close();
}

async function stopRun(browser, message) {
  console.log(message);
  console.log("Browser stays open. Press Enter here to close it.");
  await waitForEnter();
  await browser.close();
  process.exit(1);
}

async function captureCaseOrderList(context, browser, step) {
  const hosp = step.hospital;
  const caseNo = step.key;
  const file = step.file;
  const search = await backToSearch(context);
  if (!search) {
    await stopRun(browser, "FAIL search form did not open for " + hosp + " " + caseNo);
    return false;
  }
  await search.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  const form = search.locator(searchForm);
  const hospitalList = form.locator("select[name='hospitalCodeSelection']");
  const hasHospital = await hospitalList.locator("option[value='" + hosp + "']").count();
  if (!hasHospital) {
    await stopRun(browser, "FAIL " + hosp + " is not in the hospital list");
    return false;
  }
  await hospitalList.selectOption(hosp);
  await form.locator("input[name='genericNo']").fill(caseNo);
  console.log("Searching " + hosp + " case " + caseNo);
  await look(search);
  await search.locator("button[name='Search']").click();

  let landed = await waitForPage(context, "form[name='opasSpecUnitForm'], form[name='drugPayForm'], form[name='sfiPayForm'], form[name='sopdAttendForm']", 60000);
  if (landed && await landed.locator("form[name='opasSpecUnitForm']").count()) {
    console.log("OPAS specialty page is open. Waiting until the list has loaded.");
    await look(landed);
    const cancelled = await cancelOpas(landed);
    if (!cancelled) {
      await stopRun(browser, "FAIL Cancel did not run. The specialty form was not ready.");
      return false;
    }
    landed = await waitForPage(context, "button[name='orderListButton']", 60000);
  }
  const pay = landed && await landed.locator("button[name='orderListButton']").count() ? landed : await waitForPage(context, "button[name='orderListButton']", 60000);
  if (!pay) {
    await stopRun(browser, "FAIL the Drug Payment page did not open");
    return false;
  }
  const caseValue = await pay.locator("form[name='drugPayForm'] input[name='caseNo']").inputValue();
  if (caseValue.trim().toUpperCase() !== String(caseNo).toUpperCase()) {
    await stopRun(browser, "FAIL Drug Payment case field is not " + caseNo);
    return false;
  }
  console.log("PASS Drug Payment shows case " + caseNo);
  await look(pay);
  await saveAndCompare(pay, file);
  await pay.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  const orderCase = await pay.locator("form[name='drugPayForm'] input[name='in_case_no']").inputValue();
  console.log("Opening Order List for case " + orderCase.trim());
  const orderResult = await pay.evaluate(function () {
    if (typeof formObj === "undefined" || !formObj || !formObj.caseNo) return "form-not-ready";
    doOrderList();
    return "submitted";
  }).catch(function () { return "gone"; });
  console.log("Order List " + orderResult);

  const orders = await waitForPage(context, "#tabUnsettleList", 60000);
  if (!orders) {
    await stopRun(browser, "FAIL the order list did not open");
    return false;
  }
  const unsettleList = orders.frameLocator("#listDisplay").locator("#unsettleList");
  const unsettleCase = unsettleList.getByText(caseNo, { exact: true });
  const unsettleEmpty = unsettleList.getByText("No record found!");
  await Promise.race([
    unsettleCase.first().waitFor({ timeout: 60000 }),
    unsettleEmpty.waitFor({ timeout: 60000 })
  ]).catch(function () {});
  await saveAndCompare(orders, file.replace(/\.png$/, "-unsettle.png"));
  const unsettleRows = await unsettleCase.count();
  if (unsettleRows > 0) console.log("PASS Unsettle rows for " + caseNo + " " + unsettleRows);
  else console.log("PASS Unsettle has no record for " + caseNo);
  await look(orders);
  await orders.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  let settleResult = "form-not-ready";
  for (let attempt = 1; attempt <= 2; attempt++) {
    settleResult = await orders.evaluate(function () {
      if (typeof formObj === "undefined" || !formObj || !formObj.loadedSettle) return "form-not-ready";
      showSettleList();
      return "submitted";
    }).catch(function () { return "gone"; });
    console.log("Settle attempt " + attempt + " " + settleResult);
    if (settleResult !== "form-not-ready") break;
    await orders.waitForTimeout(1000);
  }
  if (settleResult === "form-not-ready") {
    await stopRun(browser, "FAIL Settle did not run. The order list form was not ready.");
    return false;
  }

  const settlePage = await waitForPage(context, "#tabSettleList", 60000);
  if (!settlePage) {
    await stopRun(browser, "FAIL the Settle tab did not open");
    return false;
  }
  const settleNote = settlePage.frameLocator("#listDisplay").locator("#settleList");
  await settleNote.waitFor({ state: "visible", timeout: 15000 }).catch(function () {});
  const settleEmpty = await settleNote.getByText("No record found!").isVisible().catch(function () { return false; });
  if (settleEmpty) console.log("PASS Settle has no record");
  else console.log("PASS Settle list is open");
  await look(settlePage);
  await saveAndCompare(settlePage, file.replace(/\.png$/, "-settle.png"));
  return true;
}


function loginUrl(account, hosp) {
  return frontendOrigin + "/fcsys/login/opas_login.jsp?hospital_cde=" + encodeURIComponent(hosp) + "&user_id=" + encodeURIComponent(account.username) + "&workstation_id=" + encodeURIComponent(account.workstation) + "&location_id=" + encodeURIComponent(account.location);
}

async function closePages(context) {
  const pages = context.pages();
  for (let i = 0; i < pages.length; i++) {
    await pages[i].close().catch(function () {});
  }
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
    if (expectedDialog && message === expectedDialog) {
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

async function loginAndOpenDrugPayment(context, account, hosp) {
  const opener = await context.newPage();
  const popupPromise = opener.waitForEvent("popup", { timeout: 20000 }).catch(function () { return null; });
  await opener.goto(loginUrl(account, hosp), { waitUntil: "domcontentloaded" });
  await popupPromise;
  console.log("Login URL " + frontendOrigin + " hospital_cde=" + hosp + " workstation_id=" + account.workstation);

  if (account.password) {
    const login = await waitForPage(context, "input[name='AppParamBean_userPassword']", 20000);
    if (!login) {
      console.log("FAIL login form did not open for " + hosp);
      return false;
    }
    await login.locator("input[name='AppParamBean_userId']").fill(account.username);
    await login.locator("input[name='AppParamBean_userPassword']").fill(account.password);
    await look(login);
    await login.locator("button[name='OK']").click();
    console.log("Logon typed for " + account.username + " " + hosp);
  } else {
    console.log("Type the password for " + account.username + " in the browser.");
  }

  console.log("Waiting for the main menu or the Drug Payment search form.");
  const ready = await waitForPage(context, searchForm + ", a[onclick*='AS-DrugPayment']", 180000);
  if (!ready) {
    console.log("FAIL the main menu did not open for " + hosp);
    return false;
  }
  let app = await findPage(context, searchForm);
  if (!app) {
    app = await findPage(context, "a[onclick*='AS-DrugPayment']");
    console.log("Opening Drug Payment.");
    await app.evaluate(function () { goToPage("AS-DrugPayment"); });
    app = await waitForPage(context, searchForm, 60000);
  }
  if (!app) {
    console.log("FAIL the Drug Payment search form did not open for " + hosp);
    return null;
  }
  console.log("Drug Payment search form is open for " + hosp);
  await look(app);
  return app;
}

async function cancelOpas(spec) {
  await spec.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  let cancelResult = "form-not-ready";
  for (let attempt = 1; attempt <= 2; attempt++) {
    cancelResult = await spec.evaluate(function () {
      if (typeof formObj === "undefined" || !formObj || !formObj.opasSpec) return "form-not-ready";
      var button = document.querySelector("button[name='Cancel']");
      if (button) button.disabled = false;
      doCancel();
      return "submitted";
    }).catch(function () { return "gone"; });
    console.log("Cancel attempt " + attempt + " " + cancelResult);
    if (cancelResult !== "form-not-ready") break;
    await spec.waitForTimeout(1000);
  }
  return cancelResult !== "form-not-ready";
}

async function backToSearch(context) {
  const attend = await findPage(context, "form[name='sopdAttendForm']");
  if (attend) {
    await attend.evaluate(function () {
      var button = document.querySelector("button[name='Cancel']");
      if (button) button.disabled = false;
      doCancel();
    }).catch(function () {});
    return waitForPage(context, "form[name='drugPaySearchForm']", 60000);
  }
  const orders = await findPage(context, "form[name='orderListForm']");
  if (orders) {
    await orders.evaluate(function () {
      var button = document.querySelector("button[name='cancel']");
      if (button) button.disabled = false;
      doCancel();
    }).catch(function () {});
    await waitForPage(context, "button[name='newButton']", 60000);
  }
  const already = await findPage(context, "form[name='drugPaySearchForm'] input[name='genericNo']");
  const paying = await findPage(context, "button[name='newButton']");
  if (already && !paying) return already;
  const pay = await findPage(context, "button[name='menu']");
  if (!pay) return findPage(context, "form[name='drugPaySearchForm']");
  await pay.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  await look(pay);
  await pay.evaluate(function () {
    var button = document.querySelector("button[name='menu']");
    if (button) button.disabled = false;
    doBackMainMenu();
  }).catch(function () {});
  const menu = await waitForPage(context, "a[onclick*='AS-DrugPayment']", 60000);
  if (!menu) return null;
  await look(menu);
  await menu.evaluate(function () { goToPage("AS-DrugPayment"); });
  return waitForPage(context, "form[name='drugPaySearchForm']", 60000);
}

async function captureDrugPage(context, hosp, key, fileName) {
  const search = await backToSearch(context);
  if (!search) {
    console.log("FAIL search form did not open for " + hosp + " " + key);
    return;
  }
  await search.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  const form = search.locator("form[name='drugPaySearchForm']");
  await form.locator("select[name='hospitalCodeSelection']").selectOption(hosp);
  await form.locator("input[name='genericNo']").fill(key);
  await look(search);
  await search.locator("button[name='Search']").click();
  console.log("Searching " + hosp + " " + key);
  let result = await waitForPage(context, "form[name='drugPayForm'], form[name='sfiPayForm'], form[name='opasSpecUnitForm'], form[name='sopdAttendForm']", 60000);
  if (result && await result.locator("form[name='opasSpecUnitForm']").count()) {
    await look(result);
    const cancelled = await cancelOpas(result);
    result = cancelled ? await waitForPage(context, "form[name='drugPayForm'], form[name='sfiPayForm']", 60000) : null;
  }
  if (!result) {
    console.log("FAIL the drug page did not open for " + hosp + " " + key);
    addResult(fileName, "FAIL", "page did not open");
    return;
  }
  await result.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  await look(result);
  await saveAndCompare(result, fileName);
  console.log("PASS drug page for " + hosp + " " + key);
}

async function reprintReceipt(context, step) {
  const hosp = step.hospital;
  const receiptNo = step.key;
  const search = await backToSearch(context);
  if (!search) {
    console.log("FAIL search form did not open for receipt " + receiptNo);
    addResult(receiptNo, "FAIL", "search form did not open");
    return;
  }
  await search.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  const form = search.locator("form[name='drugPaySearchForm']");
  await form.locator("select[name='hospitalCodeSelection']").selectOption(hosp);
  await form.locator("input[name='genericNo']").fill(receiptNo);
  await look(search);
  await search.locator("button[name='Search']").click();
  console.log("Searching " + hosp + " receipt " + receiptNo);
  const pay = await waitForPage(context, "button[name='paymentListButton']", 60000);
  if (!pay) {
    console.log("FAIL the drug page did not open for receipt " + receiptNo);
    addResult(receiptNo, "FAIL", "drug page did not open");
    return;
  }
  await pay.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  await look(pay);
  await pay.evaluate(function () {
    var button = document.querySelector("button[name='paymentListButton']");
    if (button) button.disabled = false;
    doPaymentList();
  }).catch(function () {});
  const list = await waitForPage(context, "button[name='reprint_receipt']", 60000);
  if (!list) {
    console.log("FAIL Payment List did not open for " + receiptNo);
    addResult(receiptNo, "FAIL", "payment list did not open");
    return;
  }
  await list.locator("#PlsWaitLayer").waitFor({ state: "hidden", timeout: 60000 }).catch(function () {});
  const frame = list.frameLocator("iframe[name='ifPayList']");
  const row = frame.locator("tr", { hasText: receiptNo }).first();
  await row.locator("input[type='radio']").click({ timeout: 30000 });
  const chosen = list.locator("form[name='paymentListDtl'] input[name='receipt_no']");
  await chosen.waitFor({ timeout: 15000 });
  const shown = (await chosen.inputValue()).trim();
  if (shown !== receiptNo) {
    console.log("FAIL Payment List did not select " + receiptNo);
    addResult(receiptNo, "FAIL", "receipt was not selected");
    return;
  }
  console.log("PASS Payment List selected " + receiptNo);
  await look(list);
  await saveAndCompare(list, step.file.replace(/\.png$/, "-payment-list.png"));
  expectedDialog = "Already Printed.";
  seenExpectedDialog = "";
  await list.evaluate(function () {
    var button = document.querySelector("button[name='reprint_receipt']");
    if (button) button.disabled = false;
    doReprint();
  }).catch(function () {});
  console.log("Reprint clicked for " + receiptNo);
  const deadline = Date.now() + 30000;
  while (!seenExpectedDialog && Date.now() < deadline) {
    await list.waitForTimeout(200).catch(function () {});
  }
  expectedDialog = "";
  if (seenExpectedDialog === "Already Printed.") {
    console.log("PASS reprint " + receiptNo + " Already Printed.");
    addResult(receiptNo, "PASS", "Already Printed.");
    return;
  }
  console.log("FAIL reprint popup Already Printed. did not appear for " + receiptNo);
  addResult(receiptNo, "FAIL", "Already Printed. did not appear");
}

function addResult(name, status, detail) {
  screenResults.push({ name: name, status: status, detail: detail || "" });
}

function healthyFileFor(runName) {
  const named = path.join(healthyEnvDir, runName);
  if (fs.existsSync(named)) return named;
  const oldName = previousHealthy[runName];
  if (oldName && fs.existsSync(path.join(healthyEnvDir, oldName))) return path.join(healthyEnvDir, oldName);
  return "";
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

async function saveAndCompare(app, runName) {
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

function writeRunData(spec) {
  const data = { groups: spec.groups || [], reportDate: spec.reportDate || "" };
  fs.writeFileSync(path.join(runDir, "data-used.json"), JSON.stringify(data, null, 2));
}

function printSearchData(spec) {
  console.log("Data that ran");
  (spec.groups || []).forEach(function (group) {
    console.log("Login hospital " + (group.loginHospital || ""));
    (group.searches || []).forEach(function (step) {
      console.log((step.hospital || "") + " " + (step.key || "") + (step.reprint ? " reprint" : ""));
    });
  });
}

main().catch(async function (err) {
  var message = err && err.message ? err.message : "search failed";
  console.error(message);
  if (message.indexOf("STOP popup:") === 0 && browserRef) {
    writeResultList();
    console.log("Browser stays open. Press Enter here to close it.");
    await waitForEnter();
    await browserRef.close();
  }
  process.exit(1);
});
