'use strict';
/* Duo Fit — a two-person training coach.
   All data stays on this device (localStorage). Back up from Settings. */

const APP_VERSION = '1.1.0';
const STORE_KEY = 'duofit.v1';

/* =========================================================
   Helpers
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round5 = v => Math.round(v / 5) * 5;
const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const clone = o => JSON.parse(JSON.stringify(o));
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.ts || 0) - (b.ts || 0));
const r1 = v => Math.round(v * 10) / 10;

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
const dow = s => (parseYmd(s).getDay() + 6) % 7; // Monday = 0
const weekStart = s => addDays(s, -dow(s));
const fmtDate = (s, o = { weekday: 'short', month: 'short', day: 'numeric' }) => parseYmd(s).toLocaleDateString(undefined, o);

/** "52:30" -> 52.5, "1:02:30" -> 62.5, "45" -> 45 (minutes) */
function parseDuration(s) {
  if (s == null) return null;
  s = String(s).trim();
  if (!s) return null;
  if (s.includes(':')) {
    const parts = s.split(':').map(x => Number(x));
    if (parts.some(x => !Number.isFinite(x))) return null;
    let sec = 0;
    for (const p of parts) sec = sec * 60 + p;
    return sec / 60;
  }
  return num(s);
}
function fmtClock(minutes) {
  if (minutes == null || !Number.isFinite(minutes)) return '—';
  const total = Math.round(minutes * 60);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}
const fmtPace = p => (p ? `${fmtClock(p)}/mi` : '—');
const fmtMi = m => (m == null ? '—' : String(Math.round(m * 100) / 100));

/* =========================================================
   Exercise library & plans
   ========================================================= */
const DEFAULT_DBS = [8, 10, 12, 15, 20, 25, 30, 35, 40, 45];

// equip: bar | db | cable | kb | bw (reps only) | time (seconds)
const EX = {
  squat:     { name: 'Back Squat', equip: 'bar', inc: 5, cue: 'Brace on an exhale, sit down between your hips, drive up. Set the safeties. Rest ~2 min.' },
  bench:     { name: 'Bench Press', equip: 'bar', inc: 5, cue: 'Shoulder blades pinned, feet planted, bar to lower chest. Safeties set.' },
  rdl:       { name: 'Romanian Deadlift', equip: 'bar', inc: 5, cue: 'Soft knees, push hips back, bar slides down the thighs. Stop when hamstrings are tight.' },
  ohp:       { name: 'Overhead Press', equip: 'bar', inc: 5, cue: 'Squeeze glutes, ribs down, press up and slightly back.' },
  hipthrust: { name: 'Barbell Hip Thrust', equip: 'bar', inc: 10, cue: 'Upper back on bench, chin tucked, ribs down. Squeeze glutes for 1 s at the top.' },
  dbrow:     { name: 'One-Arm DB Row', equip: 'db', side: true, cue: 'Hand and knee on bench, pull elbow to hip. Weight is per hand; reps per side.' },
  dbpress:   { name: 'Standing DB Shoulder Press', equip: 'db', cue: 'Ribs down, exhale as you press, no low-back arch. Weight per hand.' },
  split:     { name: 'Bulgarian Split Squat', equip: 'db', side: true, cue: 'Rear foot on bench, front heel stays down. Weight per hand; reps per leg.' },
  lunge:     { name: 'DB Reverse Lunge', equip: 'db', side: true, cue: 'Step back, lower with control, push through the front foot. Weight per hand.' },
  calf:      { name: 'Slow Calf Raise', equip: 'db', allowZero: true, cue: 'Achilles loading: 3 s up, 1 s pause, 3 s down. Pain should stay at or under 3/10. 0 = bodyweight; add a DB when 15 feels easy.' },
  pulldown:  { name: 'Lat Pulldown (pulley)', equip: 'cable', inc: 5, cue: 'Pull elbows down to your ribs, control the way up.' },
  pallof:    { name: 'Pallof Press (pulley)', equip: 'cable', inc: 5, side: true, cue: 'Stand side-on to the pulley, press out, hold 2 s, resist rotation. Reps per side.' },
  swing:     { name: 'Kettlebell Swing', equip: 'kb', cue: 'Hinge, snap the hips, let the bell float. Not a squat. Feet stay planted.' },
  deadbug:   { name: 'Dead Bug', equip: 'bw', side: true, cue: 'Exhale as you reach out with a gentle pelvic-floor lift; low back stays down. Reps per side.' },
  birddog:   { name: 'Bird Dog', equip: 'bw', side: true, cue: 'Reach long, keep hips level. Exhale on the reach. Reps per side.' },
  bridge:    { name: 'Glute Bridge', equip: 'bw', cue: 'Exhale and gently lift the pelvic floor as you raise the hips; feel glutes, not low back.' },
  sideplank: { name: 'Side Plank', equip: 'time', side: true, cue: 'Seconds per side. Knees down is fine. Keep breathing.' },
  carry:     { name: 'Suitcase Carry', equip: 'time', side: true, cue: 'Seconds per side with the 30 lb kettlebell. Walk tall, don\'t lean.' },
  breath:    { name: '360° Breathing', equip: 'time', cue: 'Inhale: ribs, belly and back expand, pelvic floor relaxes. Exhale: gentle lift and draw-in. Seconds.' },
};

const it = (ex, sets, lo, hi, start, g) => ({ ex, sets, lo, hi, start, g });

const TEMPLATES = {
  him: [
    { id: 'liftA', cat: 'lift', name: 'Full Body A', sub: 'Squat · Bench · Row', items: [
      it('squat', 3, 8, 10, 170, 1),
      it('bench', 3, 8, 10, 145, 2), it('dbrow', 3, 10, 12, 40, 2),
      it('pallof', 3, 10, 12, 20, 3), it('calf', 3, 12, 15, 0, 3),
    ] },
    { id: 'liftB', cat: 'lift', name: 'Full Body B', sub: 'Hinge · Press · Pull', items: [
      it('rdl', 3, 8, 10, 155, 1),
      it('ohp', 3, 8, 10, 85, 2), it('pulldown', 3, 10, 12, 90, 2),
      it('split', 3, 8, 10, 25, 3), it('calf', 3, 12, 15, 0, 3),
      it('swing', 3, 12, 20, 30, 4),
    ] },
  ],
  her: [
    { id: 'upper', cat: 'lift', name: 'Upper + Core', sub: 'Bench · Row · Press', items: [
      it('bench', 3, 8, 10, 60, 1),
      it('dbrow', 3, 10, 12, 20, 2), it('dbpress', 3, 8, 10, 15, 2),
      it('pulldown', 3, 10, 12, 40, 3), it('pallof', 3, 10, 12, 10, 3),
      it('deadbug', 3, 6, 10, 0, 4),
    ] },
    { id: 'lower', cat: 'lift', name: 'Lower + Pelvic Floor', sub: 'Squat · Hinge · Glutes', items: [
      it('squat', 3, 8, 10, 100, 1),
      it('rdl', 3, 8, 10, 75, 2), it('sideplank', 3, 20, 40, 0, 2),
      it('hipthrust', 3, 10, 12, 95, 3), it('carry', 3, 30, 45, 0, 3),
      it('lunge', 3, 8, 10, 15, 4),
    ] },
  ],
};
const CORE = { id: 'core', cat: 'core', name: 'Core & Pelvic Floor', sub: '~12 minutes', items: [
  it('breath', 1, 60, 120, 0, 1),
  it('deadbug', 2, 6, 10, 0, 2), it('birddog', 2, 6, 10, 0, 2),
  it('bridge', 2, 10, 15, 0, 3), it('sideplank', 2, 20, 40, 0, 3),
] };

const CAT = {
  lift:  { label: 'Strength', color: 'var(--c-lift)' },
  run:   { label: 'Run', color: 'var(--c-run)' },
  ruck:  { label: 'Ruck', color: 'var(--c-ruck)' },
  core:  { label: 'Core', color: 'var(--c-core)' },
  rest:  { label: 'Recovery', color: 'var(--c-rest)' },
  other: { label: 'Activity', color: 'var(--c-other)' },
};
const RUNS = {
  easy:   { name: 'Easy Run', rpeCap: 5, step: 3, capHim: 45, capHer: 45 },
  long:   { name: 'Long Run', rpeCap: 6, step: 5, capHim: 90, capHer: 80 },
  steady: { name: 'Steady Run', rpeCap: 7, step: 2, capHim: 40, capHer: 40 },
};

const ICONS = {
  lift: '<path d="M6.5 8v8M17.5 8v8M3.5 10v4M20.5 10v4M6.5 12h11"/>',
  run: '<circle cx="14.5" cy="4.5" r="1.8"/><path d="M7 21l3.2-5.5 3 2.5V22M5.5 11.5l3.5-3.2 4 .8 2.6 3.2 3 .7M10.2 15.5l2.3-6.4"/>',
  ruck: '<rect x="6" y="7" width="12" height="14" rx="3"/><path d="M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2M9 13h6"/>',
  core: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".6"/>',
  rest: '<path d="M19.5 14.5A7.5 7.5 0 1 1 9.5 4.5a6 6 0 0 0 10 10z"/>',
  other: '<path d="M12 3.5l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.2l-5.1 2.7 1.1-5.6-4.2-3.9 5.7-.7z"/>',
  scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 10a5 5 0 0 1 7 0M12 10l1.2-1.8"/>',
};
const icon = (cat, lg) => `<span class="icon${lg ? ' lg' : ''}" style="--c:${CAT[cat]?.color || 'var(--c-other)'}"><svg viewBox="0 0 24 24">${ICONS[cat] || ICONS.other}</svg></span>`;
const chev = '<svg class="chev" viewBox="0 0 8 14"><path d="M1 1l6 6-6 6"/></svg>';

/* =========================================================
   Storage
   ========================================================= */
function defaultProfile(id) {
  const t = today();
  if (id === 'him') {
    return {
      id, name: 'Alex', startWeight: 227,
      targets: { run: 3, runMax: 3, ruck: 1, lift: 2, streak: 5 },
      achillesMode: true,
      lifts: {},
      cardio: { easy: 35, long: 60, steady: 30, ruckMi: 3.0, ruckLb: 40, ruckCap: 3.5, greens: {} },
      logs: [], weights: [{ date: t, lbs: 227 }], checkins: {}, achEvents: [], plan: { overrides: {} },
    };
  }
  return {
    id, name: 'Katie', startWeight: 144,
    targets: { run: 2, runMax: 3, ruck: 0, lift: 2, streak: 4 },
    achillesMode: false,
    lifts: {},
    cardio: { easy: 35, long: 55, steady: 30, ruckMi: 2.0, ruckLb: 10, ruckCap: 4, greens: {} },
    logs: [], weights: [{ date: t, lbs: 144 }], checkins: {}, achEvents: [], plan: { overrides: {} },
  };
}
function allTemplates(p) { return [...TEMPLATES[p.id], CORE]; }
function ensureLifts(p) {
  for (const t of allTemplates(p)) {
    for (const i of t.items) {
      if (!p.lifts[i.ex]) p.lifts[i.ex] = { w: i.start, t: i.lo, miss: 0, start: i.start };
    }
  }
}
function freshStore() {
  const s = { v: 1, current: null, theme: 'system', dbs: DEFAULT_DBS.slice(), profiles: { him: defaultProfile('him'), her: defaultProfile('her') } };
  ensureLifts(s.profiles.him); ensureLifts(s.profiles.her);
  return s;
}
function migrate(d) {
  if (!d || typeof d !== 'object' || !d.profiles) return freshStore();
  if (!['system', 'light', 'dark'].includes(d.theme)) d.theme = 'system';
  d.dbs = Array.isArray(d.dbs) && d.dbs.length ? d.dbs : DEFAULT_DBS.slice();
  for (const id of ['him', 'her']) {
    const def = defaultProfile(id);
    const p = d.profiles[id] || def;
    for (const k of Object.keys(def)) if (p[k] === undefined) p[k] = def[k];
    p.targets = Object.assign({}, def.targets, p.targets);
    p.cardio = Object.assign({}, def.cardio, p.cardio);
    if (p.name === 'Husband') p.name = 'Alex';
    if (p.name === 'Wife') p.name = 'Katie';
    delete p.goalWeight;
    if (!p.plan || !p.plan.overrides) p.plan = { overrides: {} };
    ensureLifts(p);
    d.profiles[id] = p;
  }
  return d;
}
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) { /* fall through */ }
  return freshStore();
}
let store = load();
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
  catch (e) { toast('Could not save on this device.'); }
}
const P = () => store.profiles[store.current];
const dbs = () => store.dbs.slice().sort((a, b) => a - b);

/* =========================================================
   Load math
   ========================================================= */
