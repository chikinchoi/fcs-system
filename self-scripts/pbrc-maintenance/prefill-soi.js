/*
  Prefill a copied SOI. Does not click Submit.
  Hostnames are added with Add Equipment. The row checkboxes are not ticked.

  The old menu http://sc-itsm-app/EXSOI/soi_main_menu.asp now redirects to:
  https://soi-ui.prdcld1.ha.org.hk/ExSOI/login

  How to run:
  1. Sign in with your corp id.
  2. Open View/Copy.
  3. Set deploymentDate below. It must be a Sunday. Check the month.
  4. Set confirmFill to true, copy this whole file, paste it into the F12
     console on that page, and press Enter.
  5. The script opens the SOI number, clicks Copy, then fills the form.
     Read the summary and check the month on both dates before you submit.

  deploymentDate is YYYY-MM-DD.
  13 Dec 2026 is a Sunday. The form shows that as Dec-13-2026.
  Leave soiNo empty to use the highest SOI number on the current list.
*/

const deploymentDate = "2026-12-13";
const soiNo = "";
const contactTel = "23008242";
const suspendFrom = "00:00";
const suspendTo = "03:00";
const projectName = "PBRC";
const reasonText = "PBRC production maintenance";
const remarksText = "you can contact PBRC Gary 63368126 for detail";
const hostnames = [
  "cdcpbr02",
  "cdcpbr01",
  "PBRORAPRD61A",
  "PBRORAPRD61B",
  "PBRORAPRD81A",
  "PBRORAPRD81B",
  "PBRORAPRD62A",
  "PBRORAPRD62B",
  "PBRORAPRD82A",
  "PBRORAPRD82B",
  "pbrpqlvmcprd61b",
  "pbrpqlvmcprd91b"
];
const confirmFill = true;

