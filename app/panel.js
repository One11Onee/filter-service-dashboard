import { esc as e, $, localDay } from "./store.js";
import { dialog, input, options, table, toast, check } from "./ui.js";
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
    k
      .replace("NAME_", "Display name · ")
      .replace("ROLE_", "Email · ")
      .replace("ACCESS_", "Access · ")
      .replaceAll("_", " ");
  const opts =
    k === "MODE"
      ? ["Normal", "Read Only", "Maintenance"]
      : k.startsWith("ACCESS_")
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
    k === "WEEKLY_DAY" ? "min=1 max=6" : k === "HIGHLIGHT" ? "min=0" : "",
  );
}
export async function panel(request, refresh, code, beta = false) {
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
    "Users & permissions": /^ROLE_|^NAME_|^ACCESS_/,
    "Filter options": /^OPTIONS/,
    "Mail & calendar": /EMAIL|GRAPH|^WEEKLY|^DAILY|^WORK|^HOLIDAY|TEST/,
    "Print defaults": /^PRINT/,
  };
  const symbols = {
    General: "panel",
    "Users & permissions": "users",
    "Filter options": "filter",
    "Mail & calendar": "mail",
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
        : beta ? "<p>TEST settings only. Email disabled.</p>" : "<p>Global settings are under RED. Separate multiple addresses or dates with commas. Dates use YYYY-MM-DD.</p>") +
      (invalidRows.length
        ? "<p>Check customer No. and Filter ID in rows " +
          e(invalidRows.join(", ")) +
          "</p>"
        : "") +
      "<details class=pref open><summary data-symbol=health>Service health</summary>" +
      table(["Service", "Last result"], Object.entries(health).map(([label, value]) =>
        [beta && code === "TEST" && label === "Sheet 1" ? "Customers / Filters" : label, value])) +
      "<p>Check filter IDs · " +
      (issues.map(e).join(", ") || "No date or cycle flags") +
      '</p></details><details class=pref><summary data-symbol=usage>Usage · latest 5,000 events</summary><select id="period">' +
      options([7, 30, 90], 30) +
      '</select> days<div id="usage"></div></details>' +
      sections +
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
  if (sampleMode || beta) {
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
  for (const [id, kind] of [
    ["sample", "daily"],
    ["week", "weekly"],
  ])
    $(id).onclick = async () => {
      try {
        $(id).disabled = true;
        await request("testMail", { kind });
        toast("Test submitted");
      } catch (err) {
        toast(err.message);
      } finally {
        $(id).disabled = false;
      }
    };
}
