import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { STARTER_SUBJECTS } from "../src/lib/subjects.js";

const KEY = "worklog:v1";

/* Date helpers mirroring the app (local time, Monday week start). */
const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
// Monday that starts the week containing `d`, minus `weeksBack` weeks.
const mondayOf = (d, weeksBack = 0) => addDays(d, -((d.getDay() + 6) % 7) - 7 * weeksBack);

const entry = (over = {}) => ({
  id: crypto.randomUUID(),
  date: dayKey(new Date()),
  minutes: 60,
  project: "Seeded",
  output: "seeded work",
  evidence: "https://example.com/evidence",
  mult: 1,
  mode: "normal",
  pauseCount: 0,
  started: "09:00",
  ...(over.project ? {} : { subject: "statistics" }),
  ...over,
});

/** An empty ledger that already has the starter subjects (skips onboarding). */
const fresh = (page) =>
  seed(page, { entries: [], settings: { name: "", rate: 25, currency: "EUR", dailyGoal: 4, weeklyGoal: 20, subjects: STARTER_SUBJECTS }, running: null, lastProject: "", world: [] });

/** Seed app state; the guard keeps reloads from clobbering in-test updates. */
async function seed(page, state) {
  await page.addInitScript(
    ([key, json]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, json);
    },
    [KEY, JSON.stringify(state)]
  );
}

test("start, pause, resume, stop a block; accidental-start guard; file with evidence", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByLabel("Topic").fill("Prod migration");
  await page.getByRole("button", { name: "Start", exact: true }).click();

  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(page.getByTestId("running-subject")).toContainText("Statistics");

  // pause freezes the clock
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();

  // resume
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Paused", { exact: true })).toHaveCount(0);

  // stop after <5 min -> accidental-start guard
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByText("Under 5 minutes. Accidental start?")).toBeVisible();
  await page.getByRole("button", { name: "It's real, keep it" }).click();

  // file it with evidence
  await expect(page.getByTestId("draft-headline")).toContainText("of Statistics");
  await page.getByRole("button", { name: "Add a note or change details" }).click();
  await page.getByPlaceholder("anything worth remembering, a word is fine").fill("Tested the timer");
  await page.getByPlaceholder("a link, or 'Notebook'").fill("https://example.com/pr/1");
  await page.getByRole("button", { name: "Save block" }).click();

  await expect(page.getByText("Tested the timer")).toBeVisible();
  await expect(page.getByText("Proof ↗").first()).toBeVisible();
});

test("paused timer survives closing the app (reload) in paused state with frozen clock", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByLabel("Topic").fill("Persistence check");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.waitForTimeout(2000);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  const frozen = await page.getByText(/^\d{2}:\d{2}:\d{2}$/).textContent();

  await page.reload();

  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect(page.getByText(/^\d{2}:\d{2}:\d{2}$/)).toHaveText(frozen);
  // still resumable after reload
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Paused", { exact: true })).toHaveCount(0);
});

test("running (unpaused) timer survives reload and keeps counting", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByLabel("Topic").fill("Running reload");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  const t1 = await page.getByText(/^\d{2}:\d{2}:\d{2}$/).textContent();
  await page.waitForTimeout(1500);
  const t2 = await page.getByText(/^\d{2}:\d{2}:\d{2}$/).textContent();
  expect(t2 > t1).toBeTruthy();
});

