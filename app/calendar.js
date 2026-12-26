import D from "./domain.js";

export function shortcuts(today, calendar = {}) {
  const off = new Set(calendar.off || []), work = new Set(calendar.work || []);
  const years = new Set(calendar.years || []);
  let day = today, first, count = 0, provisional = false;
  for (let n = 0; n < 370 && count < 3; n++) {
    day = D.add(day, 1);
    if (!work.has(day)) {
      if (!new Date(day).getUTCDay() || off.has(day)) continue;
      if (!years.has(day.slice(0, 4))) provisional = true;
    }
    if (++count === 1) first = day;
  }
  const d = new Date(today), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const last = new Date(Date.UTC(y, m + 2, 0)).getUTCDate();
  const month = new Date(Date.UTC(y, m + 1, Math.min(last, d.getUTCDate())));
  return { provisional, dates: [
    ["Tomorrow", D.add(today, 1)],
    ["Next working day", first],
    ["In 3 working days", count === 3 && day],
    ["Next week (Mon)", D.add(today, 8 - (d.getUTCDay() || 7))],
    ["Next month", month.toISOString().slice(0, 10)],
  ].filter(([, value]) => value) };
}

export function selection(visible, picked) {
  return new Set(visible.filter(r => !r.archived && picked.has(r.id)).map(r => r.id));
}