const loaded = ex => ['bar', 'db', 'cable', 'kb'].includes(ex.equip);
function nextLoad(ex, w) {
  if (ex.equip === 'db') { const n = dbs().find(x => x > w); return n ?? w; }
  if (ex.equip === 'kb') return w;
  return w + (ex.inc || 5);
}
function prevLoad(ex, w) {
  if (ex.equip === 'db') { const lower = dbs().filter(x => x < w); return lower.length ? lower[lower.length - 1] : (ex.allowZero ? 0 : w); }
  if (ex.equip === 'kb') return w;
  const floor = ex.equip === 'bar' ? 45 : 5;
  return Math.max(floor, round5(w * 0.9));
}
function fmtLoad(ex, w) {
  if (ex.equip === 'kb') return `${w} lb KB`;
  if (ex.allowZero && !w) return 'bodyweight';
  return `${w} lb${ex.equip === 'db' ? ' each' : ''}`;
}
function unitOf(ex) { return ex.equip === 'time' ? 's' : ''; }
function targetText(i, st) {
  const ex = EX[i.ex];
  const per = ex.side ? (ex.equip === 'time' ? '/side' : '/side') : '';
  if (ex.equip === 'bw') return `${i.sets} × ${st.t}${i.hi > st.t ? `–${i.hi}` : ''}${per}`;
  if (ex.equip === 'time') return `${i.sets} × ${st.t}${i.hi > st.t ? `–${i.hi}` : ''} s${per}`;
  return `${i.sets} × ${i.lo}–${i.hi}${per} · ${fmtLoad(ex, st.w)}`;
}

/* =========================================================
   Running pace, Achilles
   ========================================================= */
function easyPace(p) {
  const runs = p.logs.filter(l => (l.key === 'easy' || l.key === 'long') && l.data?.pace).sort(byDate).slice(-4);
  return runs.length ? mean(runs.map(l => l.data.pace)) : 10;
}
function achBaseline(p, date) {
  const vals = Object.entries(p.checkins)
    .filter(([d, c]) => d < date && c.ach != null)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-7).map(([, c]) => c.ach);
  if (!vals.length) return 3;
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)];
}
function achStatus(p, date) {
  if (!p.achillesMode) return 'green';
  const recent = (p.achEvents || []).filter(e => e.date <= date && daysBetween(e.date, date) <= 10);
  if (recent.length >= 2) return 'red';
  const ck = p.checkins[date];
  if (recent.length === 1 || (ck && ck.ach >= 6)) return 'amber';
  return 'green';
}
function trimRuns(p, pct) {
  const c = p.cardio;
  c.easy = Math.max(20, Math.round(c.easy * (1 - pct)));
  c.long = Math.max(45, Math.round(c.long * (1 - pct)));
  c.steady = Math.max(20, Math.round(c.steady * (1 - pct)));
  c.greens = {};
}

/* =========================================================
   Weekly bookkeeping
   ========================================================= */
const PRIMARY = ['run', 'ruck', 'lift'];
function weekCounts(p, date) {
  const wk = weekStart(date);
  const week = p.logs.filter(l => l.date >= wk && l.date <= addDays(wk, 6));
  const c = k => week.filter(l => l.cat === k).length;
  return {
    run: c('run'), lift: c('lift'), ruck: c('ruck'), core: c('core'),
    long: week.some(l => l.key === 'long'), steady: week.some(l => l.key === 'steady'),
    primary: week.filter(l => PRIMARY.includes(l.cat)).length, week,
  };
}
function weeklyGoal(p) { return p.targets.run + p.targets.lift + (p.targets.ruck || 0); }
function streak(p) {
  const counts = {};
  for (const l of p.logs) if (PRIMARY.includes(l.cat)) counts[weekStart(l.date)] = (counts[weekStart(l.date)] || 0) + 1;
  const need = p.targets.streak;
  let wk = weekStart(today()), s = 0;
  if ((counts[wk] || 0) >= need) s++;
  wk = addDays(wk, -7);
  while ((counts[wk] || 0) >= need) { s++; wk = addDays(wk, -7); }
  return s;
}


/* =========================================================
   Season plan: week of Dec 28, 2026 through Dec 31, 2027.
   4-week blocks: 3 build weeks, then 1 recovery week.
   ========================================================= */
const PLAN_START = '2026-12-28';
const PLAN_END = '2027-12-31';
const PLAN_WEEKS = Math.floor(daysBetween(PLAN_START, weekStart(PLAN_END)) / 7) + 1;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function planWeek(date) {
  if (date < PLAN_START || date > PLAN_END) return null;
  const i = Math.floor(daysBetween(PLAN_START, weekStart(date)) / 7);
  const phase = (i % 4) + 1;
  return { n: i + 1, phase, recovery: phase === 4, label: phase === 4 ? 'Recovery week' : `Build week ${phase}` };
}
// Default week. Alex: runs Tue/Thu/Sat (never back to back), ruck Wed, lifts Mon/Fri.
// Katie: lifts Mon/Thu, runs Tue/Sat (+ optional Fri), core Wed.
function defaultPlan(p, date) {
  const wk = planWeek(date);
  if (!wk) return null;
  const d = dow(date);
  if (p.id === 'him') {
    let key = ['liftA', 'easy', 'ruck', 'easy', 'liftB', 'long', 'rest'][d];
    if (d === 3 && (wk.phase === 2 || wk.phase === 3)) key = 'steady';
    return { key, optional: false };
  }
  let key = ['upper', 'easy', 'core', 'lower', 'easy', 'long', 'rest'][d];
  if (d === 1 && wk.phase === 3) key = 'steady';
  if (d === 4) return wk.recovery ? { key: 'rest', optional: false } : { key: 'easy', optional: true };
  return { key, optional: false, addon: key === 'core' };
}
function getPlan(p, date) {
  const ov = p.plan.overrides[date];
  const def = defaultPlan(p, date);
  if (!def) return null;
  if (ov) return { key: ov, optional: false, moved: ov !== def.key };
  return def;
}
/** Match a week's plan to what was actually logged (by date first, then anywhere in the week). */
function reconcileWeek(p, wkStart, ref = today()) {
  const td = ref;
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(wkStart, i);
    return { date, plan: getPlan(p, date), logs: p.logs.filter(l => l.date === date && l.date <= ref).sort(byDate), status: null, doneOn: null };
  });
  const pool = days.flatMap(d => d.logs.filter(l => l.cat !== 'other'));
  const used = new Set();
  const take = (pred) => { const l = pool.find(x => !used.has(x.id) && pred(x)); if (l) used.add(l.id); return l; };
  const real = d => d.plan && d.plan.key !== 'rest';
  // pass 1: same day, same session or category
  for (const d of days) if (real(d)) {
    const cat = catOf(p, d.plan.key);
    const l = take(x => x.date === d.date && x.key === d.plan.key) || take(x => x.date === d.date && x.cat === cat);
    if (l) { d.status = 'done'; d.doneOn = l; }
  }
  // pass 2: done on another day this week
  for (const d of days) if (real(d) && !d.status) {
    const cat = catOf(p, d.plan.key);
    const l = take(x => x.key === d.plan.key) || take(x => x.cat === cat);
    if (l) { d.status = 'moved'; d.doneOn = l; }
  }
  for (const d of days) {
    if (d.status) continue;
    if (!d.plan) d.status = 'none';
    else if (d.plan.key === 'rest') d.status = 'rest';
    else if (d.date < td) d.status = d.plan.optional || d.plan.addon ? 'skipped' : 'missed';
    else if (d.date === td) d.status = 'today';
    else d.status = 'planned';
  }
  return days;
}

/* =========================================================
   Recommendation engine
   ========================================================= */
function nextLiftId(p, logs) {
  const L = TEMPLATES[p.id];
  const last = logs.filter(l => l.cat === 'lift').sort(byDate).pop();
  if (!last) return L[0].id;
  const i = L.findIndex(t => t.id === last.key);
  return L[(i + 1) % L.length].id;
}
function recommend(p, date = today()) {
  const logs = p.logs.filter(l => l.date <= date);
  const wc = weekCounts(p, date);
  const T = p.targets;
  const yest = addDays(date, -1);
  const yCats = logs.filter(l => l.date === yest).map(l => l.cat);
  const doneToday = logs.filter(l => l.date === date && PRIMARY.includes(l.cat));
  const daysLeft = 7 - dow(date);
  const needRun = Math.max(0, T.run - wc.run);
  const needLift = Math.max(0, T.lift - wc.lift);
  const needRuck = Math.max(0, (T.ruck || 0) - wc.ruck);
  const needTotal = needRun + needLift + needRuck;
  const crunch = needTotal > 0 && needTotal >= daysLeft - (doneToday.length ? 1 : 0);
  const ck = p.checkins[date] || {};
  const tired = ck.feel === 'tired' || ck.feel === 'sore';
  const ach = achStatus(p, date);
  const since = cat => { const d = logs.filter(x => x.cat === cat).map(x => x.date).sort().pop(); return d ? daysBetween(d, date) : 99; };
  let inARow = 0;
  for (let i = 1; i < 7; i++) { const d = addDays(date, -i); if (logs.some(l => l.date === d && PRIMARY.includes(l.cat))) inARow++; else break; }
  const nextLift = nextLiftId(p, logs);
  const nextLiftName = TEMPLATES[p.id].find(t => t.id === nextLift).name;

  const out = [];
  const add = (key, score, reason, warn = null) => out.push({ key, score, reason, warn });

  // Lifts
  for (const t of TEMPLATES[p.id]) {
    let s = needLift ? 55 : 12;
    let r = needLift ? `Strength ${wc.lift}/${T.lift} this week` : 'Weekly strength done — bonus session';
    let w = null;
    if (t.id !== nextLift) { s -= 22; r = `${nextLiftName} is next in the rotation`; }
    if (yCats.includes('lift')) { s -= 35; w = 'Lifted yesterday — muscles recover best with 48 h.'; }
    if (crunch && needLift) s += 15;
    if (tired) s -= 10;
    s += Math.min(since('lift'), 4) * 3;
    add(t.id, s, r, w);
  }

  // Runs
  const ranY = yCats.includes('run');
  for (const key of ['easy', 'long', 'steady']) {
    let s, r, w = null;
    if (key === 'easy') {
      s = needRun ? 50 : (wc.run < T.runMax ? 26 : 6);
      r = needRun ? `Runs ${wc.run}/${T.run} this week` : (wc.run < T.runMax ? 'Optional extra run' : 'Run goal met');
      if (!wc.long && needRun === 1) { s = 16; r = 'Save your last run of the week for the long run'; }
    } else if (key === 'long') {
      if (wc.long) { s = 4; r = 'Long run already done this week'; }
      else { s = 46 + (dow(date) >= 4 ? 22 : 0) + (needRun === 1 ? 25 : 0); r = 'Weekly long run (45+ min)'; }
      if (tired) { s -= 20; w = 'Feeling run-down — an easy run may fit better today.'; }
    } else {
      if (wc.steady) { s = 4; r = 'Steady run already done this week'; }
      else { s = needRun && wc.long ? 34 : (needRun ? 22 : 8); r = 'Builds pace at a comfortably-hard effort'; }
      if (p.achillesMode && ach !== 'green') { s -= 40; w = 'Hold off on harder efforts until the Achilles settles.'; }
      if (tired) s -= 15;
    }
    if (ranY) {
      if (p.achillesMode) { s -= 60; w = 'Ran yesterday — alternate run days for your Achilles.'; }
      else { s -= 14; w = w || 'Ran yesterday — fine, keep it relaxed.'; }
    }
    if (ach === 'red') { s -= 50; w = 'Achilles flared twice recently — ruck walk or rest instead.'; }
    if (crunch && needRun && !(p.achillesMode && ranY)) s += 15;
    s += Math.min(since('run'), 4) * 3;
    add(key, s, r, w);
  }

  // Ruck
  {
    let s = needRuck ? 50 : 10;
    let r = needRuck ? `Ruck ${wc.ruck}/${T.ruck} this week` : (T.ruck ? 'Weekly ruck done' : 'Optional — low-impact aerobic work');
    let w = null;
    if (yCats.includes('ruck')) { s -= 30; w = 'Rucked yesterday.'; }
    if (ach === 'red') { s += 12; r = 'Gentler on the Achilles than running — keep it ≤ 3 mi'; }
    if (crunch && needRuck) s += 15;
    s += Math.min(since('ruck'), 4) * 2;
    add('ruck', s, r, w);
  }

  // Core add-on
  {
    const sc = since('core');
    let s = p.id === 'her' ? (sc >= 3 ? 30 : 14) : 9;
    add('core', s, 'Add-on any day — breathing, deep core and glutes');
  }

  // Rest
  {
    let s = needTotal === 0 ? 62 : 18;
    let r = needTotal === 0 ? 'Weekly plan complete — recovery is part of the plan' : 'Recovery keeps the week sustainable';
    if (inARow >= 3) { s += 35; r = `${inARow} training days in a row — recovery builds fitness`; }
    if (tired) { s += 25; r = 'You flagged feeling run-down today'; }
    if (doneToday.length) { s += 70; r = 'Already trained today — nice work'; }
    add('rest', s, r);
  }

  // Season plan: today's planned session leads; missed ones this week can be made up.
  const plan = getPlan(p, date);
  if (plan) {
    const wkDays = reconcileWeek(p, weekStart(date), date);
    const todayDay = wkDays[dow(date)];
    if (plan.key === 'rest') {
      const o = out.find(x => x.key === 'rest');
      if (!crunch) { o.score += 30; o.reason = 'Planned rest day'; }
    } else if (todayDay.status === 'today') {
      const o = out.find(x => x.key === plan.key);
      if (o) { o.score += plan.optional ? 15 : 45; o.reason = plan.optional ? 'Optional on your plan today' : `On your plan for today${planWeek(date).recovery ? ' (recovery week)' : ''}`; o.planned = true; }
    }
    for (const d of wkDays) {
      if (d.status !== 'planned' || d.date <= date) continue;
      const o = out.find(x => x.key === d.plan.key);
      if (o && !o.planned) { o.score = Math.min(o.score - 30, 25); o.reason = `Planned for ${DAY_NAMES[dow(d.date)]}`; }
    }
    for (const d of wkDays) {
      if (d.status !== 'missed' || d.date >= date) continue;
      const o = out.find(x => x.key === d.plan.key);
      if (o && !o.planned) { o.score += 14; o.reason = `Missed ${DAY_NAMES[dow(d.date)]} — make it up?`; }
    }
  }
  if (doneToday.length) {
    for (const o of out) if (!['rest', 'core'].includes(o.key)) { o.score -= 40; o.warn = o.warn || 'Already trained today.'; }
  }
  return out.sort((a, b) => b.score - a.score);
}