test("plant a tree: deducts wallet money and persists across reload", async ({ page }) => {
  // 300 verified minutes at €25/h = €125 in the wallet; a plot costs €50.
  await seed(page, {
    entries: [entry({ minutes: 300, project: "Forest fund", output: "earned the wallet" })],
    settings: { name: "", rate: 25, currency: "EUR" },
    running: null,
    lastProject: "",
    world: [],
  });
  await page.goto("/#/world");

  await expect(page.getByText("€125.00").first()).toBeVisible();
  await expect(page.getByText(/planted 0\//)).toBeVisible();

  await page.locator("button.plot").first().click();
  await expect(page.getByText(/Planted in /)).toBeVisible();
  await expect(page.getByText(/planted 1\//)).toBeVisible();
  await expect(page.getByText("€75.00").first()).toBeVisible(); // 125 - 50

  await page.reload();
  await expect(page.getByText(/planted 1\//)).toBeVisible();
  await expect(page.getByText("€75.00").first()).toBeVisible();
});

test("cannot plant with an empty wallet", async ({ page }) => {
  await page.goto("/#/world");
  await page.locator("button.plot").first().click();
  await expect(page.getByText(/Not enough in the wallet/)).toBeVisible();
  await expect(page.getByText(/planted 0\//)).toBeVisible();
});

test("edit an entry: reflection and rating save and persist", async ({ page }) => {
  await seed(page, {
    entries: [entry({ project: "Editable", output: "the entry to edit" })],
    settings: { name: "", rate: 25, currency: "EUR" },
    running: null,
    lastProject: "",
    world: [],
  });
  await page.goto("/");

  await page.getByText("the entry to edit").click();
  await expect(page.getByText("Session satisfaction")).toBeVisible();
  await page.locator("textarea").fill("Deep work went well; ship earlier next time.");
  await page.getByRole("button", { name: "8", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByText("8/10")).toBeVisible();
  await expect(page.getByText(/Deep work went well/)).toBeVisible();

  await page.reload();
  await expect(page.getByText("8/10")).toBeVisible();
  await expect(page.getByText(/Deep work went well/)).toBeVisible();
});

test("bank statement groups Mon-Sun and export markdown has correct structure", async ({ page }) => {
  const now = new Date();
  const wMonday = mondayOf(now, 2); // Monday two weeks back
  const wSunday = addDays(wMonday, 6); // Sunday, same week
  const nextMonday = addDays(wMonday, 7); // next week's Monday
  await seed(page, {
    entries: [
      entry({ date: dayKey(wMonday), minutes: 60, project: "WeekA", output: "monday work" }),
      entry({ date: dayKey(wSunday), minutes: 45, project: "WeekA", output: "sunday work" }),
      entry({ date: dayKey(nextMonday), minutes: 30, project: "WeekB", output: "next week work" }),
      entry({ date: dayKey(wSunday), minutes: 25, project: "WeekA", output: "unverified work", evidence: "" }),
    ],
    settings: { name: "Tester", rate: 25, currency: "EUR" },
    running: null,
    lastProject: "",
    world: [],
  });
  await page.goto("/#/ledger");

  // Monday-start and Sunday-end land in the SAME week row; next Monday starts a new one.
  const weekRows = page.getByRole("button", { name: /Week of/ });
  await expect(weekRows).toHaveCount(2);

  // Verified week total for week A: 60 + 45 = 1h 45m (unverified 25m excluded)
  await weekRows.last().click();
  await expect(page.getByText("1h 45m").first()).toBeVisible();
  await expect(page.getByText("monday work")).toBeVisible();
  await expect(page.getByText("sunday work")).toBeVisible();
  await expect(page.getByText(/unverified today: 25m/)).toBeVisible();

  // Export and verify markdown structure
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export statement" }).click();
  const download = await downloadPromise;
  const md = fs.readFileSync(await download.path(), "utf-8");

  expect(md).toContain("# WORK STATEMENT — Tester");
  // Week headers keyed by the Monday, verified totals minute-exact
  expect(md).toContain(`## Week of ${dayKey(wMonday)} — 1h 45m verified`);
  expect(md).toContain(`## Week of ${dayKey(nextMonday)} — 0h 30m verified`);
  // Day lines under the right week header, in ascending order
  const weekAIdx = md.indexOf(`## Week of ${dayKey(wMonday)}`);
  const weekBIdx = md.indexOf(`## Week of ${dayKey(nextMonday)}`);
  const satIdx = md.indexOf(`**${dayKey(wSunday)}**`);
  expect(weekAIdx).toBeGreaterThan(-1);
  expect(satIdx).toBeGreaterThan(weekAIdx);
  expect(satIdx).toBeLessThan(weekBIdx);
  // Entry lines: minute formatting + evidence link + unverified marker
  expect(md).toContain("- `0h 45m` **WeekA** — sunday work · [evidence](https://example.com/evidence)");
  expect(md).toContain("- `0h 25m` **WeekA** — unverified work · _unverified_");
  expect(md).toContain("- `1h 00m` **WeekA** — monday work");
});

test("export includes reflection and rating", async ({ page }) => {
  await seed(page, {
    entries: [
      entry({
        project: "Rated",
        output: "rated work",
        reflection: "Solid session.",
        rating: 9,
      }),
    ],
    settings: { name: "", rate: 25, currency: "EUR" },
    running: null,
    lastProject: "",
    world: [],
  });
  await page.goto("/#/ledger");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export statement" }).click();
  const md = fs.readFileSync(await (await downloadPromise).path(), "utf-8");
  expect(md).toContain("**Rated** — rated work · [evidence](https://example.com/evidence) · 9/10");
  expect(md).toContain("  - _Solid session._");
});

test("grid cells carry hover tooltips (title) and aria labels", async ({ page }) => {
  await page.goto("/#/ledger");
  const cell = page.locator("button.cell").first();
  await expect(cell).toHaveAttribute("title", /—/);
  await expect(cell).toHaveAttribute("aria-label", /\d{4}-\d{2}-\d{2}: .* hours/);
  const count = await page.locator("button.cell").count();
  expect(count).toBe(26 * 7);
});

test("sprint given up early is filed as given up", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByLabel("Topic").fill("Focus test");
  await page.getByRole("button", { name: "Sprint 50 min" }).click();
  await expect(page.getByText("Sprint · 50 min", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Give up sprint" }).click();
  await page.getByRole("button", { name: "It's real, keep it" }).click();
  await expect(page.getByText("Sprint given up")).toBeVisible();
});

/* ---------- pages, insights and the bug fixes ---------- */

const baseState = (entries, settings = {}) => ({
  entries,
  settings: { name: "", rate: 25, currency: "EUR", dailyGoal: 4, weeklyGoal: 20, ...settings },
  running: null,
  lastProject: "",
  world: [],
});

test("Today shows today, month and year study totals and links into insights", async ({ page }) => {
  const now = new Date();
  await seed(
    page,
    baseState([
      entry({ minutes: 90, mode: "focus", mult: 1.5 }),
      entry({ minutes: 30 }),
      entry({ subject: "kickoff", minutes: 45 }),
      entry({ date: `${now.getFullYear() - 1}-06-15`, minutes: 600 }),
    ])
  );
  await page.goto("/");
  const totals = page.getByTestId("frames").getByRole("button");
  await expect(totals.nth(0)).toContainText("Today");
  await expect(totals.nth(0)).toContainText("2h");
  await expect(totals.nth(1)).toContainText(now.toLocaleDateString(undefined, { month: "long" }));
  await expect(totals.nth(1)).toContainText("2h");
  // the year starts from zero on 1 January
  await expect(totals.nth(2)).toContainText(String(now.getFullYear()));
  await expect(totals.nth(2)).toContainText(/2h(?! \d)/);
  // other work is named but never counted
  await expect(page.getByTestId("other-work")).toContainText("Kickoff Ventures 45m");
  await expect(page.getByTestId("week-done")).toHaveText("2h");

  await totals.nth(1).click();
  await expect(page).toHaveURL(/#\/insights\/month\//);
  await expect(page.getByTestId("stat-worked")).toContainText("2h");
  await expect(page.getByTestId("stat-focus")).toContainText("1h 30m");
  await expect(page.getByTestId("stat-focus")).toContainText("75% of your time");
});

test("insights: switch periods and step back to the previous month", async ({ page }) => {
  const now = new Date();
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 3, 12);
  await seed(page, baseState([entry({ minutes: 45 }), entry({ date: dayKey(prevMonth), minutes: 200, project: "Older", subject: "statistics" })]));
  await page.goto("/#/insights");

  await page.getByRole("tab", { name: "Month" }).click();
  const monthName = now.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  await expect(page.getByTestId("period-label")).toHaveText(monthName);
  await expect(page.getByText("in progress")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next period" })).toBeDisabled();

  await page.getByRole("button", { name: "Previous period" }).click();
  const prevName = prevMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  await expect(page.getByTestId("period-label")).toHaveText(prevName);
  await expect(page.getByTestId("stat-worked")).toContainText("3h 20m");
  await expect(page.getByText("Older", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "This month", exact: true }).click();
  await expect(page.getByTestId("period-label")).toHaveText(monthName);

  await page.getByRole("tab", { name: "Year" }).click();
  await expect(page.getByTestId("period-label")).toHaveText(String(now.getFullYear()));
});

test("insights: the honest read calls out missing focus and unverified time", async ({ page }) => {
  await seed(page, baseState([entry({ minutes: 60 }), entry({ minutes: 60, evidence: "" })]));
  await page.goto(`/#/insights/day/${dayKey(new Date())}`);
  const read = page.getByTestId("honest-read");
  await expect(read).toContainText("No sprints");
  await expect(read).toContainText("1h (50%) has no proof noted");
  // the day view lists that day's blocks
  await expect(page.getByText("seeded work")).toHaveCount(2);
});

test("clicking a day in the record grid opens it right under the grid", async ({ page }) => {
  const y = addDays(new Date(), -1);
  await seed(page, baseState([entry({ date: dayKey(y), output: "yesterday's block" })]));
  await page.goto("/#/ledger");
  await page.locator(`button.cell[aria-label^="${dayKey(y)}"]`).click();
  const detail = page.getByTestId("day-detail");
  await expect(detail).toBeInViewport();
  await expect(detail.getByText("yesterday's block")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`#/ledger/${dayKey(y)}$`));
});

test("personal bests in insights open the matching day", async ({ page }) => {
  const d = addDays(new Date(), -3);
  await seed(page, baseState([entry({ date: dayKey(d), minutes: 300 })]));
  await page.goto("/#/insights");
  await page.getByRole("button", { name: /Best day/ }).click();
  await expect(page).toHaveURL(new RegExp(`#/insights/day/${dayKey(d)}$`));
  await expect(page.getByTestId("stat-worked")).toContainText("5h");
});

test("saving an entry with a cleared date is refused instead of corrupting it", async ({ page }) => {
  await seed(page, baseState([entry({ output: "keep my date" })]));
  await page.goto("/");
  await page.getByText("keep my date").click();
  await page.locator('input[type="date"]').fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Pick a valid date/)).toBeVisible();
  const dates = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).entries.map((e) => e.date), KEY);
  expect(dates).toEqual([dayKey(new Date())]);
});

test("logging a past block asks for a subject but not for a note", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Log past block" }).click();
  await page.locator("#draft input").nth(3).fill("Manual project");
  await page.getByRole("button", { name: "Save block" }).click();
  await expect(page.getByText("Pick a subject.")).toBeVisible();
  await page.locator("#draft").getByTestId("pick-data-analytics").click();

  await page.getByPlaceholder("anything worth remembering, a word is fine").fill("Wrote the report");
  await page.locator('#draft input[type="time"]').fill("14:30");
  await page.getByRole("button", { name: "Save block" }).click();
  await expect(page.getByText("Wrote the report")).toBeVisible();
  const e = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).entries[0], KEY);
  expect(e.started).toBe("14:30");
  expect(e.subject).toBe("data-analytics");
  expect(new Date(e.startedAt).getHours()).toBe(14);
});

test("a running clock shows in the nav on other pages", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByLabel("Topic").fill("Background run");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("link", { name: "Insights" }).click();
  await expect(page.getByTestId("running-pill")).toContainText("Statistics");
  await page.getByTestId("running-pill").click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
});

test("changing the weekly goal changes what is left", async ({ page }) => {
  await seed(page, baseState([entry({ minutes: 150 })]));
  await page.goto("/");
  await expect(page.getByTestId("week-target")).toHaveText("of 20h");
  await expect(page.getByTestId("week-left")).toHaveText("17h 30m to go");
  await page.getByTestId("pace-edit").click();
  await page.getByTestId("pace-weekly").fill("2");
  await expect(page.getByTestId("week-status")).toHaveText("Goal reached");
  await page.getByTestId("pace-weekly").fill("5");
  await expect(page.getByTestId("week-left")).toHaveText("2h 30m to go");
});

test("an old start date left in the plan hides nothing and is dropped on the next change", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 23, 18));
  const seedEntries = [entry({ date: "2026-12-23", minutes: 45 }), entry({ date: "2026-12-02", minutes: 60 }), entry({ date: "2026-10-09", minutes: 120 })];
  await seed(page, baseState(seedEntries, { plan: { startDate: "2026-12-23" } }));
  await page.goto("/");
  const totals = page.getByTestId("frames").getByRole("button");
  await expect(totals.nth(0)).toContainText("45m");
  await expect(totals.nth(1)).toContainText("1h 45m");
  await expect(totals.nth(2)).toContainText("3h 45m");
  await page.getByTestId("pace-edit").click();
  await page.getByTestId("pace-weekly").fill("15");
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  expect(saved.entries).toHaveLength(3);
  expect(saved.settings.plan.startDate).toBeUndefined();
});

