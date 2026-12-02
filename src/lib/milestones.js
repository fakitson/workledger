// Hour stamps per subject, and for total study. Crossing one on save earns a toast.
const STEPS = [1, 5, 10, 25, 50, 100, 150, 200, 300, 500, 750, 1000];

export function milestonesFor(min) {
  const all = STEPS.map((h) => ({ min: h * 60, label: `${h}h`, done: min >= h * 60 }));
  const shown = all.filter((m, i) => m.done || i <= all.findIndex((x) => !x.done) + 1);
  return { all: shown, next: all.find((m) => !m.done) || null };
}

/** The highest stamp crossed by going from `before` to `after` minutes, or null. */
export function crossed(before, after) {
  let hit = null;
  for (const h of STEPS) if (before < h * 60 && after >= h * 60) hit = `${h}h`;
  return hit;
}