/* Session descriptions */
function findTpl(p, key) { return allTemplates(p).find(t => t.id === key); }
function catOf(p, key) {
  if (RUNS[key]) return 'run';
  if (key === 'ruck') return 'ruck';
  if (key === 'rest') return 'rest';
  if (key === 'other') return 'other';
  return findTpl(p, key)?.cat || 'other';
}
function nameOf(p, key) {
  if (RUNS[key]) return RUNS[key].name;
  if (key === 'ruck') return p.id === 'him' ? 'Ruck' : 'Ruck Walk';
  if (key === 'rest') return 'Rest & Recover';
  if (key === 'other') return 'Other Activity';
  return findTpl(p, key)?.name || key;
}
function cardioTarget(p, key, light) {
  const c = p.cardio;
  if (key === 'ruck') {
    const mi = light ? Math.max(1.5, r1(c.ruckMi * 0.8)) : c.ruckMi;
    return { mi, lb: c.ruckLb, text: `Brisk walk with the ${c.ruckLb} lb vest. Tall posture, short quick steps.` + (p.achillesMode ? ` Distance capped at ${c.ruckCap} mi for your Achilles.` : '') };
  }
  let min = c[key];
  if (light) min = Math.round(min * 0.8);
  if (key === 'long') min = Math.max(45, min);
  const pace = easyPace(p);
  const text = {
    easy: 'Conversational effort (RPE 3–4). You should be able to talk in full sentences.',
    long: 'Easy, relaxed effort the whole way (RPE 4–5). Water if over 60 min.',
    steady: `10 min easy → ${Math.max(10, min - 15)} min comfortably hard (RPE 6–7) → 5 min easy.`,
  }[key];
  return { min, mi: min / pace, pace, text };
}
function sessionDetail(p, key, light) {
  const cat = catOf(p, key);
  if (cat === 'lift' || cat === 'core') {
    const t = findTpl(p, key);
    return cat === 'core' ? `${t.items.length} moves · ~12 min` : `${t.items.length} exercises · ~45 min · supersets`;
  }
  if (cat === 'run') { const t = cardioTarget(p, key, light); return `${t.min} min · ≈ ${fmtMi(r1(t.mi))} mi at ~${fmtPace(t.pace)}`; }
  if (cat === 'ruck') { const t = cardioTarget(p, key, light); return `${t.mi} mi · ${t.lb} lb vest`; }
  return '';
}

/* =========================================================
   Flags (Today screen)
   ========================================================= */
function weightTrend(p) {
  const w = p.weights.slice().sort(byDate);
  if (!w.length) return null;
  const pts = w.map(e => {
    const win = w.filter(x => x.date <= e.date && daysBetween(x.date, e.date) <= 6);
    return { date: e.date, lbs: e.lbs, avg: mean(win.map(x => x.lbs)) };
  });
  const last = pts[pts.length - 1];
  const ref = pts.filter(x => daysBetween(x.date, last.date) >= 14).pop();
  const span = ref ? daysBetween(ref.date, last.date) : 0;
  const rate = ref ? (last.avg - ref.avg) / (span / 7) : null;
  return { pts, current: last.avg, last, rate, span, change: last.avg - p.startWeight };
}
function getFlags(p, d) {
  const f = [];
  const ach = achStatus(p, d);
  if (ach === 'red') f.push({ lvl: 'red', t: 'Achilles: back off for a few days', d: 'Two flare-ups in 10 days. Swap the next run for a ruck walk (≤ 3 mi) or rest, and keep up the slow calf raises. If it isn\'t settling within a week, get it checked by a physical therapist.' });
  else if (ach === 'amber') f.push({ lvl: 'amber', t: 'Achilles: watch it', d: 'Recent flare-up. Run targets were trimmed 10%. Keep runs flat and easy; pain during should stay ≤ 5/10 and settle by the next morning.' });

  const wt = weightTrend(p);
  if (wt) {
    const lastW = wt.last.date;
    if (daysBetween(lastW, d) >= 7) f.push({ lvl: 'info', t: 'Time to weigh in', d: 'Weigh 2–3× a week, first thing in the morning, for a clean trend.' });
    if (wt.rate != null && wt.rate < -0.01 * wt.current) f.push({ lvl: 'amber', t: 'Losing fast', d: `Trend is ${r1(-wt.rate)} lb/week (over 1% of body weight). Faster than this risks losing muscle — consider eating a bit more, especially protein.` });
  }

  const recent = p.logs.filter(l => PRIMARY.includes(l.cat) && l.data?.rpe != null && daysBetween(l.date, d) <= 7).sort(byDate).slice(-3);
  if (recent.length === 3 && mean(recent.map(l => l.data.rpe)) >= 8.5) f.push({ lvl: 'amber', t: 'Fatigue is building', d: 'Your last 3 sessions averaged RPE 8.5+. Make the next one easy or take a rest day.' });

  const runMin = wk => p.logs.filter(l => l.cat === 'run' && weekStart(l.date) === wk).reduce((s, l) => s + (l.data?.min || 0), 0);
  const thisWk = weekStart(d), lastWk = addDays(thisWk, -7);
  const a = runMin(thisWk), b = runMin(lastWk);
  if (b >= 60 && a > b * 1.25) f.push({ lvl: 'amber', t: 'Running time jumped', d: `${Math.round(a)} min this week vs ${Math.round(b)} last week (+${Math.round((a / b - 1) * 100)}%). Keep weekly increases around 10%.` });

  const wc = weekCounts(p, d);
  const need = Math.max(0, p.targets.run - wc.run) + Math.max(0, p.targets.lift - wc.lift) + Math.max(0, (p.targets.ruck || 0) - wc.ruck);
  const daysLeft = 7 - dow(d);
  if (need > daysLeft) f.push({ lvl: 'info', t: 'Week is tight', d: `${need} sessions left and ${daysLeft} day${daysLeft > 1 ? 's' : ''} to go. Prioritize the long run and lifting — don't cram.` });
  else if (dow(d) >= 5 && !wc.long && p.targets.run) f.push({ lvl: 'info', t: 'Long run still open', d: 'Your 45+ minute run hasn\'t happened yet this week.' });
  return f;
}

/* =========================================================
   Finishing sessions — progression + summaries
   ========================================================= */
function snapshot(p) { return clone({ lifts: p.lifts, cardio: p.cardio }); }

function progressItem(i, st, used, reps, light) {
  const ex = EX[i.ex];
  const sets = reps.length;
  const full = sets >= i.sets;
  if (ex.equip === 'bw' || ex.equip === 'time') {
    const u = unitOf(ex);
    const t = st.t ?? i.lo;
    const step = ex.equip === 'time' ? 5 : 1;
    if (full && reps.every(r => r >= i.hi)) { st.t = i.hi; return { kind: 'max', d: `Top of the range — make it harder: slower tempo, longer exhale, or a tougher variation.` }; }
    if (full && reps.every(r => r >= t)) { st.t = Math.min(i.hi, t + step); return { kind: 'up', d: `Next target: ${st.t}${u} per set.` }; }
    return { kind: 'hold', d: `Stay at ${t}${u} per set next time.` };
  }
  const base = used;
  if (light && base <= st.w) return { kind: 'hold', d: `Lighter day logged — back to ${fmtLoad(ex, st.w)} next time.` };
  const allHi = full && reps.every(r => r >= i.hi);
  const anyLow = !full || reps.some(r => r < i.lo);
  if (allHi) {
    const nw = nextLoad(ex, base);
    if (nw > base) { st.w = nw; st.miss = 0; return { kind: 'up', d: `Every set hit ${i.hi} → ${fmtLoad(ex, nw)} next time.` }; }
    st.w = base;
    return { kind: 'max', d: ex.equip === 'kb' ? 'Top reps with the 30 lb bell — slow the hinge or add a 4th set.' : 'That\'s your heaviest option — slow the lowering to 3 s or add a set.' };
  }
  if (anyLow) {
    st.miss = (st.w === base ? st.miss || 0 : 0) + 1;
    st.w = base;
    if (st.miss >= 2) {
      const dw = prevLoad(ex, base);
      st.w = dw; st.miss = 0;
      return { kind: 'down', d: `Under ${i.lo} reps two sessions running → reset to ${fmtLoad(ex, dw)} and build back up.` };
    }
    return { kind: 'hold', d: `A set fell under ${i.lo} — stay at ${fmtLoad(ex, base)}.` };
  }
  st.w = base; st.miss = 0;
  return { kind: 'hold', d: `Stay at ${fmtLoad(ex, base)} and add a rep where you can (goal: ${i.sets} × ${i.hi}).` };
}

function lastLiftData(p, exId, beforeTs) {
  const l = p.logs.filter(x => (x.cat === 'lift' || x.cat === 'core') && x.data?.ex?.[exId] && (!beforeTs || x.ts < beforeTs)).sort(byDate).pop();
  return l ? { date: l.date, ...l.data.ex[exId] } : null;
}

function finishLift(p, draft) {
  const tpl = findTpl(p, draft.key);
  const before = snapshot(p);
  const items = [];
  const exData = {};
  let volume = 0, ups = 0;
  for (const i of tpl.items) {
    const ex = EX[i.ex];
    const st = p.lifts[i.ex];
    const d = draft.ex[i.ex];
    const reps = d.reps.map(num).filter(v => v != null && v > 0);
    if (!reps.length) { items.push({ t: ex.name, v: 'skipped', d: 'No sets logged — target unchanged.', kind: 'hold' }); continue; }
    let used = null;
    if (loaded(ex)) { used = num(d.w); if (used == null) used = st.w; }
    const res = progressItem(i, st, used, reps, draft.light);
    if (res.kind === 'up') ups++;
    exData[i.ex] = { w: used, reps };
    if (used) volume += used * reps.reduce((s, r) => s + r, 0) * (ex.equip === 'db' && !ex.side ? 2 : 1);
    const u = unitOf(ex);
    const v = loaded(ex) ? `${used ? used : 'BW'} × ${reps.join(' · ')}` : reps.map(r => r + u).join(' · ');
    items.push({ t: ex.name, v, d: res.d, kind: res.kind });
  }
  if (!Object.keys(exData).length) return { error: 'Log at least one set before finishing.' };

  const prev = p.logs.filter(l => l.key === draft.key && l.data?.volume).sort(byDate).pop();
  const stats = [];
  if (volume) stats.push({ k: 'Volume', v: `${Math.round(volume).toLocaleString()} lb` });
  if (prev && volume) { const pct = Math.round((volume / prev.data.volume - 1) * 100); stats.push({ k: 'vs last', v: `${pct >= 0 ? '+' : ''}${pct}%` }); }
  if (draft.rpe != null) stats.push({ k: 'Effort', v: `${draft.rpe}/10` });

  const notes = [];
  if (num(draft.rpe) >= 9) notes.push({ kind: 'warn', d: 'That was a very hard session — keep tomorrow easy or rest.' });
  if (p.achillesMode && draft.key !== 'core') notes.push({ kind: 'hold', d: 'Calf raises are your Achilles rehab — keep them slow and steady every lift day.' });
  const headline = draft.light ? 'Lighter session in the bank — that still counts.' :
    ups ? `${ups} exercise${ups > 1 ? 's' : ''} moving up next time.` : 'Solid work. Same targets next time — chase one more rep.';

  return {
    log: { id: uid(), ts: Date.now(), date: draft.date, key: draft.key, cat: tpl.cat, name: tpl.name, light: !!draft.light,
      data: { ex: exData, volume, rpe: num(draft.rpe), notes: draft.notes || '' },
      summary: { headline, stats, items: items.concat(notes) }, before },
  };
}