test("on 1 January the year total starts again from zero", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 1, 10));
  await seed(page, baseState([entry({ date: "2026-12-30", minutes: 120 })], {}));
  await page.goto("/");
  const totals = page.getByTestId("frames").getByRole("button");
  await expect(totals.nth(1)).toContainText("0m");
  await expect(totals.nth(2)).toContainText("2027");
  await expect(totals.nth(2)).toContainText("0m");
  await expect(page.getByTestId("week-done")).toHaveText("2h"); // the week runs across New Year
});

/* ---------- backup & restore ---------- */

// Exactly what the pre-insights version kept in localStorage.
const oldVersionState = () => ({
  entries: [
    entry({ id: "old-1", date: dayKey(addDays(new Date(), -2)), minutes: 120, project: "OldProj", output: "old focus", mode: "focus", mult: 1.5, started: "09:15 AM" }),
    entry({ id: "old-2", date: dayKey(addDays(new Date(), -1)), minutes: 45, project: "OldProj", output: "old unverified", evidence: "" }),
  ],
  settings: { name: "Datallain", rate: 30, currency: "EUR" },
  running: null,
  lastProject: "OldProj",
  world: [900],
  savedAt: Date.now(),
});

test("restore pasted data copied from another address's browser storage", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await expect(page.getByTestId("empty-hint")).toBeVisible();
  await page.getByRole("button", { name: "Restore my history" }).click();
  await expect(page).toHaveURL(/#\/ledger\/backup$/);

  // copy(localStorage.getItem(...)) yields the raw JSON string
  await page.getByLabel("Backup data").fill(JSON.stringify(oldVersionState()));
  await expect(page.getByTestId("backup")).toContainText("Found 2 blocks · 2h 45m");
  await page.getByRole("button", { name: "Restore these blocks" }).click();
  await expect(page.getByText("Restored 2 blocks and 1 forest plot.")).toBeVisible();

  // settings come across into a fresh ledger; focus multiplier survives: 120min × 1.5 at €30/h = €90
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Datallain");
  await page.reload();
  await page.goto("/#/ledger");
  await expect(page.getByRole("button", { name: /Download backup \(2 blocks\)/ })).toBeVisible();

  // restoring the same thing again adds nothing
  await page.goto("/#/ledger/backup");
  await page.getByLabel("Backup data").fill(JSON.stringify(JSON.stringify(oldVersionState()))); // double-quoted paste
  await page.getByRole("button", { name: "Restore these blocks" }).click();
  await expect(page.getByText("Restored 0 blocks (2 already here, skipped).")).toBeVisible();
});

