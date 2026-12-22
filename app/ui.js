import { launch, closeAnimated } from "./transitions.js";
import { $, esc } from "./store.js";
import { motion } from "./interaction.js";
let timer;
export function toast(msg, undo) {
  clearTimeout(timer);
  const el = $("island"),
    text = $("islandText"),
    old = el.offsetWidth;
  text.textContent = msg;
  el.querySelector("button")?.remove();
  if (undo) {
    const b = document.createElement("button");
    b.textContent = "Undo";
    b.onclick = async () => {
      clearTimeout(timer);
      idle();
      try {
        await undo();
      } catch (e) {
        toast(e.message);
      }
    };
    el.append(b);
  }
  el.classList.add("expanded");
  function idle() {
    el.classList.remove("expanded");
    el.querySelector("button")?.remove();
    text.textContent = "Ready";
  }
  motion(el, [{ width: old + "px" }, { width: el.offsetWidth + "px" }], 270);
  motion(
    text,
    [
      { opacity: 0, transform: "translateY(4px)" },
      { opacity: 1, transform: "none" },
    ],
    175,
  );
  timer = setTimeout(idle, undo ? 5000 : 3000);
}
export function dialog(title, html, ok, submit) {
  const d = $("modal");
  d.innerHTML =
    '<form><div class="heading modal-header"><h3>' +
    esc(title) +
    '</h3><button type="button" class="icon-only" id="close" aria-label="Close">×</button></div>' +
    html +
    '<p role="alert"></p>' +
    (ok
      ? '<div class="end"><button type="button" id="cancel">Cancel</button><button class="primary" type="submit">' +
        esc(ok) +
        "</button></div>"
      : "") +
    "</form>";
  $("close").onclick = () => closeAnimated(d);
  if ($("cancel")) $("cancel").onclick = $("close").onclick;
  d.oncancel = (ev) => {
    ev.preventDefault();
    closeAnimated(d);
  };
  d.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    if (!submit) return;
    const b = e.target.querySelector("[type=submit]");
    b.disabled = true;
    try {
      if ((await submit(new FormData(e.target))) !== false && d.open)
        closeAnimated(d);
    } catch (err) {
      d.querySelector("[role=alert]").textContent = err.message;
    } finally {
      b.disabled = false;
    }
  };
  launch(d);
  let dirty = false;
  d.oninput = (e) => {
    dirty = true;
    e.target.removeAttribute("aria-invalid");
  };
  d.onclick = (e) => {
    if (e.target !== d || d.querySelector("[type=submit]:disabled")) return;
    const r = d.getBoundingClientRect();
    if (
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom
    )
      return;
    if (!dirty || confirm("Discard unsaved changes?")) closeAnimated(d);
  };
  d.querySelector("form").addEventListener(
    "invalid",
    (e) => {
      const el = e.target;
      el.setAttribute("aria-invalid", "true");
      if (el === d.querySelector(":invalid:not(form)"))
        motion(
          el,
          [
            { transform: "translateX(-4px)" },
            { transform: "translateX(4px)" },
            { transform: "none" },
          ],
          180,
        );
    },
    true,
  );
}
export function options(items, v) {
  return items
    .map(
      (x) =>
        "<option " +
        (String(v) === String(x) ? "selected" : "") +
        ">" +
        esc(x) +
        "</option>",
    )
    .join("");
}
export const input = (k, label, v = "", type = "text", attrs = "") =>
  "<label>" +
  esc(label) +
  '<input name="' +
  k +
  '" type="' +
  type +
  '" value="' +
  esc(v) +
  '" ' +
  attrs +
  "></label>";
export const check = (k, label, on) =>
  '<label class="check"><input type="checkbox" name="' +
  k +
  '" ' +
  (on ? "checked" : "") +
  ">" +
  esc(label) +
  "</label>";
export function table(headers, rows) {
  return (
    '<div class="scroll"><table><thead><tr>' +
    headers.map((x) => "<th>" + esc(x) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (r) =>
          "<tr>" + r.map((v) => "<td>" + esc(v) + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
