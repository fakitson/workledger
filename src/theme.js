// Colours are CSS variables (defined in index.css) so night mode is a single switch.
const LIGHT = {
  paper: "#E6ECE2",
  paperDeep: "#DBE3D6",
  card: "#EFF3EC",
  rule: "#A9BCA6",
  ruleFaint: "#C4D2C0",
  ink: "#18241F",
  inkSoft: "#5E6F65",
  stamp: "#2B4A7A",
  red: "#A62B21",
  gold: "#8A6D1F",
  shadow: "#6E7F74",
  ocean: "#C9D8DC",
  soil: "#CBB98F",
  forest: "#2F6B33",
};
const DARK = {
  paper: "#141B18",
  paperDeep: "#1C2521",
  card: "#1A2320",
  rule: "#3E4F47",
  ruleFaint: "#2C3A34",
  ink: "#E4EADF",
  inkSoft: "#9DAEA4",
  stamp: "#8FB0E3",
  red: "#E58A7F",
  gold: "#D9B860",
  shadow: "#7F9187",
  ocean: "#22343A",
  soil: "#5C5137",
  forest: "#7CC283",
};
const FILL_LIGHT = ["#DBE3D6", "#B6CBA9", "#87AD79", "#54844B", "#2A5A2E"];
const FILL_DARK = ["#1F2A25", "#2E4A33", "#3F6B45", "#5A9461", "#86C98C"];

const kebab = (k) => k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
const vars = (pal, fill) =>
  Object.entries(pal)
    .map(([k, v]) => `--${kebab(k)}:${v};`)
    .join("") + fill.map((v, i) => `--fill-${i}:${v};`).join("");

/** CSS that defines every colour for light, dark and "follow the system". */
export const THEME_CSS = `:root{${vars(LIGHT, FILL_LIGHT)}color-scheme:light}
:root[data-theme="dark"]{${vars(DARK, FILL_DARK)}color-scheme:dark}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${vars(DARK, FILL_DARK)}color-scheme:dark}}`;

export const C = {
  ...Object.fromEntries(Object.keys(LIGHT).map((k) => [k, `var(--${kebab(k)})`])),
  fill: FILL_LIGHT.map((_, i) => `var(--fill-${i})`),
};

/** True when the page is currently drawn dark. */
export const isDark = () =>
  typeof document !== "undefined" &&
  (document.documentElement.dataset.theme === "dark" ||
    (document.documentElement.dataset.theme !== "light" && window.matchMedia?.("(prefers-color-scheme: dark)").matches));

/** Subject colours are picked for paper; lift them a little at night so they stay readable. */
export function nightColor(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c) => Math.round(c + (255 - c) * 0.45);
  const r = mix(n >> 16),
    g = mix((n >> 8) & 255),
    b = mix(n & 255);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

export const MONO = "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, monospace";
export const DISP = "'Oswald', 'Arial Narrow', Impact, sans-serif";

export const label = { fontFamily: DISP, fontSize: 11, letterSpacing: "0.18em", textTransform: "uppercase", color: C.inkSoft };

export const input = {
  fontFamily: MONO,
  fontSize: 13,
  background: "transparent",
  border: "none",
  borderBottom: `1px solid ${C.rule}`,
  color: C.ink,
  padding: "6px 2px",
  width: "100%",
  outline: "none",
};

export const btn = (bg, fg) => ({
  fontFamily: DISP,
  fontSize: 12,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
  background: bg,
  color: fg,
  border: "none",
  padding: "10px 18px",
  cursor: "pointer",
});

export const ghostBtn = (fg = C.stamp, border = C.rule) => ({ ...btn("transparent", fg), border: `1px solid ${border}` });

export const linkBtn = { ...label, background: "none", border: "none", cursor: "pointer", color: C.stamp, padding: 0 };

export const h2 = { fontFamily: DISP, fontSize: 18, fontWeight: 600, letterSpacing: "0.1em" };

export const big = { fontFamily: DISP, fontSize: 20, fontWeight: 600 };

export const note = { fontSize: 11, color: C.inkSoft };

export const section = { padding: "22px 20px 8px" };

export const card = { border: `1.5px solid ${C.ink}`, background: C.card, padding: "14px 16px" };

export const toneColor = (tone) => (tone === "good" ? C.forest : tone === "bad" ? C.red : C.stamp);