test("restore never overwrites existing blocks or settings", async ({ page }) => {
  await seed(page, baseState([entry({ output: "already here" })], { name: "Current", rate: 40 }));
  await page.goto("/#/ledger/backup");
  await page.getByLabel("Backup data").fill(JSON.stringify(oldVersionState()));
  await page.getByRole("button", { name: "Restore these blocks" }).click();
  await expect(page.getByText(/Restored 2 blocks/)).toBeVisible();
  const s = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  expect(s.entries.map((e) => e.output).sort()).toEqual(["already here", "old focus", "old unverified"]);
  expect(s.settings.name).toBe("Current");
  expect(s.settings.rate).toBe(40);
});

test("download a backup, then restore it and a statement file in a fresh browser", async ({ page, browser }) => {
  await seed(page, baseState([entry({ output: "backed up", reflection: "note to self", rating: 7 }), entry({ output: "second", evidence: "" })]));
  await page.goto("/#/ledger");

  const dl1 = page.waitForEvent("download");
  await page.getByRole("button", { name: /Download backup \(2 blocks\)/ }).click();
  const backupPath = await (await dl1).path();
  const backup = JSON.parse(fs.readFileSync(backupPath, "utf-8"));
  expect(backup.app).toBe("workledger");
  expect(backup.entries).toHaveLength(2);

  const dl2 = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export statement" }).click();
  const mdPath = await (await dl2).path();

  // fresh context = a different browser with empty storage
  const ctx = await browser.newContext();
  const fresh = await ctx.newPage();
  await fresh.goto("/#/ledger/backup");
  await fresh.locator('#backup input[type="file"]').setInputFiles({ name: "statement.md", mimeType: "text/markdown", buffer: fs.readFileSync(mdPath) });
  await expect(fresh.getByTestId("backup")).toContainText("Found 2 blocks");
  await expect(fresh.getByTestId("backup")).toContainText("From a statement file");
  await fresh.getByRole("button", { name: "Restore these blocks" }).click();
  const restored = await fresh.evaluate((k) => JSON.parse(localStorage.getItem(k)).entries, KEY);
  const b = restored.find((e) => e.output === "backed up");
  expect(b.reflection).toBe("note to self");
  expect(b.rating).toBe(7);
  expect(b.evidence).toBe("https://example.com/evidence");
  expect(restored.find((e) => e.output === "second").evidence).toBe("");

  // the JSON backup on top adds nothing new (same content)
  await fresh.locator('#backup input[type="file"]').setInputFiles(backupPath);
  await fresh.getByRole("button", { name: "Restore these blocks" }).click();
  await expect(fresh.getByText("Restored 0 blocks (2 already here, skipped).")).toBeVisible();
  await ctx.close();
});