function finishCardio(p, draft) {
  const key = draft.key;
  const c = p.cardio;
  const before = snapshot(p);
  const min = parseDuration(draft.dur);
  const mi = num(draft.mi);
  const hr = num(draft.hr);
  const rpe = num(draft.rpe);
  const ach = p.achillesMode ? num(draft.ach) : null;
  if (!(min > 0) && !(mi > 0)) return { error: 'Enter your time or distance.' };
  const pace = min > 0 && mi > 0 ? min / mi : null;
  const items = [];
  const stats = [];
  if (min) stats.push({ k: 'Time', v: fmtClock(min) });
  if (mi) stats.push({ k: 'Distance', v: `${fmtMi(mi)} mi` });
  if (pace) stats.push({ k: 'Pace', v: fmtClock(pace) });
  if (hr) stats.push({ k: 'Avg HR', v: `${Math.round(hr)}` });

  const prevSame = p.logs.filter(l => l.key === key && l.data?.pace).sort(byDate).slice(-3);
  if (pace && prevSame.length) {
    const pp = mean(prevSame.map(l => l.data.pace));
    const diff = Math.round((pp - pace) * 60);
    const prevHr = prevSame.filter(l => l.data.hr).map(l => l.data.hr);
    let d;
    if (Math.abs(diff) <= 5) d = `Pace matched your recent average (${fmtPace(pp)}).`;
    else if (diff > 0) d = `${diff} s/mi faster than your recent average.`;
    else d = `${-diff} s/mi slower than recent — fine if it felt easy; easy days should feel easy.`;
    if (hr && prevHr.length) {
      const hd = Math.round(hr - mean(prevHr));
      if (diff >= -5 && hd <= -3) d += ` Heart rate ${-hd} bpm lower — aerobic fitness is improving.`;
      else if (hd >= 5) d += ` Heart rate ${hd} bpm higher than usual — heat, sleep or fatigue?`;
    }
    items.push({ t: 'Compared with recent', v: '', d, kind: diff > 5 ? 'up' : 'hold' });
  }

  let headline = '';
  let achEvent = null;
  if (RUNS[key]) {
    const R = RUNS[key];
    const tgt = draft.targetMin;
    const done = min || (mi * easyPace(p));
    const completion = tgt ? done / tgt : 1;
    const cap = p.id === 'him' ? R.capHim : R.capHer;
    if (p.achillesMode && ach != null && ach > 5) {
      achEvent = { date: draft.date, kind: 'during', val: ach };
      trimRuns(p, 0.1);
      items.push({ t: 'Achilles', v: `${ach}/10`, d: `Above 5/10 during the run → run targets trimmed 10% (easy ${c.easy} min, long ${c.long} min). Keep the next one flat and easy.`, kind: 'down' });
      headline = 'Run logged — we\'re easing off a little to protect the Achilles.';
    } else if (draft.light) {
      items.push({ t: 'Target', v: `${tgt} min`, d: `Lighter day — next ${R.name.toLowerCase()} goes back to ${c[key]} min.`, kind: 'hold' });
      headline = 'Easy day banked — consistency wins.';
    } else if (completion >= 0.95 && (rpe == null || rpe <= R.rpeCap)) {
      const g = (c.greens[key] || 0) + 1;
      if (g >= 2 && c[key] < cap) {
        c[key] = Math.min(cap, c[key] + R.step); c.greens[key] = 0;
        items.push({ t: 'Next target', v: `${c[key]} min`, d: `Two strong ${R.name.toLowerCase()}s in a row → +${R.step} min.`, kind: 'up' });
        headline = `Building — your ${R.name.toLowerCase()} goes up next time.`;
      } else if (c[key] >= cap) {
        c.greens[key] = 0;
        items.push({ t: 'Next target', v: `${c[key]} min`, d: 'At your duration cap — fitness now shows up as faster pace at the same easy effort.', kind: 'max' });
        headline = 'Right on plan.';
      } else {
        c.greens[key] = g;
        items.push({ t: 'Next target', v: `${c[key]} min`, d: 'On target. One more like this and the duration goes up.', kind: 'hold' });
        headline = 'Right on plan.';
      }
    } else if (completion < 0.85) {
      c.greens[key] = 0;
      items.push({ t: 'Next target', v: `${c[key]} min`, d: `Shorter than the ${tgt} min target — same target next time.`, kind: 'hold' });
      headline = 'Every run counts. Same target next time.';
    } else {
      c.greens[key] = 0;
      items.push({ t: 'Next target', v: `${c[key]} min`, d: `Effort ran high for a ${R.name.toLowerCase()} (aim ≤ ${R.rpeCap}/10). Repeat this target and slow down a touch.`, kind: 'hold' });
      headline = 'Done — next time, a little more relaxed.';
    }
    if (key === 'long' && min && min < 45) items.push({ t: 'Long run', v: '', d: 'Long runs should be 45+ minutes.', kind: 'warn' });
    if (p.achillesMode) items.push({ t: 'Tomorrow', v: '', d: 'No running tomorrow (alternate days). Rate your Achilles first thing in the morning on the Today screen.', kind: 'hold' });
  } else {
    // ruck
    const lb = num(draft.lb) || c.ruckLb;
    stats.push({ k: 'Vest', v: `${lb} lb` });
    if (p.achillesMode && ach != null && ach > 5) {
      achEvent = { date: draft.date, kind: 'during', val: ach };
      c.ruckMi = Math.max(2, r1(c.ruckMi - 0.5));
      items.push({ t: 'Achilles', v: `${ach}/10`, d: `Above 5/10 → next ruck ${c.ruckMi} mi.`, kind: 'down' });
      headline = 'Ruck logged — shorter next time while the Achilles calms down.';
    } else if (!draft.light && (mi || 0) >= c.ruckMi * 0.95 && (rpe == null || rpe <= 6)) {
      if (c.ruckMi < c.ruckCap) {
        c.ruckMi = Math.min(c.ruckCap, r1(c.ruckMi + 0.25));
        items.push({ t: 'Next ruck', v: `${c.ruckMi} mi`, d: 'Strong ruck → +0.25 mi next time.', kind: 'up' });
      } else {
        items.push({ t: 'Next ruck', v: `${c.ruckMi} mi`, d: `At your ${c.ruckCap} mi cap — progress with hills or a slightly quicker pace instead of distance.`, kind: 'max' });
      }
      headline = 'Strong ruck.';
    } else {
      items.push({ t: 'Next ruck', v: `${c.ruckMi} mi`, d: 'Same distance next time.', kind: 'hold' });
      headline = 'Ruck in the bank.';
    }
  }
  if (rpe != null) stats.push({ k: 'Effort', v: `${rpe}/10` });
  if (ach != null) stats.push({ k: 'Achilles', v: `${ach}/10` });

  const log = {
    id: uid(), ts: Date.now(), date: draft.date, key, cat: key === 'ruck' ? 'ruck' : 'run', name: nameOf(p, key), light: !!draft.light,
    data: { min, mi, pace, hr, rpe, ach, lb: key === 'ruck' ? (num(draft.lb) || c.ruckLb) : null, notes: draft.notes || '' },
    summary: { headline, stats, items }, before,
  };
  if (achEvent) { achEvent.logId = log.id; p.achEvents.push(achEvent); }
  return { log };
}

function finishOther(p, draft) {
  const min = parseDuration(draft.dur);
  if (!draft.name && !min) return { error: 'Add what you did and for how long.' };
  const name = draft.name || 'Activity';
  return { log: { id: uid(), ts: Date.now(), date: draft.date, key: 'other', cat: 'other', name, data: { min, rpe: num(draft.rpe), notes: draft.notes || '' },
    summary: { headline: 'Movement counts.', stats: [min ? { k: 'Time', v: fmtClock(min) } : null, draft.rpe ? { k: 'Effort', v: `${draft.rpe}/10` } : null].filter(Boolean), items: [{ t: name, v: '', d: 'Logged as extra activity (doesn\'t change your plan).', kind: 'hold' }] }, before: null } };
}

/* =========================================================
   UI state & rendering
   ========================================================= */
const ui = { tab: 'today', draft: null, light: null, achDraft: null, sheetKind: null, planWk: null };
const avatarClass = id => (id === 'him' ? 'av-him' : 'av-her');
const initial = p => esc((p.name || '?').trim().charAt(0).toUpperCase());

function render() {
  const app = $('#app');
  if (!store.current || !store.profiles[store.current]) {
    $('#tabbar').hidden = true;
    app.innerHTML = renderPicker();
    return;
  }
  $('#tabbar').hidden = false;
  const views = { today: renderToday, plan: renderPlan, history: renderHistory, progress: renderProgress, settings: renderSettings };
  app.innerHTML = views[ui.tab]();
  $$('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  if (ui.tab === 'progress') wireCharts();
}

function renderPicker() {
  const card = p => {
    const wt = weightTrend(p);
    return `<button class="person" data-act="pick" data-id="${p.id}">
      <span class="avatar lg ${avatarClass(p.id)}">${initial(p)}</span>
      <span class="grow"><div class="pname">${esc(p.name)}</div>
      <div class="psub">${p.logs.length} workout${p.logs.length === 1 ? '' : 's'} logged${wt ? ` · ${r1(wt.current)} lb` : ''}</div></span>${chev}</button>`;
  };
  return `<div class="picker"><h1>Who's training?</h1><p class="lead">Pick your profile. This phone will remember it.</p>
    ${card(store.profiles.him)}${card(store.profiles.her)}
    <p class="foot">Your data stays on this phone. Rename profiles and back up in Settings.</p></div>`;
}

/* ---------- Today ---------- */
function isLight(p) {
  if (ui.light !== null) return ui.light;
  const ck = p.checkins[today()] || {};
  const wk = planWeek(today());
  return ck.feel === 'tired' || ck.feel === 'sore' || !!(wk && wk.recovery);
}
function renderRings(p, d) {
  const wc = weekCounts(p, d);
  const T = p.targets;
  const rings = p.id === 'him'
    ? [{ k: 'Run', n: wc.run, t: T.run, c: 'var(--c-run)' }, { k: 'Strength', n: wc.lift, t: T.lift, c: 'var(--c-lift)' }, { k: 'Ruck', n: wc.ruck, t: T.ruck || 1, c: 'var(--c-ruck)' }]
    : [{ k: 'Run', n: wc.run, t: T.run, c: 'var(--c-run)' }, { k: 'Strength', n: wc.lift, t: T.lift, c: 'var(--c-lift)' }, { k: 'Long run', n: wc.long ? 1 : 0, t: 1, c: 'var(--c-ruck)' }];
  const radii = [46, 34, 22];
  const svg = rings.map((r, i) => {
    const R = radii[i], C = 2 * Math.PI * R, frac = clamp(r.n / r.t, 0, 1);
    return `<circle cx="54" cy="54" r="${R}" stroke="${r.c}" stroke-opacity=".2" stroke-width="10"/>
      <circle cx="54" cy="54" r="${R}" stroke="${r.c}" stroke-width="10" stroke-dasharray="${C * frac} ${C}" transform="rotate(-90 54 54)" ${frac === 0 ? 'stroke-opacity="0"' : ''}/>`;
  }).join('');
  const s = streak(p);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart(d), i));
  const rec = reconcileWeek(p, weekStart(d), d);
  const strip = days.map((day, i) => {
    const cats = [...new Set(p.logs.filter(l => l.date === day).map(l => l.cat))];
    const pl = rec[i].plan;
    const planned = pl && pl.key !== 'rest' && ['today', 'planned', 'missed'].includes(rec[i].status);
    const dots = cats.length ? cats.slice(0, 3).map(c => `<span class="dot" style="--c:${CAT[c].color}"></span>`).join('')
      : planned ? `<span class="dot ring${rec[i].status === 'missed' ? ' missed' : ''}" style="--c:${CAT[catOf(p, pl.key)].color}"></span>` : '<span class="dot empty"></span>';
    return `<div><div class="d${day === d ? ' today' : ''}">${'MTWTFSS'[dow(day)]}</div><div class="dots">${dots}</div></div>`;
  }).join('');
  return `<div class="card"><div class="summary-card">
      <svg class="rings" viewBox="0 0 108 108" aria-hidden="true">${svg}</svg>
      <div class="ring-legend">
        ${rings.map(r => `<div class="lg-row"><span style="color:${r.c}">${r.k}</span><span class="n">${r.n}/${r.t}</span></div>`).join('')}
        <div class="streak-line">${s ? `🔥 ${s}-week streak` : `Streak starts at ${T.streak} sessions this week`} · ${wc.primary}/${weeklyGoal(p)} this week</div>
      </div></div>
      <div class="week-strip">${strip}</div></div>`;
}
function renderAchCheck(p, d) {
  const ck = p.checkins[d] || {};
  const base = achBaseline(p, d);
  if (ck.ach != null && ui.sheetKind !== 'ach-edit') {
    return `<div class="list" style="margin-top:16px"><button class="row plain" data-act="achedit">
      <span class="grow"><div class="title">Achilles this morning</div><div class="meta">${ck.ach}/10 · your usual is ${base}/10</div></span><span class="link">Edit</span></button></div>`;
  }
  const v = ui.achDraft ?? ck.ach ?? base;
  return `<div class="card checkin" style="margin-top:16px"><h3>Morning Achilles check</h3>
    <p>Pain or stiffness on your first steps today (0 none – 10 worst). Your usual: ${base}/10.</p>
    <div class="range-wrap"><input type="range" min="0" max="10" step="1" value="${v}" data-bind="achDraft"><output data-out="achDraft">${v}/10</output></div>
    <button class="btn tinted" data-act="saveach">Save</button></div>`;
}
function renderFeel(p, d) {
  const ck = p.checkins[d] || {};
  const opts = [['great', 'Great'], ['ok', 'OK'], ['tired', 'Tired'], ['sore', 'Sore']];
  return `<div class="section-title">How do you feel today?</div>
    <div class="chips" style="padding:0 4px">${opts.map(([k, l]) => `<button class="chip${ck.feel === k ? ' on' : ''}" data-act="feel" data-v="${k}">${l}</button>`).join('')}</div>`;
}
function renderFlag(f) {
  const sym = { red: '!', amber: '!', info: 'i', good: '✓' }[f.lvl];
  return `<div class="flag ${f.lvl}"><span class="fi">${sym}</span><div><div class="ft">${esc(f.t)}</div><div class="fd">${esc(f.d)}</div></div></div>`;
}
function renderRecCard(p, r) {
  const cat = catOf(p, r.key);
  const color = CAT[cat].color;
  if (r.key === 'rest') {
    return `<div class="card rec" style="--c:${color}"><div class="rec-top">${icon('rest', true)}<div><div class="eyebrow">Recovery</div><h2>Rest & Recover</h2></div></div>
      <p class="why">${esc(r.reason)}</p>
      <ul class="tips"><li>Easy 20–30 min walk</li><li>10 min mobility: calves, hips, T-spine</li><li>Protein at every meal, 7–9 h sleep</li></ul>
      <button class="btn tinted" data-act="start" data-key="core">Optional: 12-min core session</button></div>`;
  }
  const light = isLight(p);
  let preview = '';
  if (cat === 'lift') {
    const t = findTpl(p, r.key);
    preview = `<ul class="ex-preview">${t.items.filter(i => loaded(EX[i.ex]) && p.lifts[i.ex].w).slice(0, 4).map(i => `<li><b>${esc(EX[i.ex].name)}</b><span>${fmtLoad(EX[i.ex], p.lifts[i.ex].w)}</span></li>`).join('')}</ul>`;
  } else if (cat === 'run' || cat === 'ruck') {
    preview = `<p class="why">${esc(cardioTarget(p, r.key, light).text)}</p>`;
  }
  return `<div class="card rec" style="--c:${color}">
    <div class="rec-top">${icon(cat, true)}<div><div class="eyebrow">${CAT[cat].label}</div><h2>${esc(nameOf(p, r.key))}</h2></div></div>
    <p class="detail">${esc(sessionDetail(p, r.key, light))}</p>
    ${preview}
    <p class="why">${esc(r.reason)}</p>
    ${r.warn ? `<p class="warn">${esc(r.warn)}</p>` : ''}
    ${cat !== 'core' ? `<div class="toggle-row"><span>Lighter version (−10–20%)</span><button class="switch${light ? ' on' : ''}" data-act="light" aria-label="Lighter version"></button></div>` : ''}
    <button class="btn primary" data-act="start" data-key="${r.key}">Start</button></div>`;
}
function renderOption(p, r) {
  const cat = catOf(p, r.key);
  const detail = r.key === 'rest' ? 'Walk, mobility, sleep' : sessionDetail(p, r.key, isLight(p));
  const act = r.key === 'rest' ? 'data-act="restinfo"' : `data-act="start" data-key="${r.key}"`;
  return `<button class="row" ${act}>${icon(cat)}<span class="grow">
    <div class="title">${esc(nameOf(p, r.key))}</div>
    <div class="meta">${esc(detail)}</div>
    ${r.warn ? `<div class="warn-line">${esc(r.warn)}</div>` : `<div class="meta">${esc(r.reason)}</div>`}
    </span>${chev}</button>`;
}
function renderToday() {
  const p = P();
  const d = today();
  const recs = recommend(p, d);
  const flags = getFlags(p, d);
  const wt = weightTrend(p);
  const wk = planWeek(d);
  return `<header class="large"><div class="sub">${fmtDate(d, { weekday: 'long', month: 'long', day: 'numeric' })}${wk ? ` · Week ${wk.n} · ${wk.label}` : d < PLAN_START ? ' · Plan starts Mon, Dec 28' : ''}</div>
    <div class="row-between"><h1>Today</h1><span class="hdr-btns"><button class="round-btn" data-act="themetoggle" aria-label="Switch light or dark mode">${isDark() ? SUN : MOON}</button><button class="avatar ${avatarClass(p.id)}" data-act="switch" aria-label="Switch person">${initial(p)}</button></span></div></header>
    ${wk && wk.recovery ? `<div class="flag info" style="margin-bottom:12px"><span class="fi">i</span><div><div class="ft">Recovery week</div><div class="fd">Sessions are set about 10–20% lighter. Progressions pause and resume next week — this is where fitness sinks in.</div></div></div>` : ''}
    ${renderRings(p, d)}
    ${p.achillesMode ? renderAchCheck(p, d) : ''}
    ${renderFeel(p, d)}
    ${flags.length ? `<div class="section-title">Heads up</div><div class="flags">${flags.map(renderFlag).join('')}</div>` : ''}
    <div class="section-title">Recommended</div>
    ${renderRecCard(p, recs[0])}
    <div class="section-title">Or choose</div>
    <div class="list">${recs.slice(1).map(r => renderOption(p, r)).join('')}
      <button class="row" data-act="start" data-key="other">${icon('other')}<span class="grow"><div class="title">Other activity</div><div class="meta">Walk, bike, hike, sport…</div></span>${chev}</button>
    </div>
    <div class="list"><button class="row" data-act="weigh"><span class="icon" style="--c:var(--blue)"><svg viewBox="0 0 24 24">${ICONS.scale}</svg></span>
      <span class="grow"><div class="title">Log body weight</div><div class="meta">${wt ? `Trend ${r1(wt.current)} lb · ${wt.change <= 0 ? `${r1(-wt.change)} lb down` : `${r1(wt.change)} lb up`} since start` : 'No weigh-ins yet'}</div></span>${chev}</button></div>`;
}


