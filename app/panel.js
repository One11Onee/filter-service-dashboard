import { esc as e, $, localDay } from "./store.js";
import { dialog, input, options, table, toast, check } from "./ui.js";
import { daily, weekly } from "./mail-preview.js";
import D from "./domain.js";
const names = {
  AUTOSAVE_SECONDS: "Autosave delay (1–60 seconds)",
  MODE: "Service mode",
  NOTICE: "Notice",
  NOTICE_START: "Show from",
  NOTICE_END: "Show through",
  HIGHLIGHT: "Highlight after days (0 = off)",
  TO_EMAIL: "Daily recipients",
  CC_EMAILS: "Copy to",
  SHEET_LABEL: "Service name",
  PRINT: "Default print filters",
  MAIL_TEST: "Redirect scheduled mail to test inbox",
  TEST_RECIPIENT: "Test inbox",
  ENABLE_MS_GRAPH: "Use Microsoft Graph first",
  WEEKLY_ENABLED: "Send weekly report",
  WEEKLY_TO: "Weekly recipients (defaults to Boss)",
  WEEKLY_DAY: "Weekly day (1 Mon – 6 Sat)",
  DAILY_DISABLED: "Pause daily emails",
  HOLIDAY_EXTRA: "Additional days off",
  WORK_EXTRA: "Additional workdays",
  OPTIONS_CYCLES: "Replacement cycles (days)",
  OPTIONS_RED_FILTER: "Filter models and cycles",
  OPTIONS_GREEN_PLAN: "Green plans",
};
function field(k, v) {
  const label =
    names[k] ||
    k.replace(/^SIM_/,"")
      .replace("NAME_", "Display name · ")
      .replace("ROLE_", "Email · ")
      .replace("ACCESS_", "Access · ")
      .replaceAll("_", " ");
  const opts =
    k === "MODE"
      ? ["Normal", "Read Only", "Maintenance"]
      : /^(SIM_)?ACCESS_/.test(k)
        ? ["None", "View", "Edit"]
        : [
              "MAIL_TEST",
              "ENABLE_MS_GRAPH",
              "WEEKLY_ENABLED",
              "DAILY_DISABLED",
            ].includes(k)
          ? ["TRUE", "FALSE"]
          : null;
  if (opts)
    return (
      "<label>" +
      e(label) +
      '<select name="' +
      k +
      '">' +
      options(opts, v) +
      "</select></label>"
    );
  if (k === "PRINT")
    return D.statuses
      .map((s, i) => check("print" + i, s, v.split(",").includes(String(i))))
      .join("");
  if (k === "OPTIONS_RED_FILTER")
    return '<fieldset><legend>Filter models</legend><div id="modelsEdit"></div><button type="button" id="newModel">＋ Filter</button></fieldset>';
  return input(
    k,
    label,
    v,
    k.startsWith("NOTICE_")
      ? "date"
      : k === "HIGHLIGHT" || k === "WEEKLY_DAY"
        ? "number"
        : "text",
    k === "WEEKLY_DAY" ? "min=1 max=6 required" : k === "HIGHLIGHT" ? "min=0 max=36500 required" : "",
  );
}
export async function panel(request, refresh, code, beta = false, sessionHealth = {}) {
  const locked = code === "TEST" && !beta,
    sampleMode = code === "Sample";
  dialog("IT Panel", "<p id=loadingPanel role=status>Loading settings...</p>");
  const pending = $("loadingPanel");
  let result;
  try {
    result = await request("settings");
  } catch (err) {
    pending.textContent = "Settings unavailable. " + err.message;
    return;
  }
  if (!pending.isConnected || !$("modal").open) return;
  const { fields, health, issues = [], events = [], invalidRows = [] } = result;
  const groups = {
    General: /^AUTOSAVE_SECONDS|^MODE|^NOTICE|^HIGHLIGHT|^SHEET_LABEL/,
    "Users & permissions": /^(SIM_)?(ROLE_|NAME_|ACCESS_)/,
    "Filter options": /^OPTIONS/,
    "Working calendar": /^WORK|^HOLIDAY/,
    "Notifications & email": /EMAIL|GRAPH|^DAILY|TEST/,
    "Weekly report": /^WEEKLY/,
    "Print defaults": /^PRINT/,
  };
  const symbols = {
    General: "panel",
    "Users & permissions": "users",
    "Filter options": "filter",
    "Working calendar": "date",
    "Notifications & email": "mail",
    "Weekly report": "usage",
    "Print defaults": "print",
  };
  const sections = Object.entries(groups)
    .map(([name, pattern]) => {
      const entries = Object.entries(fields).filter(([key]) =>
        pattern.test(key),
      );
      return entries.length
        ? '<details class="pref"><summary data-symbol="' +
            symbols[name] +
            '">' +
            name +
            "</summary>" +
            (name === "Users & permissions" && beta ? "<p>TEST policy preview only. Access stays locked to the signed-in IT account.</p>" : "") +
            (name === "Weekly report" && beta ? "<p>Schedule settings are saved in TEST only. Automatic delivery stays off.</p>" : "") +
            (name === "Working calendar" ? "<p>Selangor · Mon–Fri and Saturday morning. Separate dates with commas (YYYY-MM-DD). A workday override takes priority over a public holiday.</p>" : "") +
            (name === "General" ? "<p>Highlighting is optional. It never sends a follow-up.</p>" : "") +
            entries.map(([k, v]) => field(k, v)).join("") +
            "</details>"
        : "";
    })
    .join("");
  dialog(
    "IT Panel · " + code,
    (locked
      ? "<p>Read only. Settings and email are disabled.</p>"
      : sampleMode
        ? "<p>Sample settings apply in this tab until reload. No email will be sent.</p>"
        : beta ? (result.testDelivery ? "<p>TEST only · Manual delivery to the IT inbox only.</p>" : "<p>TEST settings only. Email disabled.</p>") : "<p>Global settings are under RED. Separate multiple addresses or dates with commas. Dates use YYYY-MM-DD.</p>") +
      (invalidRows.length
        ? "<p>Check customer No. and Filter ID in rows " +
          e(invalidRows.join(", ")) +
          "</p>"
        : "") +
      "<details class=pref open><summary data-symbol=health>Service health</summary>" +
      table(["Service", "Last result"], Object.entries(sampleMode ? health : { ...health, ...sessionHealth }).map(([label, value]) =>
        [beta && code === "TEST" && label === "Sheet 1" ? "Customers / Filters" : label, value])) +
      "<p>Check filter IDs · " +
      (issues.map(e).join(", ") || (Object.values(health).some(v=>String(v).startsWith("Check required")) ? "Data unavailable" : "No date or cycle flags")) +
      '</p></details><details class=pref><summary data-symbol=usage>Usage · latest 5,000 events</summary><select id="period">' +
      options([7, 30, 90], 30) +
      '</select> days<div id="usage"></div></details>' +
      sections +
      '<details class=pref><summary data-symbol=mail>Email previews · Sample</summary>' +
      '<p>Fictional data only. Links and delivery are disabled.</p>' +
      [["Weekly report",weekly],["Daily reminder",daily]].map(([label,html]) =>
        '<details><summary>' + label + '</summary><iframe class="mail-preview" sandbox title="' +
        label + '" srcdoc="' + e(html) + '"></iframe></details>').join("") + "</details>" +
      (code === "TEST" || sampleMode ? '<details class=pref><summary data-symbol=archive>Data &amp; backup</summary><p>TEST only · In Customers, update the shared name or remark once. In Filters, match the customer number and filter ID before changing the service date or cycle. Leave IDs, formulas and Sheet 1 intact.</p><p>Before returning to the dashboard, resolve any pending saves and refresh. Check the latest values before editing.</p></details>' : "") +
      '<details class=pref><summary data-symbol=history>Recent audit</summary>' +
      (events.length ? table(["Time (MY)", "Filter ID", "Action", "By", "Source"],
        events.slice(-20).reverse().map(x => [x.time, x.id, x.type, x.actor, x.source])) : "<p>No recorded events.</p>") +
      '</details><details class=pref><summary data-symbol=panel>Developer</summary><p>v' +
      e(document.querySelector('meta[name=version]').content) + " · " + e(code) +
      (beta ? " · IT only · RED and GREEN read only" : "") + "</p></details>" +
      '<p>Test sends use the saved test inbox or your signed-in address. Links are disabled.</p><button type="button" id="sample">Test daily</button> <button type="button" id="week">Test weekly</button>',
    locked ? null : sampleMode ? "Apply to Sample" : "Save settings",
    async (data) => {
      if (locked) return false;
      const patch = {},
        base = {};
      for (const [k, v] of Object.entries(fields)) {
        let next = data.get(k);
        if (k === "PRINT")
          next = [0, 1, 2, 3].filter((i) => data.has("print" + i)).join(",");
        if (k === "OPTIONS_RED_FILTER")
          next = data
            .getAll("model")
            .map((n, i) => n.trim() + ":" + data.getAll("cycle")[i])
            .join(",");
        if (
          k === "OPTIONS_RED_FILTER" &&
          next ===
            v
              .split(",")
              .map((x) => x.trim())
              .join(",")
        )
          continue;
        if (next !== null && next !== v) {
          patch[k] = next;
          base[k] = v;
        }
      }
      if (!Object.keys(patch).length) return;
      D.validateSettings({ ...fields, ...patch });
      if (
        !sampleMode &&
        !confirm(
          "Apply changes to " +
            Object.keys(patch)
              .map((k) => names[k] || k)
              .join(", ") +
            "?",
        )
      )
        return false;
      await request("configure", { patch, base });
      if (beta && !sampleMode) {
        const result = await request("settings");
        const mismatch = Object.keys(patch).filter(k => result.fields[k] !== patch[k]);
        if (mismatch.length) throw Error("Saved values differ. Reopen settings to review " + mismatch.join(", "));
      }
      toast(sampleMode ? "Sample settings applied" : "Settings saved");
      await refresh();
    },
  );
  const model = (n = "", days = 180) =>
    $("modelsEdit").insertAdjacentHTML(
      "beforeend",
      '<div class="pair">' +
        input("model", "Model", n, "text", 'required pattern="[^,:]+"') +
        input("cycle", "Days", days, "number", "min=1 required") +
        '<button type="button" data-drop>×</button></div>',
    );
  if ($("newModel")) {
    for (const token of fields.OPTIONS_RED_FILTER.split(",").filter(Boolean))
      model(...token.trim().split(":"));
    $("newModel").onclick = () => model();
    $("modelsEdit").onclick = (ev) => {
      if (ev.target.hasAttribute("data-drop")) ev.target.parentElement.remove();
    };
  }
  $("period").onchange = () => {
    const period = events.filter(
      (x) =>
        x.time.slice(0, 10) >= D.add(localDay(), 1 - Number($("period").value)),
    );
    if (sampleMode || code === "TEST") {
      const totals = ["notify", "confirm", "snooze"].map(type =>
        [type, period.filter(x => x.type === type).length]);
      $("usage").innerHTML = "<p>Excluded from staff reports.</p>" + table(["Action", "Test only"], totals);
      return;
    }
    $("usage").innerHTML = ["notify", "confirm"]
      .map(
        (type) =>
          "<h3>" +
          type +
          "</h3>" +
          table(
            ["By", "Web", "Mail", "Mail share"],
            D.summarize(period.filter((x) => x.type === type)).map((u) => [
              u.actor,
              u.web,
              u.email,
              Math.round((100 * u.email) / (u.web + u.email)) + "%",
            ]),
          ),
      )
      .join("");
  };
  $("period").onchange();
  if (sampleMode || (beta && (!result.testDelivery || (result.fields.MODE || "Normal") !== "Normal"))) {
    $("sample").previousElementSibling.remove();
    $("sample").remove();
    $("week").remove();
    return;
  }
  if (locked) {
    $("modal")
      .querySelectorAll(
        "input,textarea,select:not(#period),#newModel,[data-drop]",
      )
      .forEach((el) => (el.disabled = true));
    $("modal").querySelector("form").onsubmit = (e) => e.preventDefault();
    $("sample").previousElementSibling.textContent = "Email disabled";
    $("sample").remove();
    $("week").remove();
    return;
  }
  if (beta) {
    $("sample").previousElementSibling.textContent = "Manual TEST reports use TEST records only. Daily actions open the protected TEST site. No CC or BCC.";
    $("sample").textContent = "Send TEST daily";
    $("week").textContent = "Send TEST weekly";
  }
  for (const [id, kind] of [
    ["sample", "daily"],
    ["week", "weekly"],
  ])
    $(id).onclick = async () => {
      try {
        $(id).disabled = true;
        if (beta && !confirm("Send the " + kind + " report from TEST to your IT inbox?")) return;
        const result = await request(beta ? "report" : "testMail", { kind, requestId:crypto.randomUUID() });
        toast(result.provider ? "Accepted by " + result.provider : "Test submitted");
      } catch (err) {
        toast(err.message);
      } finally {
        $(id).disabled = false;
      }
    };
}