test("restore rejects junk with a clear message", async ({ page }) => {
  await page.goto("/#/ledger/backup");
  await page.getByLabel("Backup data").fill("hello this is not data");
  await expect(page.getByText(/doesn't look like Work Ledger data/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore these blocks" })).toHaveCount(0);
});

test("backup reminder appears until you download a backup; version stamp is shown", async ({ page }) => {
  await seed(page, baseState([entry()]));
  await page.goto("/");
  await expect(page.getByTestId("version")).toContainText(/version \w+, built/);
  const reminder = page.getByTestId("backup-reminder");
  await expect(reminder).toContainText("No backup yet.");
  const dl = page.waitForEvent("download");
  await reminder.getByRole("button", { name: "Download backup" }).click();
  expect((await dl).suggestedFilename()).toMatch(/^workledger-backup-.*\.json$/);
  await expect(reminder).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);
});

/* ---------- subjects: study vs other focus ---------- */

test("old entries get a subject from their topic, and the migration is saved", async ({ page }) => {
  await seed(
    page,
    baseState([
      entry({ project: "Week 1, T1 STATISTICS", minutes: 60 }),
      entry({ project: "Week 4 stats videos", minutes: 15 }),
      entry({ project: "Monday Lecture Data Analytics Data Visualization", minutes: 40 }),
      entry({ project: "org. behaviour", minutes: 20 }),
      entry({ project: "Kickoff Ventures pitch", minutes: 30 }),
      entry({ project: "Italian embassy forms", minutes: 25 }),
    ])
  );
  await page.goto("/");
  const subjects = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).entries.map((e) => e.subject), KEY);
  expect(subjects).toEqual(["statistics", "statistics", "data-analytics", "org-behaviour", "kickoff", "embassy"]);

  const week = page.getByTestId("week-goal");
  await expect(page.getByTestId("week-done")).toHaveText("2h 15m");
  await expect(week.getByTestId("subject-total-statistics")).toContainText("1h 15m");
  await expect(week.getByTestId("subject-total-data-analytics")).toContainText("40m");
  await expect(week.getByTestId("subject-total-org-behaviour")).toContainText("20m");
  await expect(page.getByTestId("other-work")).toContainText("Kickoff Ventures 30m, Italian Embassy 25m");
});

test("number keys pick a subject; the block files under it", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start", exact: true })).toBeDisabled();
  await page.keyboard.press("2");
  await expect(page.getByTestId("pick-data-analytics")).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByTestId("running-subject")).toContainText("Data Analytics");
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: "It's real, keep it" }).click();
  // one tap on a face saves the block
  await page.getByTestId("close-mood-4").click();
  await expect(page.locator("#draft")).toHaveCount(0);
  const e = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).entries[0], KEY);
  expect(e.subject).toBe("data-analytics");
  expect(e.project).toBe("Data Analytics");
  expect(e.mood).toBe(4);
  expect(e.verified).toBe(true);
});

test("an entry's subject can be changed from the list", async ({ page }) => {
  await seed(page, baseState([entry({ project: "ANS Week2", output: "move me" })]));
  await page.goto("/");
  await page.getByText("move me").click();
  await page.getByTestId("entry").getByTestId("pick-org-behaviour").click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("week-goal").getByTestId("subject-total-org-behaviour")).toContainText("1h");
});

test("add a new subject in settings and it appears in the picker", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByPlaceholder("e.g. Finance 101").fill("Corporate Finance");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("pick-corporate-finance")).toBeVisible();
  await page.getByTestId("subject-row-embassy").getByRole("button", { name: "Archive" }).click();
  await expect(page.getByTestId("pick-embassy")).toHaveCount(0);
});

/* ---------- onboarding, quick subjects, reviews, plan ---------- */

test("a brand-new ledger asks for your courses, then the picker shows them", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("onboarding")).toBeVisible();
  await page.getByTestId("onboard-course").fill("Linear Algebra");
  await page.keyboard.press("Enter");
  await page.getByTestId("onboard-course").fill("History");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "+ Side project" }).click();
  await page.getByTestId("onboard-done").click();
  await expect(page.getByTestId("onboarding")).toHaveCount(0);
  await expect(page.getByTestId("pick-linear-algebra")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("pick-history")).toBeVisible();
  await expect(page.getByTestId("pick-side-project")).toBeVisible();
  await expect(page.getByTestId("pick-statistics")).toHaveCount(0);
  const subs = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).settings.subjects.map((x) => x.id), KEY);
  expect(subs).toEqual(["linear-algebra", "history", "other-study", "side-project", "other-focus"]);
});

test("add and archive focus categories right in the picker", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("edit-subjects").click();
  await page.getByTestId("add-subject-focus").click();
  await page.getByTestId("new-subject-focus").fill("Visa paperwork");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("pick-visa-paperwork")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("pick-embassy").click();
  await page.getByTestId("edit-subjects").click();
  await expect(page.getByTestId("pick-embassy")).toHaveCount(0);
  await expect(page.getByTestId("pick-kickoff")).toBeVisible();
});

test("daily review: four taps file the day", async ({ page }) => {
  await seed(page, baseState([entry({ project: "Week 4 stats videos", minutes: 80 })]));
  await page.goto("/#/review");
  await expect(page.getByTestId("review-daily")).toBeVisible();
  await page.getByTestId("mood-4").click();
  // each tap moves to the next card
  await page.getByTestId("energy-charged").click();
  await page.getByTestId("mvp-statistics").click();
  await page.getByTestId("tomorrow-data-analytics").click();
  await page.getByRole("button", { name: "File the day ✓" }).click(); // the word is optional
  await expect(page.getByTestId("review-stamp")).toBeVisible();
  const r = await page.evaluate((k) => Object.values(JSON.parse(localStorage.getItem(k)).settings.reviews.daily)[0], KEY);
  expect(r.mood).toBe(4);
  expect(r.tomorrow).toBe("data-analytics");
});

