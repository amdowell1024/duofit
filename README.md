# Duo Fit

A two-person workout coach (Alex & Katie) that runs in the browser and installs to the iPhone Home Screen.
It follows a pre-loaded plan from Dec 28, 2026 through Dec 31, 2027, logs sets, reps, runs, rucks and body weight, and adjusts the next session.

## 1. Put it on GitHub Pages (one time, ~5 minutes)

1. On github.com, click **New repository**. Name it `duofit`. Choose **Public** (free GitHub Pages needs public, or a paid plan for private). Create it.
2. Click **Add file → Upload files**, drag in **everything in this folder** (keep the `icons` folder), and click **Commit changes**.
3. Go to **Settings → Pages**. Under *Build and deployment*, set **Source: Deploy from a branch**, **Branch: main**, folder **/ (root)**, and **Save**.
4. Wait a minute. Your app is at `https://YOUR-USERNAME.github.io/duofit/`.

Your workout data is **not** stored on GitHub — only the app code is. Each phone keeps its own data.

## 2. Add it to each Home Screen

1. Open the link in **Safari** on the iPhone.
2. Tap **Share → Add to Home Screen → Add**.
3. Open it from the new icon (not from Safari) and choose your profile. The phone remembers it.

Important: the Home Screen app and Safari keep *separate* data. Always log from the icon.

## 3. Back up

Settings → **Back up (export file)** saves a `.json` file (to Files, iCloud Drive, AirDrop, email…).
Do this every couple of weeks. **Restore from backup** brings it back on a new phone.
Deleting the Home Screen icon deletes its data, so back up first.

## The plan (Plan tab)

53 weeks, Dec 28, 2026 → Dec 31, 2027, in repeating 4-week blocks: 3 build weeks, then 1 recovery week (about 10–20% lighter, progressions pause).

| | Mon | Tue | Wed | Thu | Fri | Sat | Sun |
|---|---|---|---|---|---|---|---|
| **Alex** | Full Body A | Easy run | Ruck | Easy run (steady in build wks 2–3) | Full Body B | Long run | Rest |
| **Katie** | Upper + Core | Easy run (steady in build wk 3) | Core & Pelvic Floor | Lower + Pelvic Floor | Easy run (optional; rest in recovery wk) | Long run | Rest |

Tap any day to **swap** it with another day or **change** it to a different session. Whatever you actually log counts toward the week, even on a different day ("Done Thu as Long Run"). Missed sessions are offered as make-ups on the Today screen.

## Appearance

Settings → Appearance: Automatic (follows the phone), Light, or Dark. The sun/moon button on the Today screen flips it quickly.

## How it decides

**Today screen.** Today's planned session leads. It also scores every option using your weekly plan, what you did yesterday, how many days are left in the week (Mon–Sun), how you feel, and recovery flags. The top one is "Recommended"; everything else is one tap away, so the plan stays flexible.

- **Him:** 3 runs (1 long run of 45+ min), 1 ruck, 2 full-body lifts (A/B alternate). Runs are never suggested two days in a row.
- **Her:** 2–3 runs (1 long), 2 lifts (Upper + Core / Lower + Pelvic Floor), plus an optional 12-minute core and pelvic-floor session.

**Strength (double progression).** Each lift has a rep range (e.g. 3 × 8–10).
Hit the top of the range on every set → the weight goes up next time (+5 lb barbell, next dumbbell you own).
Any set under the bottom of the range two sessions in a row → reset about 10% lower and build back.
Rep ranges of 8–12 with short supersets keep you strong while you lean out without adding bulk. The calorie deficit is what does the leaning.

**Running.** Two on-target runs in a row (finished the time, effort at or under the cap) → that run type gets a few minutes longer, up to a cap (long run: 90 min for him, 80 min for her).

**Achilles (his profile).** A morning check-in (0–10) and pain-during-run rating.
Pain over 5/10 during a run, or the morning after a run 2+ points worse than usual (or 6+), counts as a flare-up: run targets drop 10%.
Two flare-ups within 10 days → the app suggests rucking or rest instead of running and a PT visit if it doesn't settle.
Ruck distance grows by 0.25 mi but caps at 3.5 mi. After that, progress with hills or pace.
Slow calf raises are built into every lift day as tendon loading.

**Feedback.** After every session: what went well, what changes next time, and your weekly count and streak.
Flags on the Today screen cover Achilles, losing weight too fast (over 1%/week), a flat weight trend, fatigue (3 hard sessions in a row), big jumps in running time, and an open long run late in the week.

## Updating the app

Edit files on GitHub (or re-upload). Then in `sw.js` change `CACHE = 'duofit-v1.0.0'` to a new value (e.g. `v1.0.1`) so phones pick up the change. Close and reopen the app twice to see it.

Customize exercises, sets and starting weights in the `TEMPLATES` section at the top of `app.js`.

*This is a training log, not medical advice.*