/* ---------- Plan ---------- */
const SUN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24"><path d="M19.5 14.5A7.5 7.5 0 1 1 9.5 4.5a6 6 0 0 0 10 10z"/></svg>';
function currentPlanWeekStart() {
  const t = today();
  if (t < PLAN_START) return PLAN_START;
  if (t > PLAN_END) return weekStart(PLAN_END);
  return weekStart(t);
}
const STATUS_BADGE = {
  done: ['Done', 'good'], moved: ['Done', 'good'], missed: ['Missed', 'bad'], skipped: ['Skipped', 'muted'],
  today: ['Today', 'now'], planned: ['', ''], rest: ['', ''], none: ['', ''],
};
function renderPlan() {
  const p = P();
  const ws = ui.planWk || currentPlanWeekStart();
  const wk = planWeek(ws);
  const days = reconcileWeek(p, ws);
  const first = ws <= PLAN_START, last = addDays(ws, 7) > PLAN_END;
  const isCur = ws === currentPlanWeekStart();
  const counts = { run: 0, lift: 0, ruck: 0 };
  days.forEach(d => { if (d.plan && !d.plan.optional && !d.plan.addon) { const c = catOf(p, d.plan.key); if (counts[c] != null) counts[c]++; } });
  const doneN = days.filter(d => d.status === 'done' || d.status === 'moved').length;
  const planN = days.filter(d => d.plan && d.plan.key !== 'rest' && !d.plan.optional).length;
  // (core add-on counts toward done/planned but not toward run/strength counts)
  const hasOv = days.some(d => p.plan.overrides[d.date]);
  const rows = days.map(d => {
    const key = d.plan ? d.plan.key : 'rest';
    const cat = catOf(p, key);
    const [badge, cls] = STATUS_BADGE[d.status] || ['', ''];
    const doneTxt = d.status === 'moved' && d.doneOn ? `Done ${DAY_NAMES[dow(d.doneOn.date)]} as ${d.doneOn.name}` :
      d.status === 'done' && d.doneOn && d.doneOn.key !== key ? `Did ${d.doneOn.name}` : '';
    const extras = d.logs.filter(l => !days.some(x => x.doneOn && x.doneOn.id === l.id));
    const meta = [key === 'rest' ? 'Walk, mobility, sleep' : sessionDetail(p, key, wk && wk.recovery), d.plan && d.plan.optional ? 'optional' : '', d.plan && d.plan.moved ? 'changed' : ''].filter(Boolean).join(' · ');
    return `<button class="row plan-row${d.date === today() ? ' is-today' : ''}" data-act="planday" data-date="${d.date}">
      <span class="pday"><b>${DAY_NAMES[dow(d.date)]}</b><span>${parseYmd(d.date).getDate()}</span></span>
      ${icon(cat)}<span class="grow"><div class="title">${esc(nameOf(p, key))}</div><div class="meta">${esc(meta)}</div>
      ${doneTxt ? `<div class="meta ok">${esc(doneTxt)}</div>` : ''}${extras.length ? `<div class="meta">+ ${extras.map(l => esc(l.name)).join(', ')}</div>` : ''}</span>
      ${badge ? `<span class="badge ${cls}">${badge}</span>` : ''}${chev}</button>`;
  }).join('');
  return `<header class="large"><h1>Plan</h1></header>
    <div class="weeknav card">
      <button class="nav-btn" data-act="wk" data-d="-1" ${first ? 'disabled' : ''} aria-label="Previous week">‹</button>
      <div class="wk-mid"><div class="wk-title">Week ${wk.n} of ${PLAN_WEEKS} · ${wk.label}</div>
        <div class="wk-dates">${fmtDate(ws, { month: 'short', day: 'numeric' })} – ${fmtDate(addDays(ws, 6), { month: 'short', day: 'numeric', year: 'numeric' })}</div>
        <div class="wk-sum">${doneN}/${planN} done · ${counts.run} run${counts.run === 1 ? '' : 's'} · ${counts.lift} strength${counts.ruck ? ` · ${counts.ruck} ruck` : ''}</div></div>
      <button class="nav-btn" data-act="wk" data-d="1" ${last ? 'disabled' : ''} aria-label="Next week">›</button>
    </div>
    ${!isCur ? `<button class="link" style="display:block;margin:10px auto 0" data-act="wk0">Back to this week</button>` : ''}
    <div class="list" style="margin-top:14px">${rows}</div>
    <p class="section-foot">Tap a day to change it or swap it with another day. The Today screen follows the plan first, but you can always pick something else — whatever you log counts toward the week.</p>
    ${hasOv ? `<button class="btn tinted" data-act="resetweek" data-ws="${ws}">Reset this week to the default plan</button>` : ''}
    <div class="section-title">How the year is built</div>
    <div class="card" style="font-size:15px;color:var(--text-2)">Repeating 4-week blocks: <b style="color:var(--text)">3 build weeks</b> (weights and run times progress) then <b style="color:var(--text)">1 recovery week</b> (about 10–20% lighter, no progression). ${p.id === 'him' ? 'Steady runs replace Thursday\'s easy run in build weeks 2–3. Runs stay on alternate days for your Achilles.' : 'A steady run replaces Tuesday\'s easy run in build week 3. Friday\'s easy run is optional.'}</div>`;
}
function openPlanDay(date) {
  const p = P();
  const pl = getPlan(p, date);
  if (!pl) return;
  const def = defaultPlan(p, date);
  const ws = weekStart(date);
  const keys = [...TEMPLATES[p.id].map(t => t.id), 'easy', 'long', 'steady', 'ruck', 'core', 'rest'];
  const opts = keys.map(k => `<button class="row" data-act="setplan" data-date="${date}" data-key="${k}">${icon(catOf(p, k))}
    <span class="grow"><div class="title">${esc(nameOf(p, k))}</div><div class="meta">${esc(k === 'rest' ? 'Recovery day' : sessionDetail(p, k, false))}</div></span>
    ${k === pl.key ? '<span class="check-mark">✓</span>' : ''}</button>`).join('');
  const swaps = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter(x => x !== date).map(x => {
    const o = getPlan(p, x);
    return `<button class="chip" data-act="swapplan" data-a="${date}" data-b="${x}">${DAY_NAMES[dow(x)]} · ${esc(nameOf(p, o.key))}</button>`;
  }).join('');
  openSheet(fmtDate(date), `
    <div class="target-box" style="--c:${CAT[catOf(p, pl.key)].color}"><div class="big">${esc(nameOf(p, pl.key))}</div>
      <div class="small">${pl.moved ? `Changed from ${esc(nameOf(p, def.key))}. ` : ''}${date === today() && pl.key !== 'rest' ? 'Planned for today.' : ''}</div></div>
    ${date === today() && pl.key !== 'rest' ? `<button class="btn primary" data-act="start" data-key="${pl.key}">Start now</button>` : ''}
    <div class="section-title">Swap with another day</div><div class="chips">${swaps}</div>
    <div class="section-title">Or change this day to</div><div class="list">${opts}</div>
    ${pl.moved ? `<button class="btn tinted" data-act="resetday" data-date="${date}">Reset to ${esc(nameOf(p, def.key))}</button>` : ''}
  `, { right: 'done', kind: 'planday' });
}
function setPlanDay(p, date, key) {
  const def = defaultPlan(p, date);
  if (def && def.key === key && !def.optional) delete p.plan.overrides[date];
  else p.plan.overrides[date] = key;
}
function swapWarning(p, ws) {
  if (!p.achillesMode) return null;
  const runs = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter(d => catOf(p, getPlan(p, d).key) === 'run');
  for (let i = 1; i < runs.length; i++) if (daysBetween(runs[i - 1], runs[i]) === 1) return 'Heads up: that puts two runs back to back. Alternate days are kinder to your Achilles.';
  return null;
}