test("plan: the note and an exam show on Today", async ({ page }) => {
  const soon = dayKey(addDays(new Date(), 3));
  await seed(page, baseState([entry({ minutes: 60 })], { plan: { deadlines: [{ title: "Stats midterm", subject: "statistics", date: soon, kind: "exam" }], note: { text: "Two sprints on past papers." } } }));
  await page.goto("/");
  await expect(page.getByTestId("plan-note")).toContainText("Two sprints on past papers.");
  await expect(page.getByTestId("exams")).toContainText("Stats midterm");
});

const EXAMS = [
  { id: "x-da", title: "EXAM Data Analytics", kind: "other", subject: "data-analytics", date: "2027-01-18", hours: 25, hoursFrom: "2026-12-23" },
  { id: "x-ob", title: "EXAM OB", kind: "other", subject: "org-behaviour", date: "2027-01-19", hours: 15, hoursFrom: "2026-12-23" },
  { id: "x-st", title: "EXAM Statistics", kind: "other", subject: "statistics", date: "2027-01-29", hours: 50, hoursFrom: "2026-12-23" },
];
const share = async (page, id) => {
  const m = / of (?:(\d+)h)? ?(?:(\d+)m)?/.exec(await page.getByTestId("week-goal").getByTestId(`subject-total-${id}`).innerText());
  return Number(m[1] || 0) * 60 + Number(m[2] || 0);
};

test("the week is shared between subjects by exam, with nothing to set", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 23, 18));
  // an old hand-set target changes nothing
  await seed(page, baseState([entry({ date: "2026-12-23", minutes: 88, subject: "data-analytics" })], { plan: { deadlines: EXAMS, targets: { "org-behaviour": 9 } } }));
  await page.goto("/");
  const [da, ob, st] = [await share(page, "data-analytics"), await share(page, "org-behaviour"), await share(page, "statistics")];
  expect(da + ob + st).toBe(20 * 60);
  expect(da).toBeGreaterThan(st);
  expect(st).toBeGreaterThan(ob);
  await expect(page.getByTestId("subject-total-data-analytics").first()).toContainText("1h 28m of");
  await expect(page.locator('[data-testid^="target-"], [data-testid="targets-toggle"]')).toHaveCount(0);
});

test("logged hours lower a subject's share the next week, and a passed exam drops out", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 29, 18));
  const plan = { deadlines: EXAMS };
  await seed(page, baseState([entry({ date: "2026-12-24", minutes: 20 * 60, subject: "data-analytics" })], { plan }));
  await page.goto("/");
  expect(await share(page, "data-analytics")).toBeLessThan(await share(page, "org-behaviour"));
  await page.clock.setFixedTime(new Date(2027, 0, 25, 10));
  await page.reload();
  await expect(page.getByTestId("week-subjects").getByRole("button")).toHaveCount(1);
  await expect(page.getByTestId("week-subjects")).toContainText("Statistics");
});

test("without exams the week is shared evenly between recent study subjects", async ({ page }) => {
  await seed(page, baseState([entry({ minutes: 30 }), entry({ minutes: 30, subject: "data-analytics" }), entry({ minutes: 30, subject: "kickoff" })]));
  await page.goto("/");
  expect(await share(page, "statistics")).toBe(600);
  expect(await share(page, "data-analytics")).toBe(600);
  await expect(page.getByTestId("week-subjects").getByRole("button")).toHaveCount(2);
});

test("one-tap save shows a toast that can undo it", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: "It's real, keep it" }).click();
  await page.getByTestId("close-mood-5").click();
  await expect(page.getByTestId("toast")).toContainText("Saved 1m of Statistics");
  let n = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).entries.length, KEY);
  expect(n).toBe(1);
  await page.getByTestId("toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("draft-headline")).toContainText("of Statistics");
  n = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).entries.length, KEY);
  expect(n).toBe(0);
});

test("the app is installable: manifest and icons are served", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const m = await (await request.get(href)).json();
  expect(m.display).toBe("standalone");
  for (const icon of m.icons) expect((await request.get(icon.src)).ok()).toBeTruthy();
});

/* ---------- round 4: subject pages, stamps, backdating ---------- */

test("tapping a subject total opens its page", async ({ page }) => {
  await seed(page, baseState([entry({ project: "Week 1 STATISTICS", minutes: 90 }), entry({ project: "Week 2 stats", minutes: 30, date: dayKey(addDays(new Date(), -8)) })]));
  await page.goto("/");
  await page.getByTestId("week-goal").getByTestId("subject-total-statistics").click();
  await expect(page).toHaveURL(/#\/subject\/statistics$/);
  await expect(page.getByTestId("subject-all")).toHaveText("2h");
  await expect(page.getByTestId("subject-page")).toContainText("★ 1h");
  await expect(page.getByTestId("subject-page")).toContainText("Week 2 stats");
});

test("crossing an hour stamp says so", async ({ page }) => {
  await seed(page, baseState([entry({ project: "Week 1 STATISTICS", minutes: 59, date: dayKey(addDays(new Date(), -1)) })]));
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByRole("button", { name: "It's real, keep it" }).click();
  await page.getByTestId("close-mood-3").click();
  await expect(page.getByTestId("toast")).toContainText("★ 1h of Statistics reached!");
});

test("forgot to start: +15′ moves the clock back", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByTestId("backdate-15").click();
  await expect(page.getByText(/^00:15:0\d$/)).toBeVisible();
});

test("insights columns are coloured by subject", async ({ page }) => {
  await seed(page, baseState([entry({ project: "Week 1 STATISTICS" }), entry({ project: "Data Analytics lab" })]));
  await page.goto(`/#/insights/week/${dayKey(new Date())}`);
  const legend = page.getByText("Data Analytics", { exact: true });
  await expect(legend.first()).toBeVisible();
});

