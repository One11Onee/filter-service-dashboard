const ROLE_LEVELS = {
  IT: 100,
  BOSS: 80,
  ADMIN_H: 60,
  ADMIN_A: 40,
  ADMIN_L: 40,
  GUEST: 0,
};
function buildDropdownOptions_(config) {
  const parseOpts = (key, fallbackList) => {
    const raw = config && config[key] ? String(config[key]).trim() : "";
    if (!raw) return fallbackList;
    const arr = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return arr.length > 0 ? arr : fallbackList;
  };

  const rawRedItems = parseOpts("OPTIONS_RED_FILTER", [
    "Sediment:180",
    "Pre Carbon / GAC:270",
    "Post Carbon / Antibacterial:360",
    "Alkaline / Mineral Stone:540",
    "Silver Carbon:540",
    "UF Membrane:540",
    "Mineral Filter:540",
    "PP 5M:90",
    "Carbon Block:180",
    "PP 1M:180",
    "UDF:180",
  ]);

  const redFilter = [];
  const filterCycles = {};

  for (let i = 0; i < rawRedItems.length; i++) {
    const token = String(rawRedItems[i] || "").trim();
    if (!token) continue;
    const colonIdx = token.lastIndexOf(":");
    if (colonIdx > 0) {
      const label = token.slice(0, colonIdx).trim();
      const daysPart = Number(token.slice(colonIdx + 1).trim());
      if (label) {
        if (!filterCycles[label]) redFilter.push(label);
        if (!isNaN(daysPart) && daysPart > 0) {
          filterCycles[label] = daysPart;
        }
      }
    } else {
      if (!filterCycles[token]) redFilter.push(token);
    }
  }

  const cycleStrings = parseOpts("OPTIONS_CYCLES", [
    "90",
    "180",
    "270",
    "360",
    "540",
  ]);
  const cycles = cycleStrings
    .map((n) => Number(n))
    .filter((n) => !isNaN(n) && n > 0);

  return {
    redFilter:
      redFilter.length > 0
        ? redFilter
        : [
            "RO Water Filter",
            "Alkaline Water Filter",
            "Outdoor Filter",
            "UV / UF Cartridge Set",
          ],
    filterCycles: filterCycles,
    greenPlan: parseOpts("OPTIONS_GREEN_PLAN", [
      "Standard Filter Service",
      "RO Maintenance",
      "Outdoor Filter Flush",
    ]),
    cycles: cycles.length > 0 ? cycles : [90, 180, 270, 360, 540],
  };
}
function resolveEffectiveAuth_(emailParam, viewAsParam, e, mergedCfg) {
  const cfEmail =
    (e &&
      e.headers &&
      (e.headers["Cf-Access-Authenticated-User-Email"] ||
        e.headers["cf-access-authenticated-user-email"])) ||
    "";
  const actorEmail = String(cfEmail || emailParam || "")
    .trim()
    .toLowerCase();
  if (!mergedCfg.ROLE_ADMIN_L) mergedCfg.ROLE_ADMIN_L = mergedCfg.ROLL_ADMIN_L;
  let actualRole = "GUEST";
  if (actorEmail) {
    if (inCsv_(actorEmail, mergedCfg["ROLE_IT"])) actualRole = "IT";
    else if (inCsv_(actorEmail, mergedCfg["ROLE_BOSS"])) actualRole = "BOSS";
    else if (inCsv_(actorEmail, mergedCfg["ROLE_ADMIN_H"]))
      actualRole = "ADMIN_H";
    else if (inCsv_(actorEmail, mergedCfg["ROLE_ADMIN_A"]))
      actualRole = "ADMIN_A";
    else if (inCsv_(actorEmail, mergedCfg["ROLE_ADMIN_L"]))
      actualRole = "ADMIN_L";
  }

  let effectiveRole = actualRole;
  const viewAs = String(viewAsParam || "")
    .trim()
    .toUpperCase();
  if (actualRole === "IT" && ROLE_LEVELS[viewAs] > 0) {
    effectiveRole = viewAs;
  }

  const roleLabels = {
    IT: String(mergedCfg["NAME_IT"] || "IT Admin").trim(),
    BOSS: String(mergedCfg["NAME_BOSS"] || "Boss").trim(),
    ADMIN_H: String(mergedCfg["NAME_ADMIN_H"] || "ADMIN_H").trim(),
    ADMIN_A: String(mergedCfg["NAME_ADMIN_A"] || "ADMIN_A").trim(),
    ADMIN_L: String(mergedCfg["NAME_ADMIN_L"] || "ADMIN_L").trim(),
    GUEST: "Guest",
  };

  return {
    actorEmail: actorEmail,
    actualRole: actualRole,
    effectiveRole: effectiveRole,
    roleDisplayName: roleLabels[effectiveRole] || effectiveRole,
    roleLabels: roleLabels,
    config: mergedCfg,
  };
}

function getAllowedSheetsForRole_(effectiveRole, config) {
  const customKey = `SHEETS_${effectiveRole}`;
  if (config && config[customKey]) {
    const parsed = String(config[customKey])
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s === "RED" || s === "GREEN");
    if (parsed.length > 0) return parsed;
  }

  if (effectiveRole === "IT" || effectiveRole === "BOSS")
    return ["RED", "GREEN"];
  if (effectiveRole === "ADMIN_L") return ["GREEN"];
  if (effectiveRole === "ADMIN_H" || effectiveRole === "ADMIN_A")
    return ["RED"];
  return ["RED"];
}

function getTargetSpreadsheet_(sheetCode) {
  if (!["RED", "GREEN"].includes(sheetCode))
    throw Error("Invalid production service");
  const bound = PropertiesService.getScriptProperties().getProperty("RC1_RED_ID");
  const primary = bound ? SpreadsheetApp.openById(bound) : SpreadsheetApp.getActiveSpreadsheet();
  if (!primary || readConfigMap_(primary).ENVIRONMENT === "TEST")
    throw Error("Production binding required");
  if (sheetCode === "GREEN") {
    const redCfg = readConfigMap_(primary);
    const greenId = extractSpreadsheetId_(redCfg["GREEN_SHEET_ID"]);
    if (!greenId)
      throw new Error("GREEN_SHEET_ID not configured in RED IT_Config");
    if (greenId === primary.getId()) throw Error("GREEN must be separate");
    const secondary = SpreadsheetApp.openById(greenId);
    if (readConfigMap_(secondary).ENVIRONMENT === "TEST")
      throw Error("Wrong GREEN binding");
    return secondary;
  }
  return primary;
}

function inCsv_(email, list) {
  return splitEmails_(list).some(
    (x) => x.toLowerCase() === email.toLowerCase(),
  );
}
