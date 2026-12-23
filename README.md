# Workledger

A study tracker. You set hours of study a week, time your blocks, and Today shows how far along you are. Every block belongs to a **subject**: study subjects (Statistics, Data Analytics, …) count toward the goal and every total, and other work (Kickoff Ventures, embassy paperwork, …) is timed and listed but never counted as study. There is no separate "focus" total.

## Subjects

- Pick a subject with one tap (or press 1–9) before starting the clock. A topic ("Week 4 lecture") is optional.
- Today breaks this week down per subject; **By subject** on Insights does it for any period.
- "Not counted as study" on Today lists other work done this week.
- Manage subjects under **Settings**: add, rename, archive (keeps history, leaves the picker), or move between study and other work.
- Each entry stores `subject` (an id such as `statistics`) next to `project` (the free-text topic). Entries saved before subjects existed get one inferred from their topic on first load (`src/lib/subjects.js`), and the app saves that back straight away.

## Daily use

- **Ending a block** is one tap: pick a face (😩 → 🤩) and it's saved. Notes, proof and edits are optional, behind "add a note".
- **Review** tab: a ~30-second all-taps daily review (mood, energy, MVP subject, tomorrow's #1) that ends with a day stamp, and "Week wrapped" at the end of the week. Today shows a prompt after 18:00 / from Friday evening.
- **Study this week** on Today: hours done against the weekly goal (default 20 h, `plan.weeklyStudy`), what is left, whether you are on pace, and today's share (what was left this morning, split over the days left). Under it: totals for today, this month and this year; the year starts from zero every 1 January. Holidays (`plan.breaks`: `{label, from, to, hours}`; hours 0 = no goal) lower the goal for the days they cover. "Change goal" edits all of it.
- **Hours per subject** are worked out, never set by hand (`src/lib/split.js`). The week's goal is shared by what each exam still needs: its `hours` (default 20) minus what was logged since `hoursFrom` (default four weeks before). Time after an earlier exam goes to the later ones first. Without exams, the goal is shared evenly between the subjects of the last four weeks. Shares hold still during a week and are worked out again every Monday.
- **Your normal week** on Insights: average study per finished non-holiday week, weekdays vs weekends, and weeks on goal.
- **Goals** on Today: a countdown to every exam (kind `exam`, or a title starting with "EXAM"), the next things to do, and a short note.
- **Onboarding**: a new ledger asks for your courses and other work; nothing personal is built in.
- **Accounts**: every browser starts as an anonymous ledger. Settings → "Save this ledger to my email" ties it to an email (same data); on another device "sign in" emails a link and merges anything logged there into the account.

### Plan data contract (for edits from outside the app)

`settings.plan` in the `ledger` row (see the comment at the top of `src/lib/plan.js`):

```json
{ "deadlines": [{ "title": "Stats midterm", "subject": "statistics", "date": "2026-12-07", "kind": "exam", "hours": 25, "hoursFrom": "2026-11-20" }],
  "note": { "text": "Two Sprint 90s on past papers this weekend.", "from": "Claude" },
  "updatedAt": "2026-12-02T12:00:00Z" }
```

Set `updatedAt` to now when editing: open apps pull a newer plan within two minutes or when the tab regains focus, and saves never overwrite a newer plan.

## Pages

The app has these pages (hash-routed, so the browser back button and bookmarks work):

- **Today**: the weekly goal, the clock, goals and today's blocks.
- **Insights**: study by day, week, month or year, with goal pace, a bar chart (tap a bar to drill in), subjects, topics, when you study, an "honest read" and personal bests.
- **Ledger**: a six-month grid (tap a day to open it), week-by-week totals, backup and exports.
- **World**: plant forests on the pixel Earth with wallet money.

**Review** is described above.

## Features

- **Timer** with pause/resume, sprints (fixed 50′/90′ blocks with no pausing, 1.5× wallet bonus), and an accidental-start guard
- **Sprints** = finished fixed-length blocks; given-up ones pay 0.5× and are called out in insights
- **Goals**: hours of study a week; day, month and year goals follow from it
- **Bank statement** — minute-exact, grouped week (Mon–Sun) → day → entry
- **Personal records** — best day, week, month, streaks, longest block (verified time only)
- **Pixel Earth** — plant forests with wallet money earned from verified work
- **Entry editor** — start time, reflection notes, 1–10 session ratings, evidence links
- **Markdown export** of the full statement

Analytics live in `src/lib/insights.js` as pure functions; pages are in `src/pages/`.

## Stack

Vite + React. Persistence via Supabase (with localStorage fallback when unconfigured).

## Development

```bash
npm install
npm run dev        # http://localhost:5199
npm run build
npm test           # Playwright e2e suite
```

If your environment pre-installs Chromium outside Playwright's cache, point the suite at it: `CHROMIUM_PATH=/path/to/chromium npm test`.

## Configuration

Copy `.env.example` to `.env` and fill in your Supabase project:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Without these, the app runs fully on localStorage.

With Supabase configured:

1. Run `supabase/migrations/001_ledger.sql` against your project (SQL editor or `supabase db push`). It creates the `ledger` table (`id, user_id, entries jsonb, settings jsonb, world int[]`) with RLS so each user can only touch their own row.
2. Enable **anonymous sign-ins** (Authentication → Providers) — the app signs each device in anonymously to get a `user_id` for RLS.
3. For email accounts, set **Authentication → URL Configuration → Site URL** to your deployed URL and add it to the redirect URLs, so sign-in links come back to the app.

localStorage remains a synchronous write-through cache, so nothing is lost if a tab closes mid-sync; the newest copy wins on load.

## Deploy

Point Vercel at this directory (framework preset: Vite). Set the two `VITE_SUPABASE_*` environment variables in the Vercel project. Every push auto-deploys.