test("night mode toggle switches the palette and sticks after reload", async ({ page }) => {
  await fresh(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const day = await bg();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByTestId("theme-toggle").click(); // auto -> night
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await bg()).not.toBe(day);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("keyboard: pick, start, pause, end, rate", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("1");
  await expect(page.getByTestId("pick-statistics")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("s");
  await expect(page.getByTestId("running-pill")).toBeVisible();
  await page.keyboard.press(" ");
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.keyboard.press("e");
  await expect(page.getByText("This block is", { exact: false })).toBeVisible(); // under-5-min guard
  await page.getByRole("button", { name: "It's real, keep it" }).click();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("4");
  await expect(page.getByTestId("toast")).toBeVisible();
  await expect(page.getByTestId("entry")).toHaveCount(1);
});

test("a run of focus days shows a streak", async ({ page }) => {
  const d = (n) => dayKey(new Date(Date.now() - n * 86400000));
  await seed(page, baseState([entry({ date: d(0) }), entry({ date: d(1) }), entry({ date: d(2) })]));
  await page.goto("/");
  await expect(page.getByTestId("streak-chip")).toContainText("3 days in a row");
});

test("an expired sign-in link explains itself instead of failing silently", async ({ page }) => {
  await fresh(page);
  await page.goto("/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
  await expect(page.getByTestId("auth-error")).toContainText("expired");
  await expect(page).toHaveURL(/#\/today$/);
});

test("onboarding keeps a course you typed but didn't add, and your name", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await page.getByTestId("onboard-name").fill("Sam");
  await page.getByTestId("onboard-course").fill("Biology");
  await expect(page.getByTestId("onboard-done")).toContainText("1 course");
  await page.getByTestId("onboard-done").click();
  await expect(page.getByRole("radio", { name: /Biology/ })).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByLabel("Your name")).toHaveValue("Sam");
});

test("big clock opens full screen and can stop the block", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByTestId("open-focus-view").click();
  await expect(page.getByTestId("focus-view")).toBeVisible();
  await expect(page.getByTestId("focus-clock")).toHaveText(/^00:0\d$/);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("focus-view")).toHaveCount(0);
  await page.keyboard.press("z");
  await expect(page.getByTestId("focus-view")).toBeVisible();
  await page.getByTestId("focus-view").getByRole("button", { name: "Stop" }).click();
  await expect(page.getByTestId("focus-view")).toHaveCount(0);
  await expect(page.getByText("This block is", { exact: false })).toBeVisible();
});

test("after a solid block, a break is offered and counts down", async ({ page }) => {
  const now = Date.now();
  await seed(page, baseState([entry({ minutes: 50, startedAt: now - 52 * 60000, endedAt: now - 60000 })]));
  await page.goto("/");
  await expect(page.getByTestId("break-offer")).toBeVisible();
  await page.getByTestId("break-10").click();
  await expect(page.getByTestId("break-card")).toContainText(/0?9:5\d|10:00/);
  await page.getByRole("button", { name: "Back to it" }).click();
  await expect(page.getByTestId("break-card")).toHaveCount(0);
  await expect(page.getByTestId("break-offer")).toHaveCount(0);
});

test("blocks export as a spreadsheet", async ({ page }) => {
  await seed(page, baseState([entry({ project: "Week 1 STATISTICS", minutes: 90, output: 'said "hi", then left' })], { subjects: STARTER_SUBJECTS }));
  await page.goto("/#/ledger/backup");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-csv").click()]);
  const fs = await import("node:fs");
  const text = fs.readFileSync(await dl.path(), "utf8");
  const lines = text.replace(/^﻿/, "").split("\r\n");
  expect(lines[0]).toBe("date,start,minutes,hours,subject,kind,topic,note,mood,sprint,proof");
  expect(lines[1]).toContain(',90,1.50,"Statistics","study","Week 1 STATISTICS","said ""hi"", then left"');
});

test("Today suggests what to study next from a close exam", async ({ page }) => {
  const soon = dayKey(addDays(new Date(), 3));
  await seed(
    page,
    baseState([entry({ project: "Week 4 stats videos", minutes: 60 })], {
      subjects: STARTER_SUBJECTS,
      plan: { deadlines: [{ title: "DA exam", subject: "data-analytics", date: soon, kind: "exam" }], targets: {} },
    })
  );
  await page.goto("/");
  const chip = page.getByTestId("suggest-next");
  await expect(chip).toContainText("Data Analytics");
  await expect(chip).toContainText("exam in 3 days");
  await chip.click();
  await expect(page.getByTestId("pick-data-analytics")).toHaveAttribute("aria-checked", "true");
  await expect(chip).toHaveCount(0);
});

test("subjects can be reordered and recoloured in settings", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  const firstPick = () => page.locator('[role="radiogroup"] [role="radio"]').first();
  await expect(firstPick()).toHaveAttribute("data-testid", "pick-statistics");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Move Data Analytics up" }).click();
  await expect(firstPick()).toHaveAttribute("data-testid", "pick-data-analytics");
  await page.getByTestId("subject-color-statistics").fill("#ff0000");
  await expect(page.getByTestId("subject-row-statistics").locator("label").first()).toHaveCSS("background-color", "rgb(255, 0, 0)");
});

test("insights heatmap shades study days and opens a day", async ({ page }) => {
  const y = dayKey(new Date(Date.now() - 86400000));
  await seed(page, baseState([entry({ date: y, minutes: 200, project: "Week 1 STATISTICS" }), entry({ date: y, minutes: 60, project: "Kickoff call" })], { subjects: STARTER_SUBJECTS }));
  await page.goto("/#/insights");
  const cell = page.getByTestId(`heat-${y}`);
  await expect(cell).toHaveAttribute("data-level", "4");
  await expect(page.getByTestId("heatmap")).toContainText("1 day with study · 3h 20m");
  await page.getByTestId("heatmap-toggle").click();
  await expect(page.getByTestId("heatmap")).toContainText("4h 20m");
  await cell.click();
  await expect(page).toHaveURL(new RegExp(`#/insights/day/${y}$`));
});