/* ---------- Theme ---------- */
function isDark() {
  if (store.theme === 'dark') return true;
  if (store.theme === 'light') return false;
  const attr = document.documentElement.dataset.theme;
  if (attr === 'dark') return true;
  if (attr === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}
let themeSet = false;
function applyTheme() {
  const root = document.documentElement;
  if (store.theme === 'system') { if (themeSet) { root.removeAttribute('data-theme'); themeSet = false; } }
  else { root.dataset.theme = store.theme; themeSet = true; }
  const bg = isDark() ? '#000000' : '#f2f2f7';
  $$('meta[name="theme-color"]').forEach(m => { if (store.theme === 'system') m.setAttribute('content', m.media && m.media.includes('dark') ? '#000000' : '#f2f2f7'); else m.setAttribute('content', bg); });
}

/* ---------- Sheets ---------- */
function openSheet(title, body, { right = null, kind = null } = {}) {
  ui.sheetKind = kind;
  const root = $('#sheet-root');
  root.innerHTML = `<div class="overlay" data-act="close"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-head">${right === 'done' ? '<span style="min-width:64px"></span>' : '<button data-act="close">Cancel</button>'}<div class="t">${esc(title)}</div>
      <button class="right" data-act="${right === 'done' ? 'close' : 'finish'}">${right === 'done' ? 'Done' : right ? esc(right) : ''}</button></div>
      <div class="sheet-body">${body}</div></div>`;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('open')));
}
function closeSheet() {
  const root = $('#sheet-root');
  root.classList.remove('open');
  document.body.style.overflow = '';
  ui.draft = null; ui.sheetKind = null;
  setTimeout(() => { if (!root.classList.contains('open')) root.innerHTML = ''; }, 320);
}

const rpeWords = v => ({ 1: 'Very easy', 2: 'Easy', 3: 'Easy', 4: 'Comfortable', 5: 'Steady', 6: 'Moderate', 7: 'Hard · 3 reps left', 8: 'Very hard · 2 left', 9: 'Max-ish · 1 left', 10: 'All out' }[v] || '');
function rangeRow(label, bind, val, min, max, hint, fmt = 'rpe') {
  const out = fmt === 'rpe' ? `${val} · ${rpeWords(val)}` : `${val}/10`;
  return `<div class="frow col"><label>${label}${hint ? `<span class="hint">${hint}</span>` : ''}</label>
    <div class="range-wrap"><input type="range" min="${min}" max="${max}" step="1" value="${val}" data-bind="${bind}" data-fmt="${fmt}"><output data-out="${bind}" style="min-width:150px">${out}</output></div></div>`;
}
function dateRow(d) {
  return `<div class="frow"><label>Date</label><input type="date" value="${d}" max="${today()}" data-bind="date"></div>`;
}

function startSession(key) {
  const p = P();
  const cat = catOf(p, key);
  const light = isLight(p) && cat !== 'core';
  if (cat === 'lift' || cat === 'core') {
    const tpl = findTpl(p, key);
    const draft = { type: 'lift', key, date: today(), light, rpe: 7, notes: '', ex: {} };
    for (const i of tpl.items) {
      const ex = EX[i.ex], st = p.lifts[i.ex];
      let w = st.w;
      if (light && loaded(ex) && w > 0) w = ex.equip === 'db' ? prevLoad(ex, w) : Math.max(ex.equip === 'bar' ? 45 : 5, round5(w * 0.9));
      draft.ex[i.ex] = { w: loaded(ex) ? String(w) : '', reps: Array(i.sets).fill('') };
    }
    ui.draft = draft;
    openSheet(tpl.name, renderLiftSheet(p, tpl, draft), { right: 'Finish', kind: 'lift' });
  } else if (cat === 'run' || cat === 'ruck') {
    const t = cardioTarget(p, key, light);
    ui.draft = { type: 'cardio', key, date: today(), light, dur: '', mi: '', hr: '', rpe: key === 'steady' ? 6 : 4, ach: p.achillesMode ? achBaseline(p, today()) : null, lb: key === 'ruck' ? String(p.cardio.ruckLb) : '', notes: '', targetMin: t.min, targetMi: t.mi };
    openSheet(nameOf(p, key), renderCardioSheet(p, key, t, ui.draft), { right: 'Finish', kind: 'cardio' });
  } else if (key === 'other') {
    ui.draft = { type: 'other', key, date: today(), name: '', dur: '', rpe: 4, notes: '' };
    openSheet('Other Activity', renderOtherSheet(ui.draft), { right: 'Save', kind: 'other' });
  }
}
function renderLiftSheet(p, tpl, draft) {
  let html = `<div class="target-box" style="--c:${CAT[tpl.cat].color}"><div class="big">${esc(tpl.name)}</div>
    <div class="small">${tpl.cat === 'core' ? 'Slow and controlled. Exhale on the effort.' : 'Supersets: alternate the paired moves, ~60–90 s rest between rounds. Main lift: rest ~2 min.'}${draft.light ? ' <b>Lighter version:</b> weights pre-set ~10% lower.' : ''}</div></div>`;
  const groups = {};
  tpl.items.forEach(i => { (groups[i.g] = groups[i.g] || []).push(i); });
  Object.keys(groups).forEach((g, gi) => {
    const items = groups[g];
    const letter = String.fromCharCode(65 + gi);
    if (items.length > 1) html += `<div class="ss-label">Superset ${letter}</div>`;
    items.forEach((i, ii) => {
      const ex = EX[i.ex], st = p.lifts[i.ex], d = draft.ex[i.ex];
      const last = lastLiftData(p, i.ex);
      const u = unitOf(ex);
      const lastTxt = last ? `Last (${fmtDate(last.date, { month: 'short', day: 'numeric' })}): <b>${loaded(ex) ? `${last.w || 'BW'} × ` : ''}${last.reps.map(r => r + u).join(' · ')}</b>` : 'First time — pick a weight you could do 2–3 more reps with.';
      const ph = ex.equip === 'bw' || ex.equip === 'time' ? st.t : i.hi;
      html += `<div class="ex-card"><div class="ex-head"><span class="tag">${letter}${items.length > 1 ? ii + 1 : ''}</span>
        <div><div class="ex-name">${esc(ex.name)}</div><div class="ex-target">${targetText(i, st)}</div></div></div>
        <div class="ex-cue">${esc(ex.cue)}</div><div class="ex-last">${lastTxt}</div>
        <div class="inputs">
          ${loaded(ex) ? `<label class="field w">${ex.equip === 'db' ? 'lb each' : 'lb'}<input inputmode="decimal" data-bind="w" data-ex="${i.ex}" value="${esc(d.w)}"></label>` : ''}
          ${d.reps.map((v, k) => `<label class="field r">Set ${k + 1}<input inputmode="numeric" placeholder="${ph}" data-bind="rep" data-ex="${i.ex}" data-i="${k}" value="${esc(v)}"></label>`).join('')}
          <button class="chip" data-act="fill" data-ex="${i.ex}" data-v="${ph}">All ${ph}${u}</button>
        </div></div>`;
    });
  });
  html += `<div class="form">${dateRow(draft.date)}${rangeRow('Session effort', 'rpe', draft.rpe, 1, 10, 'How hard was the whole session?')}
    <div class="frow col"><label>Notes</label><textarea data-bind="notes" placeholder="Optional"></textarea></div></div>
    <button class="btn primary" data-act="finish">Finish workout</button>`;
  return html;
}
function renderCardioSheet(p, key, t, draft) {
  const isRuck = key === 'ruck';
  const big = isRuck ? `${t.mi} mi · ${t.lb} lb vest` : `${t.min} min · ≈ ${fmtMi(r1(t.mi))} mi`;
  return `<div class="target-box" style="--c:${CAT[isRuck ? 'ruck' : 'run'].color}"><div class="big">${big}</div><div class="small">${esc(t.text)}${draft.light ? ' <b>Lighter version.</b>' : ''}</div></div>
    <div class="form">
      ${dateRow(draft.date)}
      <div class="frow"><label>Time<span class="hint">mm:ss or h:mm:ss</span></label><input inputmode="decimal" placeholder="${isRuck ? '58:00' : fmtClock(t.min)}" data-bind="dur"></div>
      <div class="frow"><label>Distance (mi)</label><input inputmode="decimal" placeholder="${isRuck ? t.mi : fmtMi(r1(t.mi))}" data-bind="mi"></div>
      <div class="frow"><label>Avg heart rate<span class="hint">optional</span></label><input inputmode="numeric" placeholder="bpm" data-bind="hr"></div>
      ${isRuck ? `<div class="frow"><label>Vest weight (lb)</label><input inputmode="numeric" value="${esc(draft.lb)}" data-bind="lb"></div>` : ''}
      ${rangeRow('Effort (RPE)', 'rpe', draft.rpe, 1, 10, isRuck ? 'Aim ≤ 6' : `Aim ≤ ${RUNS[key].rpeCap}`)}
      ${p.achillesMode ? rangeRow('Achilles pain during', 'ach', draft.ach, 0, 10, 'Up to 5/10 is OK if it settles by morning', 'pain') : ''}
      <div class="frow col"><label>Notes</label><textarea data-bind="notes" placeholder="Route, weather, how it felt"></textarea></div>
    </div>
    <button class="btn primary" data-act="finish">Finish ${isRuck ? 'ruck' : 'run'}</button>`;
}
function renderOtherSheet(draft) {
  return `<div class="form">${dateRow(draft.date)}
    <div class="frow"><label>Activity</label><input data-bind="name" placeholder="Walk, bike, hike…"></div>
    <div class="frow"><label>Time<span class="hint">minutes or mm:ss</span></label><input inputmode="decimal" placeholder="30" data-bind="dur"></div>
    ${rangeRow('Effort', 'rpe', draft.rpe, 1, 10)}
    <div class="frow col"><label>Notes</label><textarea data-bind="notes" placeholder="Optional"></textarea></div></div>
    <button class="btn primary" data-act="finish">Save</button>`;
}
function openWeigh() {
  const p = P();
  const wt = weightTrend(p);
  ui.draft = { type: 'weigh', date: today(), lbs: '' };
  openSheet('Body Weight', `<div class="form">${dateRow(today())}
    <div class="frow"><label>Weight (lb)</label><input inputmode="decimal" placeholder="${wt ? r1(wt.last.lbs) : ''}" data-bind="lbs"></div></div>
    <p class="section-foot">Best: first thing in the morning, after the bathroom, before eating. The app uses a 7-day average so daily swings don't matter.</p>
    <button class="btn primary" data-act="finish">Save</button>`, { right: 'Save', kind: 'weigh' });
}
function renderSummary(p, log, fromHistory) {
  const cat = log.cat;
  const s = log.summary || { stats: [], items: [] };
  const wc = weekCounts(p, log.date);
  const st = streak(p);
  return `<div class="sum-hero" style="--c:${CAT[cat]?.color || 'var(--c-other)'}">
      <div class="check"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <h2>${esc(log.name)}</h2><div class="sub">${fmtDate(log.date, { weekday: 'long', month: 'long', day: 'numeric' })}${log.light ? ' · lighter version' : ''}</div>
      ${s.headline ? `<p class="headline">${esc(s.headline)}</p>` : ''}</div>
    ${s.stats?.length ? `<div class="stats">${s.stats.map(x => `<div class="stat"><div class="k">${esc(x.k)}</div><div class="v">${esc(x.v)}</div></div>`).join('')}</div>` : ''}
    ${s.items?.length ? `<div class="section-title">Feedback & next time</div><div class="list">${s.items.map(x => `<div class="item">
      ${x.t ? `<div class="it-top"><span class="it-t">${esc(x.t)}</span><span class="it-v">${esc(x.v || '')}</span></div>` : ''}
      <div class="it-d ${x.kind || ''}">${x.kind === 'up' ? '▲ ' : x.kind === 'down' ? '▼ ' : ''}${esc(x.d)}</div></div>`).join('')}</div>` : ''}
    ${log.data?.notes ? `<div class="section-title">Notes</div><div class="card" style="font-size:15px">${esc(log.data.notes)}</div>` : ''}
    ${!fromHistory ? `<div class="section-title">This week</div><div class="card" style="font-size:15px">${wc.primary}/${weeklyGoal(p)} sessions · ${st ? `🔥 ${st}-week streak` : `${Math.max(0, p.targets.streak - wc.primary)} more to keep a streak going`}</div>` : ''}
    ${fromHistory ? `<button class="btn danger" data-act="dellog" data-id="${log.id}">Delete this entry</button>` : `<button class="btn primary" data-act="close">Done</button>`}`;
}

/* ---------- History ---------- */
function logMetric(l) {
  const d = l.data || {};
  if (l.cat === 'run') return [d.mi ? `${fmtMi(d.mi)} mi` : null, d.min ? fmtClock(d.min) : null, d.pace ? fmtPace(d.pace) : null].filter(Boolean).join(' · ');
  if (l.cat === 'ruck') return [d.mi ? `${fmtMi(d.mi)} mi` : null, d.lb ? `${d.lb} lb` : null, d.min ? fmtClock(d.min) : null].filter(Boolean).join(' · ');
  if (l.cat === 'lift') return d.volume ? `${Math.round(d.volume).toLocaleString()} lb volume` : 'Strength';
  if (l.cat === 'core') return 'Core & pelvic floor';
  return d.min ? fmtClock(d.min) : '';
}
function renderHistory() {
  const p = P();
  const logs = p.logs.slice().sort(byDate).reverse();
  if (!logs.length) return `<header class="large"><h1>History</h1></header><div class="card empty">No workouts yet. Your first one will show up here.</div>`;
  const weeks = {};
  for (const l of logs) (weeks[weekStart(l.date)] = weeks[weekStart(l.date)] || []).push(l);
  return `<header class="large"><h1>History</h1></header>` + Object.entries(weeks).map(([wk, ls]) => {
    const prim = ls.filter(l => PRIMARY.includes(l.cat)).length;
    return `<div class="section-title">Week of ${fmtDate(wk, { month: 'short', day: 'numeric' })} · ${prim}/${weeklyGoal(p)}</div>
      <div class="list">${ls.map(l => `<button class="row" data-act="viewlog" data-id="${l.id}">${icon(l.cat)}
        <span class="grow"><div class="title">${esc(l.name)}${l.light ? ' <span class="meta">(light)</span>' : ''}</div><div class="meta">${fmtDate(l.date)} · ${esc(logMetric(l))}</div></span>${chev}</button>`).join('')}</div>`;
  }).join('');
}

