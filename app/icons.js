export const CHECK_PATH = "M4 12.5 9 17.5 20 6.5";
export const paths = {
  health: "M3 12h4l3-8 4 16 3-8h4",
  usage: "M5 19v-6m7 6V5m7 14V9",
  users:
    "M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 20v-1c0-6 14-6 14 0v1M16 5a3 3 0 0 1 0 6m2 3c3 1 4 3 4 6",
  filter: "M5 5h14l-5 7v6l-4 2v-8z",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  back: "M15 5l-7 7 7 7",
  archive: "M3 4h18v4H3zM5 8v12h14V8M10 12h4",
  add: "M12 4v16M4 12h16",
  close: "M6 6l12 12M18 6L6 18",
  done: CHECK_PATH,
  clock: "M12 3a9 9 0 1 0 .01 0M12 7v5l4 2",
  edit: "M4 20l1-5L17 3l4 4L9 19zM14 6l4 4",
  date: "M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M9 15l2 2 4-4",
  panel:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2",
  print: "M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1",
  select: CHECK_PATH,
  down: "M6 9l6 6 6-6",
  restore:"M1 4v6h6 M3.51 15a9 9 0 1 0 2.13-9.36L1 10",
  flag:"M4 22V4q4-2 8 0t8 0v11q-4 2-8 0t-8 0",
  audit:"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8",
  theme:"M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.6 1.6M18.4 18.4L20 20M4 20l1.6-1.6M18.4 5.6L20 4",
  refresh:"M23 4v6h-6 M20.49 15a9 9 0 1 1-2.12-9.36L23 10",
  logout:"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  remove: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  undo: "M9 5l-6 6 6 6M3 11h11q7 0 7 8",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M15.3 15.3 21 21",
  status: "M21 12a9 9 0 1 1-9-9M12 3v9h9a9 9 0 0 0-9-9",
  usageSwitch: "M8 6h8a6 6 0 1 1 0 12H8A6 6 0 1 1 8 6ZM18.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
  collapse: "M6 3l6 6 6-6M6 21l6-6 6 6",
  reset: "M3 4v6h6M3.8 10a8.5 8.5 0 1 1 1.5 7",
  notice: "M12 3a9 9 0 1 0 .01 0M12 11v5m0-9v.3",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  notify: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 2 4 0",
};

export function glyph(key,cls="",size=18){
  if(!Object.hasOwn(paths,key))return "";
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${key==="more"?3.5:key==="done"?2.2:1.9}"><path d="${paths[key]}"/></svg>`;
}
export const CHEVRON_SVG=glyph("down","combo-chevron",14);
export const GROUP_CHEVRON_SVG=glyph("down","",14);
export const ICONS={bell:glyph("notify"),check:glyph("done","check-icon"),edit:glyph("edit"),trash:glyph("remove"),flag:glyph("flag"),restore:glyph("restore")};