(async function prefillSoi() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function parseDay(text) {
    const match = String(text).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) throw new Error("deploymentDate must be YYYY-MM-DD. Got: " + text);
    const date = new Date(+match[1], +match[2] - 1, +match[3], 12, 0, 0, 0);
    if (date.getFullYear() !== +match[1] || date.getMonth() !== +match[2] - 1 || date.getDate() !== +match[3]) {
      throw new Error("deploymentDate is not a real calendar day: " + text);
    }
    return date;
  }

  function formStamp(date) {
    return monthShort[date.getMonth()] + "-" + pad(date.getDate()) + "-" + date.getFullYear();
  }

  function spokenDate(date) {
    return date.getDate() + " " + monthShort[date.getMonth()] + " " + date.getFullYear();
  }

  const day = parseDay(deploymentDate);
  const weekday = weekdays[day.getDay()];
  const actionDetails = "Suspend from " + suspendFrom + " - " + suspendTo + " on " + spokenDate(day);
  const plan = {
    weekday: weekday,
    month: monthNames[day.getMonth()],
    day: day.getDate(),
    year: day.getFullYear(),
    formDate: formStamp(day),
    scheduleTime: suspendFrom,
    actionDetails: actionDetails,
    projectName: projectName,
    reason: reasonText,
    contactTel: contactTel,
    remarks: remarksText,
    waitSupportConfirm: "No",
    expiry: "One-off",
    hostnamesTicked: false,
    submit: false
  };
  console.log("SOI prefill plan. Check the month before continuing.", plan);
  if (day.getDay() === 6) {
    throw new Error(spokenDate(day) + " is Saturday. Use the Sunday.");
  }
  if (day.getDay() !== 0) {
    throw new Error(spokenDate(day) + " is " + weekday + ". The deployment date has to be a Sunday.");
  }
  if (!confirmFill) {
    console.log("No fields were changed. Set confirmFill = true after the Sunday and the month are correct, then paste the script again.");
    return plan;
  }

  function setNative(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function fiberOf(el) {
    const key = Object.keys(el).find((name) => name.startsWith("__reactFiber$"));
    return key ? el[key] : null;
  }

  function findProps(el, pred) {
    let fiber = fiberOf(el);
    for (let n = 0; fiber && n < 25; n += 1, fiber = fiber.return) {
      if (fiber.memoizedProps && pred(fiber.memoizedProps)) return fiber.memoizedProps;
    }
    return null;
  }

  function findDown(el, pred) {
    let start = fiberOf(el);
    for (let up = 0; start && up < 8; up += 1, start = start.return) {
      const stack = [start];
      let depth = 0;
      while (stack.length && depth < 400) {
        const fiber = stack.pop();
        depth += 1;
        if (fiber.memoizedProps && pred(fiber.memoizedProps)) return fiber.memoizedProps;
        if (fiber.child) stack.push(fiber.child);
        if (fiber.sibling) stack.push(fiber.sibling);
      }
    }
    return null;
  }

  async function waitFor(read, ms) {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      const value = read();
      if (value) return value;
      await sleep(250);
    }
    return null;
  }

  function visibleNumbers() {
    const found = new Set();
    for (const el of document.querySelectorAll("div, span, a, p")) {
      if (el.children.length) continue;
      const text = (el.textContent || "").trim();
      if (/^\d{9}$/.test(text)) found.add(text);
    }
    return [...found].sort();
  }

  function clickNumber(number) {
    const el = [...document.querySelectorAll("div, span, a, p")].find((node) => {
      return node.children.length === 0 && (node.textContent || "").trim() === number;
    });
    if (!el) return false;
    el.click();
    return true;
  }

  function copyButton() {
    return [...document.querySelectorAll("button")].find((node) => (node.textContent || "").trim() === "Copy") || null;
  }

  async function openCopyForm() {
    if (document.getElementById("ScheduleExecution")) return "already-open";
    if (!copyButton()) {
      const numbers = visibleNumbers();
      const chosen = (soiNo || "").trim() || numbers[numbers.length - 1];
      if (!chosen) {
        throw new Error("Open View/Copy first. No SOI number is on this page.");
      }
      console.log("Opening SOI", chosen, (soiNo || "").trim() ? "from soiNo" : "highest number on this list");
      const box = document.querySelector("input[placeholder='Search']");
      if (box) {
        setNative(box, chosen);
        await sleep(600);
      }
      if (!clickNumber(chosen)) {
        throw new Error("Could not open SOI " + chosen + ". Search it on View/Copy, then paste the script again.");
      }
    }
    const copy = await waitFor(() => copyButton(), 15000);
    if (!copy) throw new Error("The Copy button did not appear. Submit was not clicked.");
    copy.click();
    const form = await waitFor(() => document.getElementById("ScheduleExecution"), 15000);
    if (!form) throw new Error("The copy form did not open. Submit was not clicked.");
    await waitFor(() => {
      const tel = document.querySelector("input[name='xRequester_tel']");
      return tel && tel.value;
    }, 8000);
    await sleep(500);
    return "opened";
  }

  await openCopyForm();

  const scheduled = document.querySelector("input[name='subPart'][value='2']");
  if (!scheduled) throw new Error("Scheduled Execution time was not found. Submit was not clicked.");
  scheduled.click();
  await sleep(300);

  const scheduleInput = document.getElementById("ScheduleExecution");
  const scheduleProps = findProps(scheduleInput, (props) => props.inputFormat === "MMM-DD-YYYY" && typeof props.onChange === "function");
  if (!scheduleProps) throw new Error("Could not set the schedule date. Submit was not clicked.");
  scheduleProps.onChange(day);
  await sleep(300);

  const hourProps = findDown(scheduleInput, (props) => typeof props.onSelectHour === "function" && typeof props.onSelectMin === "function");
  if (!hourProps) throw new Error("Could not set the schedule time. Submit was not clicked.");
  hourProps.onSelectHour(suspendFrom.slice(0, 2));
  await sleep(200);
  const minuteProps = findDown(document.getElementById("ScheduleExecution"), (props) => typeof props.onSelectMin === "function");
  if (!minuteProps) throw new Error("Could not set the schedule minutes. Submit was not clicked.");
  minuteProps.onSelectMin(suspendFrom.slice(3, 5));
  await sleep(200);

  const effectiveInput = document.getElementById("EffectiveDate");
  const effectiveProps = findProps(effectiveInput, (props) => props.inputFormat === "MMM-DD-YYYY" && typeof props.onChange === "function");
  if (!effectiveProps) throw new Error("Could not set Effective Date. Submit was not clicked.");
  effectiveProps.onChange(day);
  await sleep(200);

  const tel = document.querySelector("input[name='xRequester_tel']");
  if (!tel) throw new Error("Contact Tel was not found. Submit was not clicked.");
  setNative(tel, contactTel);

  function fieldBox(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    return el.matches("textarea, input") ? el : el.querySelector("textarea, input");
  }

  function writeField(id, value) {
    const box = fieldBox(id);
    if (!box) throw new Error(id + " was not found. Submit was not clicked.");
    const props = findProps(box, (item) => typeof item.onChange === "function");
    setNative(box, value);
    if (props) props.onChange({ target: { value: value } });
    return box;
  }

  function chooseSelect(id, value) {
    const el = document.getElementById(id);
    const props = el && findProps(el, (item) => item.id === id && typeof item.onChange === "function");
    if (!el || !props) throw new Error(id + " was not found. Submit was not clicked.");
    props.onChange({ target: { value: value } });
  }

  function chooseRadio(labelText, value) {
    const label = [...document.querySelectorAll("td, th, span, p, div, label")].find((el) => {
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      return text === labelText || text === labelText + ":" || text === "*" + labelText + ":";
    });
    const root = label ? label.closest("tr") || label.parentElement : null;
    const props = root && findProps(root, (item) => Array.isArray(item.arrays) && typeof item.onChange === "function");
    if (props) {
      props.onChange(value);
      return true;
    }
    const input = root && [...root.querySelectorAll("input")].find((node) => node.value === value);
    if (input) {
      input.click();
      return true;
    }
    return false;
  }

  if (!chooseRadio("Wait Support Confirm", "2")) {
    throw new Error("Wait Support Confirm was not found. Submit was not clicked.");
  }
  if (!chooseRadio("One-off", "1")) {
    throw new Error("One-off expiry was not found. Submit was not clicked.");
  }
  chooseSelect("FormProjectName", projectName);
  writeField("FormReason", reasonText);
  writeField("FormActionDetails", actionDetails);
  writeField("FormRemark", remarksText);
  await sleep(400);
  chooseSelect("FormProjectName", projectName);
  writeField("FormReason", reasonText);
  writeField("FormActionDetails", actionDetails);
  writeField("FormRemark", remarksText);

  function equipmentTable() {
    return [...document.querySelectorAll("table")].find((table) => /Hostname\s*\/\s*Item Description/.test(table.innerText || ""));
  }

  function equipmentListed(name) {
    const table = equipmentTable();
    if (!table) return false;
    return [...table.querySelectorAll("tr")].some((row) => (row.innerText || "").split(/\s+/).includes(name));
  }

  const added = [];
  const alreadyThere = [];
  for (const name of hostnames) {
    if (equipmentListed(name)) {
      alreadyThere.push(name);
      continue;
    }
    const cell = [...document.querySelectorAll("td")].find((td) => td.querySelector("input") && /Please press the/.test(td.textContent || ""));
    const box = cell && cell.querySelector("input");
    const props = box && findProps(box, (item) => item.name === "hostname" && typeof item.onInputChange === "function");
    if (!box || !props) throw new Error("Hostname box was not found. Submit was not clicked.");
    props.onInputChange(null, name);
    await sleep(200);
    const add = [...document.querySelectorAll("button")].find((node) => (node.textContent || "").trim() === "Add Equipment");
    if (!add) throw new Error("Add Equipment was not found. Submit was not clicked.");
    add.click();
    const listed = await waitFor(() => equipmentListed(name), 2000);
    if (!listed) throw new Error(name + " was not added. Submit was not clicked.");
    added.push(name);
  }

  await sleep(300);
  const shownSchedule = document.getElementById("ScheduleExecution").value;
  const shownEffective = document.getElementById("EffectiveDate").value;
  const expected = formStamp(day);
  if (shownEffective !== expected) {
    console.warn("Effective Date shows " + shownEffective + ". Expected " + expected + " (" + monthNames[day.getMonth()] + ").");
  }
  const summary = {
    weekday: weekday,
    month: monthNames[day.getMonth()],
    scheduleField: shownSchedule,
    effectiveField: shownEffective,
    expectedFormDate: expected,
    projectName: (document.getElementById("FormProjectName").innerText || "").trim(),
    reason: document.getElementById("FormReason").value,
    actionDetails: document.getElementById("FormActionDetails").value,
    contactTel: document.querySelector("input[name='xRequester_tel']").value,
    remarks: document.getElementById("FormRemark").value,
    hostnamesAdded: added,
    hostnamesAlreadyThere: alreadyThere,
    hostnamesTicked: false,
    submitClicked: false
  };
  console.log("SOI prefill finished. Check that both dates are " + expected + ", month " + monthNames[day.getMonth()] + ", a Sunday. Then submit it yourself.", summary);
  return summary;
})().catch((error) => {
  console.error(error);
  throw error;
});