test("a running block can switch subject and topic without losing time", async ({ page }) => {
  await fresh(page);
  await page.goto("/");
  await page.getByTestId("pick-statistics").click();
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.getByTestId("backdate-15").click();
  await page.getByTestId("retag").click();
  await page.getByTestId("retag-panel").getByTestId("pick-data-analytics").click();
  await page.getByLabel("Running topic").fill("SQL joins");
  await page.getByTestId("retag").click();
  await expect(page.getByTestId("running-subject")).toContainText("Data Analytics");
  await expect(page.getByText(/^00:15:0\d$/)).toBeVisible();
  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByTestId("close-mood-4").click();
  await expect(page.getByTestId("entry").first()).toContainText("SQL joins");
  await expect(page.getByTestId("entry").first()).toContainText("Data Analytics");
});

test("headline shows this week's study (Monday start); older weeks and other work stay out", async ({ page }) => {
  const now = new Date();
  const monday = addDays(now, -((now.getDay() + 6) % 7));
  await seed(page, {
    entries: [
      entry({ date: dayKey(monday), subject: "statistics", minutes: 50 }),
      entry({ subject: "kickoff", minutes: 20 }),
      entry({ date: dayKey(addDays(monday, -1)), subject: "statistics", minutes: 600 }),
    ],
    settings: { name: "", rate: 25, currency: "EUR", dailyGoal: 4, weeklyGoal: 20, subjects: STARTER_SUBJECTS },
    running: null,
    lastProject: "",
    world: [],
  });
  await page.goto("/");
  await expect(page.getByTestId("week-goal")).toContainText("Study this week");
  await expect(page.getByTestId("week-done")).toHaveText("50m");
  await expect(page.getByTestId("other-work")).toContainText("Kickoff Ventures 20m");
});

test("a weekly review saved under the old Sunday key still shows for its Monday week", async ({ page }) => {
  const monday = mondayOf(new Date());
  const legacySunday = dayKey(addDays(monday, -1));
  await seed(page, {
    entries: [entry({ subject: "statistics", minutes: 40 })],
    settings: {
      name: "", rate: 25, currency: "EUR", dailyGoal: 4, weeklyGoal: 20, subjects: STARTER_SUBJECTS,
      reviews: { daily: {}, weekly: { [legacySunday]: { rating: 4, win: "legacywordx", priorities: [], doneAt: Date.now() } } },
    },
    running: null, lastProject: "", world: [],
  });
  await page.goto(`/#/review/week/${dayKey(monday)}`);
  await expect(page.getByText("legacywordx").first()).toBeVisible();
});

test("study pace: weekly study target, left, needed per day, normal-week averages, holidays", async ({ page }) => {
  const now = new Date();
  const mon = mondayOf(now);
  const lastMon = mondayOf(now, 1);
  const breakMon = mondayOf(now, 2);
  const entries = [
    // this week: 2h statistics on Monday + 1h Kickoff (not study)
    entry({ date: dayKey(mon), minutes: 120, subject: "statistics" }),
    entry({ date: dayKey(mon), minutes: 60, subject: "kickoff" }),
    // last week (normal): 5 x 2h weekdays + 2 x 1h weekend = 12h
    ...[0, 1, 2, 3, 4].map((i) => entry({ date: dayKey(addDays(lastMon, i)), minutes: 120, subject: "data-analytics" })),
    ...[5, 6].map((i) => entry({ date: dayKey(addDays(lastMon, i)), minutes: 60, subject: "org-behaviour" })),
    // the week before was a holiday: excluded from averages
    entry({ date: dayKey(breakMon), minutes: 600, subject: "statistics" }),
  ];
  await seed(page, {
    entries,
    settings: {
      name: "", rate: 25, currency: "EUR", dailyGoal: 4, weeklyGoal: 20, subjects: STARTER_SUBJECTS,
      plan: { deadlines: [], targets: {}, breaks: [{ label: "Test trip", from: dayKey(breakMon), to: dayKey(addDays(breakMon, 6)), hours: 0 }] },
    },
    running: null, lastProject: "", world: [],
  });
  await page.goto("/");
  await expect(page.getByTestId("week-done")).toHaveText("2h");
  await expect(page.getByTestId("week-target")).toHaveText("of 20h");
  await expect(page.getByTestId("week-left")).toHaveText("18h to go");
  await page.goto("/#/insights");
  await expect(page.getByTestId("avg-week")).toContainText("12h");
  await expect(page.getByTestId("avg-weekday")).toContainText("2h a day");
  await expect(page.getByTestId("avg-weekend")).toContainText("1h a day");
  await expect(page.getByTestId("avg-hits")).toContainText("0 of 1");

  // change target and add a holiday covering this whole week -> no target
  await page.goto("/");
  await page.getByTestId("pace-edit").click();
  await page.getByTestId("pace-weekly").fill("25");
  await expect(page.getByTestId("week-target")).toHaveText("of 25h");
  await page.getByTestId("pace-break-add").click();
  await page.getByLabel("Holiday name").fill("Carnival");
  await page.getByLabel("Holiday from").fill(dayKey(mon));
  await page.getByLabel("Holiday to").fill(dayKey(addDays(mon, 6)));
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("pace-break-row")).toHaveCount(2);
  await expect(page.getByTestId("week-status")).toHaveText("No goal this week");
});