/* ---------- Progress & charts ---------- */
const CHARTS = {};
function niceTicks(min, max, n = 3) {
  const span = max - min || 1;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || step0;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}
/** Line chart. pts: [{x: dateStr, y, raw?}] */
function lineChart(id, pts, { goal = null, unit = '', yPad = 2, raw = null } = {}) {
  const W = 340, H = 170, L = 34, R = 10, Tp = 10, B = 22;
  if (pts.length < 2) return `<div class="empty">Log a few more entries to see the trend.</div>`;
  const xs = pts.map(p => parseYmd(p.x).getTime());
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const allY = pts.map(p => p.y).concat(raw ? raw.map(r => r.y) : []).concat(goal != null ? [goal] : []);
  let y0 = Math.min(...allY) - yPad, y1 = Math.max(...allY) + yPad;
  const X = t => L + ((t - x0) / (x1 - x0 || 1)) * (W - L - R);
  const Y = v => Tp + (1 - (v - y0) / (y1 - y0 || 1)) * (H - Tp - B);
  const ticks = niceTicks(y0, y1, 3);
  let svg = ticks.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text class="axis-t" x="${L - 6}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`).join('');
  svg += `<text class="axis-t" x="${L}" y="${H - 4}">${fmtDate(pts[0].x, { month: 'short', day: 'numeric' })}</text>
    <text class="axis-t" x="${W - R}" y="${H - 4}" text-anchor="end">${fmtDate(pts[pts.length - 1].x, { month: 'short', day: 'numeric' })}</text>`;
  if (goal != null) svg += `<line class="goal" x1="${L}" x2="${W - R}" y1="${Y(goal)}" y2="${Y(goal)}"/><text class="goal-t" x="${W - R}" y="${Y(goal) - 5}" text-anchor="end">Goal ${goal}</text>`;
  if (raw) svg += raw.map(r => `<circle class="pt" cx="${X(parseYmd(r.x).getTime())}" cy="${Y(r.y)}" r="4"/>`).join('');
  svg += `<path class="line" d="${pts.map((p, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(p.y).toFixed(1)}`).join('')}"/>`;
  const last = pts[pts.length - 1];
  svg += `<circle cx="${X(xs[xs.length - 1])}" cy="${Y(last.y)}" r="4.5" fill="var(--chart)" stroke="var(--card)" stroke-width="2"/>`;
  CHARTS[id] = pts.map((p, i) => ({ cx: X(xs[i]), cy: Y(p.y), label: `${fmtDate(p.x, { month: 'short', day: 'numeric' })}: ${p.label ?? p.y}${unit}` }));
  svg += `<rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}" data-chart="${id}" data-kind="line"/>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" data-w="${W}" role="img">${svg}</svg>`;
}
/** Bar chart. bars: [{label, v, tip, cur}] */
function barChart(id, bars, { unit = '' } = {}) {
  const W = 340, H = 150, L = 30, R = 6, Tp = 10, B = 22;
  const max = Math.max(1, ...bars.map(b => b.v));
  const ticks = niceTicks(0, max, 3);
  const top = Math.max(max, ticks[ticks.length - 1]);
  const Y = v => Tp + (1 - v / top) * (H - Tp - B);
  const bw = (W - L - R) / bars.length;
  let svg = ticks.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text class="axis-t" x="${L - 6}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`).join('');
  CHARTS[id] = [];
  bars.forEach((b, i) => {
    const x = L + i * bw + bw * 0.2, w = bw * 0.6, y = Y(b.v), h = Y(0) - y;
    if (b.v > 0) {
      const rr = Math.min(4, w / 2, h);
      svg += `<path class="bar${b.cur ? ' cur' : ''}" d="M${x},${Y(0)} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${Y(0)} Z"/>`;
    }
    svg += `<text class="axis-t" x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${esc(b.label)}</text>`;
    CHARTS[id].push({ cx: x + w / 2, cy: Math.min(y, Y(0) - 2), label: b.tip });
    svg += `<rect class="hit" x="${L + i * bw}" y="0" width="${bw}" height="${H}" data-chart="${id}" data-i="${i}" data-kind="bar"/>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">${svg}</svg>`;
}
function wireCharts() {
  $$('.chart-card').forEach(card => {
    const tip = card.querySelector('.chart-tip');
    if (!tip) return;
    const show = (e) => {
      const hit = e.target.closest('[data-chart]');
      if (!hit) return;
      const svg = hit.ownerSVGElement;
      const data = CHARTS[hit.dataset.chart];
      if (!data || !data.length) return;
      const box = svg.getBoundingClientRect();
      const scale = box.width / svg.viewBox.baseVal.width;
      let d;
      if (hit.dataset.kind === 'bar') d = data[+hit.dataset.i];
      else {
        const pt = e.touches ? e.touches[0] : e;
        const vx = (pt.clientX - box.left) / scale;
        d = data.reduce((a, b) => (Math.abs(b.cx - vx) < Math.abs(a.cx - vx) ? b : a));
      }
      const cb = card.getBoundingClientRect();
      tip.textContent = d.label;
      tip.style.left = `${clamp(box.left - cb.left + d.cx * scale, 60, cb.width - 60)}px`;
      tip.style.top = `${box.top - cb.top + d.cy * scale - 6}px`;
      tip.classList.add('on');
    };
    const hide = () => tip.classList.remove('on');
    card.addEventListener('pointermove', show);
    card.addEventListener('pointerdown', show);
    card.addEventListener('pointerleave', hide);
  });
}
function renderProgress() {
  const p = P();
  const d = today();
  const wt = weightTrend(p);
  let html = `<header class="large"><h1>Progress</h1></header>`;

  // Body weight
  if (wt) {
    const lost = r1(p.startWeight - wt.current);
    html += `<div class="section-title">Body weight</div><div class="chart-card">
      <div class="ch-head"><div><span class="ch-big">${r1(wt.current)}</span> <span class="ch-unit">lb (7-day avg)</span></div><button class="link" data-act="weigh">Add</button></div>
      <div class="ch-sub">${lost >= 0 ? `${lost} lb down` : `${-lost} lb up`} from ${p.startWeight}${wt.rate != null ? ` · ${wt.rate <= 0 ? '' : '+'}${r1(wt.rate)} lb/wk` : ''}</div>
      ${lineChart('bw', wt.pts.slice(-60).map(x => ({ x: x.date, y: r1(x.avg), label: `${r1(x.avg)} avg (${x.lbs} logged)` })), { unit: ' lb', raw: wt.pts.slice(-60).map(x => ({ x: x.date, y: x.lbs })) })}
      <div class="chart-tip"></div></div>
      <p class="section-foot">Line: 7-day average. Dots: individual weigh-ins. If you're losing, a pace of about 0.5–1% of body weight per week protects muscle.</p>`;
  }

  // Weekly sessions
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(weekStart(d), -7 * (7 - i)));
  const goal = weeklyGoal(p);
  const bars = weeks.map(wk => {
    const n = p.logs.filter(l => PRIMARY.includes(l.cat) && weekStart(l.date) === wk).length;
    return { label: fmtDate(wk, { month: 'numeric', day: 'numeric' }), v: n, tip: `Week of ${fmtDate(wk, { month: 'short', day: 'numeric' })}: ${n}/${goal}`, cur: wk === weekStart(d) };
  });
  const st = streak(p);
  html += `<div class="section-title">Consistency</div><div class="chart-card">
    <div class="ch-head"><div><span class="ch-big">${st}</span> <span class="ch-unit">week streak${st ? ' 🔥' : ''}</span></div></div>
    <div class="ch-sub">Sessions per week (run, ruck, strength). Plan: ${goal}/week; streak counts weeks with ${p.targets.streak}+.</div>
    ${barChart('wk', bars)}<div class="chart-tip"></div></div>`;

  // Running minutes per week + pace
  const runBars = weeks.map(wk => {
    const ls = p.logs.filter(l => (l.cat === 'run') && weekStart(l.date) === wk);
    const m = Math.round(ls.reduce((s, l) => s + (l.data?.min || 0), 0));
    const miles = r1(ls.reduce((s, l) => s + (l.data?.mi || 0), 0));
    return { label: fmtDate(wk, { month: 'numeric', day: 'numeric' }), v: m, tip: `${m} min · ${miles} mi`, cur: wk === weekStart(d) };
  });
  const paced = p.logs.filter(l => (l.key === 'easy' || l.key === 'long') && l.data?.pace).sort(byDate);
  html += `<div class="section-title">Running</div><div class="chart-card">
    <div class="ch-head"><div><span class="ch-big">${paced.length ? fmtClock(easyPace(p)) : '—'}</span> <span class="ch-unit">/mi recent easy pace</span></div></div>
    <div class="ch-sub">Targets: easy ${p.cardio.easy} min · long ${p.cardio.long} min · steady ${p.cardio.steady} min${p.targets.ruck || p.id === 'him' ? ` · ruck ${p.cardio.ruckMi} mi` : ''}</div>
    ${barChart('run', runBars)}<div class="chart-tip"></div></div>
    <p class="section-foot">Minutes run per week. Steady improvement = same easy effort, gradually faster pace or lower heart rate.</p>`;

  // Achilles
  if (p.achillesMode) {
    const ach = Object.entries(p.checkins).filter(([, c]) => c.ach != null).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-42).map(([x, c]) => ({ x, y: c.ach, label: `${c.ach}/10` }));
    html += `<div class="section-title">Achilles (morning)</div><div class="chart-card">
      <div class="ch-head"><div><span class="ch-big">${achBaseline(p, addDays(d, 1))}</span> <span class="ch-unit">/10 typical</span></div></div>
      <div class="ch-sub">Status: ${{ green: 'settled', amber: 'watch it', red: 'back off' }[achStatus(p, d)]}. Goal: a flat or falling line.</div>
      ${lineChart('ach', ach, { yPad: 1, unit: '' })}<div class="chart-tip"></div></div>`;
  }

  // Lifts
  const seen = new Set();
  const rows = [];
  for (const t of TEMPLATES[p.id]) for (const i of t.items) {
    const ex = EX[i.ex];
    if (seen.has(i.ex) || !loaded(ex) || ex.equip === 'kb') continue;
    seen.add(i.ex);
    const st = p.lifts[i.ex];
    const delta = st.w - (st.start ?? i.start);
    rows.push(`<tr><td>${esc(ex.name)}</td><td class="n">${fmtLoad(ex, st.w)}</td><td class="d ${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}">${delta > 0 ? '+' : ''}${delta || '—'}</td></tr>`);
  }
  html += `<div class="section-title">Working weights</div><div class="list"><table class="lifts">${rows.join('')}</table></div>
    <p class="section-foot">Change since you started. Edit any weight in Settings.</p>`;
  return html;
}

