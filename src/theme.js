// Colours are CSS variables (defined in index.css) so night mode is a single switch.
const LIGHT = {
  paper: "#F6F8F7",
  paperDeep: "#E4E9E6",
  card: "#FFFFFF",
  rule: "#C6CFCA",
  ruleFaint: "#E0E6E2",
  ink: "#17201C",
  inkSoft: "#5B6761",
  stamp: "#2B4A7A",
  red: "#A62B21",
  gold: "#86660F",
  shadow: "#7C8882",
  ocean: "#D3E0E4",
  soil: "#CBB98F",
  forest: "#2F6B33",
};
const DARK = {
  paper: "#121715",
  paperDeep: "#26302C",
  card: "#1A211E",
  rule: "#3C4843",
  ruleFaint: "#29332F",
  ink: "#E9EEEB",
  inkSoft: "#9BA8A1",
  stamp: "#8FB0E3",
  red: "#E58A7F",
  gold: "#D9B860",
  shadow: "#7F9187",
  ocean: "#22343A",
  soil: "#5C5137",
  forest: "#7CC283",
};
const FILL_LIGHT = ["#E4E9E6", "#B9D0BA", "#87AD79", "#54844B", "#2A5A2E"];
const FILL_DARK = ["#26302C", "#2E4A33", "#3F6B45", "#5A9461", "#86C98C"];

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

export const FONT = "'Schibsted Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif";


export const label = { fontFamily: FONT, fontSize: 13, color: C.inkSoft };

export const input = {
  fontFamily: FONT,
  fontSize: 15,
  background: "transparent",
  border: "none",
  borderBottom: `1px solid ${C.rule}`,
  color: C.ink,
  padding: "7px 2px",
  width: "100%",
};

export const btn = (bg, fg) => ({
  fontFamily: FONT,
  fontSize: 14,
  fontWeight: 600,
  background: bg,
  color: fg,
  border: "none",
  padding: "10px 18px",
  cursor: "pointer",
});

export const ghostBtn = (fg = C.ink, border = C.rule) => ({ ...btn("transparent", fg), fontWeight: 500, border: `1px solid ${border}` });

export const linkBtn = { ...label, background: "none", border: "none", cursor: "pointer", color: C.stamp, padding: 0 };

export const h2 = { fontFamily: FONT, fontSize: 19, fontWeight: 600 };

export const big = { fontFamily: FONT, fontSize: 20, fontWeight: 600 };

export const note = { fontSize: 13, color: C.inkSoft };

export const section = { padding: "28px 20px 8px" };

export const card = { border: `1px solid ${C.ruleFaint}`, borderRadius: 12, background: C.card, padding: "16px 18px" };

export const toneColor = (tone) => (tone === "good" ? C.forest : tone === "bad" ? C.red : C.inkSoft);
