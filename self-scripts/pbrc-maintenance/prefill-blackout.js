/*
  Prefill the Auto-Messaging Blackout form. Does not click Submit.

  It does click two buttons that only fill the form:
  - Project OK, so the hostname list can load
  - Save on the blackout-rule row, so the rule is added to the grid

  How to run:
  1. Open https://wfeng-svc/Runtime/Runtime/Form/Autopaging__Blackout__Portal/
  2. Sign in with your corp id.
  3. Open Blackout Rule - Submit Request.
  4. Edit the times below, set confirmFill to true, then paste this whole file
     into the browser console on that page and press Enter.
  5. Read the summary. Check the form yourself. Click Submit only if it is right.

  Times are the deployment window, local time, YYYY-MM-DD HH:mm.
  Put 12am and 3am on the same date. The script then starts the blackout at 11pm
  the evening before and ends it at 4am, which is 300 minutes.
  Recurring is left unticked.
*/

const deploymentStart = "2026-12-13 00:00";
const deploymentEnd = "2026-12-13 03:00";
const reasonText = "PBRC Monthly Maintenance";
const confirmFill = true;

(async function prefillBlackout() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function parseLocal(text) {
    const match = String(text).trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/);
    if (!match) {
      throw new Error("Use YYYY-MM-DD HH:mm. Got: " + text);
    }
    return new Date(+match[1], +match[2] - 1, +match[3], +match[4], +match[5], 0, 0);
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function ymd(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function hm(date) {
    return pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function formWindow() {
    if (document.querySelector("[name='BtnCompleted']")) {
      return document.defaultView;
    }
    const frame = [...document.querySelectorAll("iframe")].find((item) =>
      (item.src || "").includes("ApplyBlackoutForm")
    );
    if (!frame || !frame.contentWindow) {
      throw new Error("Open Blackout Rule - Submit Request first. The apply form is not on this page.");
    }
    return frame.contentWindow;
  }

  function controlId(el) {
    if (!el) return "";
    if (el.id && !/_TextBox$|_TextArea$|_CheckBox$|_DropDown$/.test(el.id)) {
      return el.id;
    }
    const input = el.matches && el.matches("input, textarea, select") ? el : el.querySelector("input, textarea, select");
    if (!input || !input.id) return el.id || "";
    return input.id.replace(/_TextBox$|_TextArea$|_CheckBox$|_DropDown$/, "");
  }

  function clickFill(el, label) {
    if (!el) throw new Error("Missing control: " + label);
    const name = el.getAttribute && el.getAttribute("name");
    if (name === "Submit Btn" || (el.textContent || "").trim() === "Submit") {
      throw new Error("Stopped. This script does not click Submit.");
    }
    el.click();
  }

  const startDeploy = parseLocal(deploymentStart);
  const endDeploy = parseLocal(deploymentEnd);
  const blackoutStart = new Date(startDeploy.getTime() - 60 * 60 * 1000);
  const blackoutEnd = new Date(endDeploy.getTime() + 60 * 60 * 1000);
  const lastForMinutes = Math.round((blackoutEnd.getTime() - blackoutStart.getTime()) / 60000);
  if (!(lastForMinutes > 0)) {
    throw new Error("deploymentEnd must be after deploymentStart.");
  }

  const plan = {
    blackoutStart: ymd(blackoutStart) + " " + hm(blackoutStart),
    blackoutEnd: ymd(blackoutEnd) + " " + hm(blackoutEnd),
    lastForMinutes: lastForMinutes,
    reason: reasonText,
    rule: "Group A, Type Message, Value *",
    recurring: false,
    submit: false
  };
  console.log("Blackout prefill plan", plan);
  if (!confirmFill) {
    console.log("No fields were changed. Set confirmFill = true after the times are correct, then paste the script again.");
    return plan;
  }

  const win = formWindow();
  const doc = win.document;
  const $ = win.jQuery;

  function checkBox(el, wantChecked) {
    const api = $(el).data("ui-checkbox");
    const checked = api ? api.isChecked() : el.checked;
    if (checked === wantChecked) return;
    if (api) {
      wantChecked ? api.check() : api.uncheck();
    } else {
      el.click();
    }
  }

  checkBox(doc.querySelector("input[name='Inform IOC']"), true);
  checkBox(doc.querySelector("input[name='Inform Call Centre']"), true);

  const recurring = doc.querySelector("input[name='check_box_recurring']");
  if (recurring) checkBox(recurring, false);

  const allLabel = doc.querySelector("label[title='Check All Project']");
  const allBox = doc.querySelector("input[name='All Project Check Box']");
  if (!allLabel || !allBox) {
    throw new Error("All Project checkbox was not found. Stay on Submit Request and wait for the list.");
  }
  if (!allBox.checked) {
    allLabel.click();
  }
  const projects = [...doc.querySelectorAll("[name='select-option-cell'] input[type=checkbox]")];
  if (!projects.length) {
    throw new Error("Project list is not on the form yet. Stay on Submit Request and wait for the list.");
  }
  const skipped = [];
  for (const box of projects) {
    const name = (box.value || "").trim();
    if (name.toUpperCase() !== "ACE") continue;
    box.checked = false;
    box.removeAttribute("checked");
    const label = box.closest("label");
    if (label) label.classList.remove("checked");
    const api = $(box).data("ui-checkbox");
    if (api && api.isChecked()) api.uncheck();
    skipped.push(name);
  }
  const ticked = projects
    .map((box) => (box.value || "").trim())
    .filter((name) => name && name.toUpperCase() !== "ACE");
  console.log("All Project ticked", allBox.checked, ticked);
  if (skipped.length) console.log("Projects left unticked", skipped);

  clickFill(doc.querySelector("[name='BtnCompleted']"), "project OK");
  console.log("Clicked project OK. Waiting for hostnames.");

  function hostRows(host, side) {
    const pane = host.querySelector(side + " .optioninnerwrapper");
    if (!pane) return [];
    return [...pane.querySelectorAll(".option")]
      .filter((row) => !row.classList.contains("hidden"))
      .map((row) => (row.textContent || "").trim())
      .filter(Boolean);
  }

  const moved = await (async () => {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      const current = formWindow();
      const host = current.document.querySelector("[name='Hostname']");
      const addAll = host && host.querySelector("a.buttonAll[title='Add All']");
      const available = host ? hostRows(host, ".selectSource") : [];
      const selected = host ? hostRows(host, ".selectDestination") : [];
      const arrowReady = addAll && !addAll.classList.contains("disabled") && available.length > 0;
      if (arrowReady && selected.length < available.length) {
        addAll.click();
        await sleep(500);
        const after = hostRows(host, ".selectDestination");
        if (after.length > 0) {
          return { available: available.length, selected: after.length };
        }
      }
      if (selected.length > 0 && available.length === 0) {
        return { available: selected.length, selected: selected.length };
      }
      await sleep(400);
    }
    return null;
  })();

  if (!moved || !moved.selected) {
    throw new Error("The >> button did not move the hostnames. Submit was not clicked.");
  }
  console.log("Hostnames selected", moved.selected, "of", moved.available);

  const live = formWindow();
  const liveDoc = live.document;
  const liveControls = live.SourceCode.Forms.Controls.Web;
  const liveTypes = live.SourceCode.Forms;

  function liveId(name) {
    return controlId(liveDoc.querySelector("[name='" + name + "']"));
  }

  liveControls.TextArea.setValue({
    CurrentControlId: liveId("Reason"),
    Value: reasonText
  });
  liveControls.Calendar.setValue({
    CurrentControlId: liveId("Start Period"),
    Value: liveTypes.Date.parse(ymd(blackoutStart))
  });
  liveControls.Calendar.setValue({
    CurrentControlId: liveId("Start Time"),
    Value: liveTypes.Time.parse(hm(blackoutStart))
  });
  liveControls.TextBox.setValue({
    CurrentControlId: liveId("Last for"),
    Value: String(lastForMinutes)
  });
  liveControls.Calendar.setValue({
    CurrentControlId: liveId("End Period"),
    Value: liveTypes.Date.parse(ymd(blackoutEnd))
  });

  const shown = {
    reason: liveControls.TextArea.getValue({ CurrentControlId: liveId("Reason") }),
    startDate: String(liveControls.Calendar.getValue({ CurrentControlId: liveId("Start Period") })),
    startTime: String(liveControls.Calendar.getValue({ CurrentControlId: liveId("Start Time") })),
    lastFor: String(liveControls.TextBox.getValue({ CurrentControlId: liveId("Last for") })),
    endDate: String(liveControls.Calendar.getValue({ CurrentControlId: liveId("End Period") })),
    endTime: String(liveControls.Calendar.getValue({ CurrentControlId: liveId("End Time") }))
  };
  console.log("Request times written", shown);

  const grid = liveDoc.querySelector("[name='AutoPaging_Blakcout_ApplyForm Area Item1']");
  if (!grid) throw new Error("Blackout Rules grid was not found. Submit was not clicked.");

  const already = /message/i.test(grid.innerText) && (grid.innerText || "").includes("*");
  if (!already) {
    clickFill(grid.querySelector("a.action-row"), "add blackout rule row");
    const save = await (async () => {
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        const button = grid.querySelector("a.toolbar-button.save");
        if (button && button.getClientRects().length) return button;
        await sleep(200);
      }
      return null;
    })();
    if (!save) {
      throw new Error("The rule row did not open. Submit was not clicked. Use Add New Row on Blackout Rules if it is still closed.");
    }

    const selects = [...grid.querySelectorAll("select.runtime")];
    for (const select of selects) {
      const id = select.id.replace(/_DropDown$/, "");
      const items = live.jQuery(select).data("ui-dropdown").Items().map((item) => item.text);
      if (items.indexOf("A") >= 0 && items.indexOf("B") >= 0) {
        liveControls.DropDown.setValue({ CurrentControlId: id, Value: "A" });
      }
      if (items.indexOf("Message") >= 0) {
        liveControls.DropDown.setValue({ CurrentControlId: id, Value: "Message" });
      }
    }
    const valueBox = grid.querySelector("[name='Value ']");
    liveControls.TextBox.setValue({ CurrentControlId: valueBox.id, Value: "*" });
    clickFill(save, "blackout rule row Save");
    await sleep(400);
  }

  const summary = {
    projects: ticked,
    skippedAce: skipped,
    hostnamesSelected: moved.selected,
    shown: shown,
    ruleGrid: (grid.innerText || "").replace(/\s+/g, " ").slice(0, 180),
    submitClicked: false
  };
  console.log("Prefill finished. Review the form, then click Submit yourself if it is correct.", summary);
  return summary;
})().catch((error) => {
  console.error(error);
  throw error;
});