/* ---------- Settings ---------- */
function stepper(k, v) {
  return `<div class="stepper"><button data-act="step" data-k="${k}" data-d="-1" aria-label="Less">−</button><span>${v}</span><button data-act="step" data-k="${k}" data-d="1" aria-label="More">+</button></div>`;
}
function renderSettings() {
  const p = P();
  const T = p.targets, c = p.cardio;
  const seen = new Set();
  const weightRows = [];
  for (const t of allTemplates(p)) for (const i of t.items) {
    const ex = EX[i.ex];
    if (seen.has(i.ex) || !loaded(ex)) continue;
    seen.add(i.ex);
    weightRows.push(`<div class="frow"><label>${esc(ex.name)}<span class="hint">${ex.equip === 'db' ? 'lb per hand' : ex.equip === 'kb' ? 'kettlebell lb' : 'lb'}</span></label><input inputmode="decimal" value="${p.lifts[i.ex].w}" data-set="lift:${i.ex}"></div>`);
  }
  return `<header class="large"><h1>Settings</h1></header>
    <div class="section-title">Appearance</div>
    <div class="seg" role="radiogroup" aria-label="Appearance">${[['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button role="radio" aria-checked="${store.theme === k}" class="${store.theme === k ? 'on' : ''}" data-act="theme" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="section-title">Profile</div><div class="form">
      <div class="frow"><label>Name</label><input value="${esc(p.name)}" data-set="name"></div>
      <div class="frow"><label>Starting weight (lb)</label><input inputmode="decimal" value="${p.startWeight}" data-set="startWeight"></div>
      <div class="frow"><label>Achilles tracking<span class="hint">Morning check-in, pain-guided runs</span></label><button class="switch${p.achillesMode ? ' on' : ''}" data-act="toggleach" aria-label="Achilles tracking"></button></div>
    </div>
    <div class="section-title">Weekly plan</div><div class="form">
      <div class="frow"><label>Runs</label>${stepper('run', T.run)}</div>
      <div class="frow"><label>Runs (max)<span class="hint">extra runs are optional</span></label>${stepper('runMax', T.runMax)}</div>
      <div class="frow"><label>Strength days</label>${stepper('lift', T.lift)}</div>
      <div class="frow"><label>Rucks</label>${stepper('ruck', T.ruck || 0)}</div>
      <div class="frow"><label>Streak needs<span class="hint">sessions per week</span></label>${stepper('streak', T.streak)}</div>
    </div>
    <div class="section-title">Cardio targets</div><div class="form">
      <div class="frow"><label>Easy run (min)</label><input inputmode="numeric" value="${c.easy}" data-set="cardio:easy"></div>
      <div class="frow"><label>Long run (min)<span class="hint">45 minimum</span></label><input inputmode="numeric" value="${c.long}" data-set="cardio:long"></div>
      <div class="frow"><label>Steady run (min)</label><input inputmode="numeric" value="${c.steady}" data-set="cardio:steady"></div>
      <div class="frow"><label>Ruck distance (mi)</label><input inputmode="decimal" value="${c.ruckMi}" data-set="cardio:ruckMi"></div>
      <div class="frow"><label>Ruck cap (mi)</label><input inputmode="decimal" value="${c.ruckCap}" data-set="cardio:ruckCap"></div>
      <div class="frow"><label>Vest weight (lb)</label><input inputmode="numeric" value="${c.ruckLb}" data-set="cardio:ruckLb"></div>
    </div>
    <div class="section-title">Working weights</div><div class="form">${weightRows.join('')}</div>
    <p class="section-foot">The app moves these automatically. Override any time.</p>
    <div class="section-title">Equipment (shared)</div><div class="form">
      <div class="frow col"><label>Dumbbells you own (lb)<span class="hint">Used to pick the next dumbbell jump</span></label><input style="text-align:left;width:100%" value="${dbs().join(', ')}" data-set="dbs"></div>
    </div>
    <div class="section-title">Data on this phone</div><div class="list">
      <button class="row plain" data-act="export"><span class="grow title" style="color:var(--blue)">Back up (export file)</span></button>
      <button class="row plain" data-act="import"><span class="grow title" style="color:var(--blue)">Restore from backup…</span></button>
      <button class="row plain" data-act="switch"><span class="grow title" style="color:var(--blue)">Switch person</span></button>
      <button class="row plain" data-act="reset"><span class="grow title" style="color:var(--red)">Reset ${esc(p.name)}'s data</span></button>
    </div>
    <input type="file" id="importFile" accept="application/json,.json" hidden>
    <p class="about">Duo Fit ${APP_VERSION}. Strength uses double progression: when every set reaches the top of the rep range, the weight goes up; two sessions under the bottom of the range resets it ~10% lower. Runs grow a few minutes after two on-target sessions, keeping weekly increases modest. Achilles guidance follows the pain-monitoring approach used in tendon rehab (≤ 5/10 during, settled by next morning).<br><br>This is a training log, not medical advice. If pain changes how you walk, keeps climbing, or doesn't settle, see a physical therapist or doctor.</p>`;
}

/* =========================================================
   Events
   ========================================================= */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}

function saveAchCheck(p, d, v) {
  p.checkins[d] = Object.assign({}, p.checkins[d], { ach: v });
  const hadEvent = p.achEvents.some(e => e.date === d && e.kind === 'morning');
  p.achEvents = p.achEvents.filter(e => !(e.date === d && e.kind === 'morning'));
  const loadedYesterday = p.logs.some(l => l.date === addDays(d, -1) && (l.cat === 'run' || l.cat === 'ruck'));
  const base = achBaseline(p, d);
  if (loadedYesterday && (v >= 6 || v >= base + 2)) {
    p.achEvents.push({ date: d, kind: 'morning', val: v });
    if (!hadEvent) { trimRuns(p, 0.1); toast('Noted — runs trimmed 10% while it settles.'); }
  } else toast(v <= base ? 'Achilles looks settled. 👍' : 'Saved.');
}

function deleteLog(p, id) {
  const logs = p.logs.slice().sort((a, b) => a.ts - b.ts);
  const idx = logs.findIndex(l => l.id === id);
  if (idx < 0) return;
  const log = logs[idx];
  const isLatestProgressing = log.before && !logs.slice(idx + 1).some(l => l.before);
  if (isLatestProgressing) { p.lifts = log.before.lifts; p.cardio = log.before.cardio; ensureLifts(p); }
  p.logs = p.logs.filter(l => l.id !== id);
  p.achEvents = p.achEvents.filter(e => e.logId !== id);
}

function handleFinish() {
  const p = P();
  const d = ui.draft;
  if (!d) return;
  if (d.type === 'weigh') {
    const v = num(d.lbs);
    if (!(v > 50 && v < 600)) { toast('Enter a weight in lb.'); return; }
    p.weights = p.weights.filter(w => w.date !== d.date);
    p.weights.push({ date: d.date, lbs: v });
    save(); closeSheet(); render();
    const wt = weightTrend(p);
    toast(`Saved. Trend ${r1(wt.current)} lb.`);
    return;
  }
  const res = d.type === 'lift' ? finishLift(p, d) : d.type === 'cardio' ? finishCardio(p, d) : finishOther(p, d);
  if (res.error) { toast(res.error); return; }
  p.logs.push(res.log);
  ui.light = null;
  save();
  render();
  ui.draft = null;
  openSheet('Summary', renderSummary(p, res.log, false), { right: 'done', kind: 'summary' });
}

document.addEventListener('click', async e => {
  const tabBtn = e.target.closest('#tabbar button');
  if (tabBtn) { ui.tab = tabBtn.dataset.tab; if (ui.tab === 'plan') ui.planWk = null; render(); window.scrollTo(0, 0); return; }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const p = P();
  switch (act) {
    case 'pick': store.current = el.dataset.id; save(); ui.tab = 'today'; render(); break;
    case 'switch': store.current = null; save(); closeSheet(); render(); break;
    case 'feel': {
      const d = today();
      const cur = (p.checkins[d] || {}).feel;
      p.checkins[d] = Object.assign({}, p.checkins[d], { feel: cur === el.dataset.v ? null : el.dataset.v });
      ui.light = null; save(); render(); break;
    }
    case 'light': ui.light = !isLight(p); render(); break;
    case 'saveach': {
      const d = today();
      const v = ui.achDraft ?? (p.checkins[d]?.ach ?? achBaseline(p, d));
      saveAchCheck(p, d, +v); ui.achDraft = null; ui.sheetKind = null; save(); render(); break;
    }
    case 'achedit': ui.sheetKind = 'ach-edit'; ui.achDraft = p.checkins[today()]?.ach ?? null; render(); break;
    case 'start': startSession(el.dataset.key); break;
    case 'restinfo': {
      const r = recommend(p).find(x => x.key === 'rest');
      openSheet('Rest & Recover', renderRecCard(p, r), { right: 'done', kind: 'rest' });
      break;
    }
    case 'weigh': openWeigh(); break;
    case 'close': closeSheet(); render(); break;
    case 'finish': handleFinish(); break;
    case 'fill': {
      const ex = el.dataset.ex, v = el.dataset.v;
      if (ui.draft?.ex?.[ex]) {
        ui.draft.ex[ex].reps = ui.draft.ex[ex].reps.map(() => v);
        $$(`[data-bind="rep"][data-ex="${ex}"]`).forEach(i => { i.value = v; });
      }
      break;
    }
    case 'viewlog': {
      const log = p.logs.find(l => l.id === el.dataset.id);
      if (log) openSheet(log.name, renderSummary(p, log, true), { right: 'done', kind: 'view' });
      break;
    }
    case 'dellog': {
      if (!confirm('Delete this entry? If it\'s your most recent session, its progression changes are undone too.')) return;
      deleteLog(p, el.dataset.id); save(); closeSheet(); render(); toast('Deleted.'); break;
    }
    case 'step': {
      const k = el.dataset.k, dlt = +el.dataset.d;
      const lim = { run: [0, 6], runMax: [0, 7], lift: [0, 5], ruck: [0, 3], streak: [1, 10] }[k];
      p.targets[k] = clamp((p.targets[k] || 0) + dlt, lim[0], lim[1]);
      if (k === 'run' && p.targets.runMax < p.targets.run) p.targets.runMax = p.targets.run;
      if (k === 'runMax' && p.targets.runMax < p.targets.run) p.targets.run = p.targets.runMax;
      save(); render(); break;
    }
    case 'toggleach': p.achillesMode = !p.achillesMode; save(); render(); break;
    case 'theme': store.theme = el.dataset.v; save(); applyTheme(); render(); break;
    case 'themetoggle': store.theme = isDark() ? 'light' : 'dark'; save(); applyTheme(); render(); break;
    case 'wk': {
      const ws = ui.planWk || currentPlanWeekStart();
      const n = addDays(ws, 7 * +el.dataset.d);
      if (n >= PLAN_START && n <= PLAN_END) ui.planWk = n;
      render(); break;
    }
    case 'wk0': ui.planWk = null; render(); break;
    case 'planday': openPlanDay(el.dataset.date); break;
    case 'setplan': {
      setPlanDay(p, el.dataset.date, el.dataset.key); save(); closeSheet(); render();
      toast(swapWarning(p, weekStart(el.dataset.date)) || 'Plan updated.'); break;
    }
    case 'swapplan': {
      const a = el.dataset.a, b = el.dataset.b;
      const ka = getPlan(p, a).key, kb = getPlan(p, b).key;
      setPlanDay(p, a, kb); setPlanDay(p, b, ka); save(); closeSheet(); render();
      toast(swapWarning(p, weekStart(a)) || `Swapped ${DAY_NAMES[dow(a)]} and ${DAY_NAMES[dow(b)]}.`); break;
    }
    case 'resetday': delete p.plan.overrides[el.dataset.date]; save(); closeSheet(); render(); toast('Back to the default plan.'); break;
    case 'resetweek': {
      for (let i = 0; i < 7; i++) delete p.plan.overrides[addDays(el.dataset.ws, i)];
      save(); render(); toast('Week reset.'); break;
    }
    case 'export': await exportData(); break;
    case 'import': $('#importFile').click(); break;
    case 'reset': {
      if (!confirm(`Erase all of ${p.name}'s workouts, weigh-ins and progress on this phone? This can't be undone (unless you have a backup).`)) return;
      const name = p.name;
      store.profiles[p.id] = defaultProfile(p.id);
      store.profiles[p.id].name = name;
      ensureLifts(store.profiles[p.id]);
      save(); render(); toast('Reset.'); break;
    }
  }
});

document.addEventListener('input', e => {
  const el = e.target;
  const b = el.dataset.bind;
  if (!b) return;
  if (b === 'achDraft') ui.achDraft = +el.value;
  else if (ui.draft) {
    if (b === 'w') ui.draft.ex[el.dataset.ex].w = el.value;
    else if (b === 'rep') ui.draft.ex[el.dataset.ex].reps[+el.dataset.i] = el.value;
    else ui.draft[b] = el.type === 'range' ? +el.value : el.value;
  }
  if (el.type === 'range') {
    const out = $(`[data-out="${b}"]`);
    if (out) out.textContent = b === 'achDraft' || el.dataset.fmt === 'pain' ? `${el.value}/10` : `${el.value} · ${rpeWords(+el.value)}`;
  }
});

document.addEventListener('change', async e => {
  const el = e.target;
  if (el.id === 'importFile') { await importData(el.files[0]); el.value = ''; return; }
  const k = el.dataset.set;
  if (!k) return;
  const p = P();
  if (k === 'name') p.name = el.value.trim() || p.name;
  else if (k === 'startWeight') { const v = num(el.value); if (v > 50) p[k] = v; }
  else if (k === 'dbs') {
    const list = el.value.split(/[,\s]+/).map(num).filter(v => v > 0);
    if (list.length) store.dbs = [...new Set(list)].sort((a, b) => a - b);
  } else if (k.startsWith('lift:')) {
    const v = num(el.value); const id = k.slice(5);
    if (v != null && v >= 0) { p.lifts[id].w = v; p.lifts[id].miss = 0; }
  } else if (k.startsWith('cardio:')) {
    const f = k.slice(7); let v = num(el.value);
    if (v != null && v > 0) { if (f === 'long') v = Math.max(45, v); p.cardio[f] = v; }
  }
  save(); render(); toast('Saved.');
});

async function exportData() {
  const json = JSON.stringify(store, null, 2);
  const name = `duofit-backup-${today()}.json`;
  try {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Duo Fit backup' });
      return;
    }
  } catch (err) { if (err && err.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
async function importData(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || !data.profiles) throw new Error('bad');
    if (!confirm('Replace everything on this phone with this backup?')) return;
    const cur = store.current;
    store = migrate(data);
    store.current = cur && store.profiles[cur] ? cur : store.current;
    save(); render(); toast('Backup restored.');
  } catch (err) { toast('That file isn\'t a Duo Fit backup.'); }
}

/* Re-render when the app comes back to the foreground on a new day */
let lastDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && today() !== lastDay && !ui.draft) { lastDay = today(); ui.light = null; render(); }
});

applyTheme();
if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (store.theme === 'system') { applyTheme(); render(); } });
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
