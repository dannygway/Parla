// Spaced repetition (SM-2 style, simplified).
// Each vocab item gets: reps, ef (ease factor), ivl (interval in days), due (timestamp).
import { get, save } from './state.js';
import { ALL_UNITS, vocabKey } from '../data/course.js';

const DAY = 86400000;

export function srsItem(key) {
  return get().srs[key] || null;
}

// Called when a word is introduced in a lesson.
export function enroll(key) {
  const srs = get().srs;
  if (!srs[key]) {
    srs[key] = { reps: 0, ef: 2.5, ivl: 0, due: Date.now(), seen: true };
    save();
  }
}

// grade: 5 = correct first try, 3 = correct after a retry, 1 = wrong
export function review(key, grade) {
  const srs = get().srs;
  const item = (srs[key] ||= { reps: 0, ef: 2.5, ivl: 0, due: Date.now(), seen: true });

  if (grade < 3) {
    item.reps = 0;
    item.ivl = 0;
    item.due = Date.now() + 10 * 60000; // retry in ~10 minutes
  } else {
    item.reps += 1;
    if (item.reps === 1) item.ivl = 1;
    else if (item.reps === 2) item.ivl = 3;
    else item.ivl = Math.round(item.ivl * item.ef);
    item.ef = Math.max(1.3, item.ef + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
    item.due = Date.now() + item.ivl * DAY;
  }
  save();
}

// All enrolled keys that are due now, hardest (most overdue) first.
export function dueKeys(limit = 20) {
  const srs = get().srs;
  const now = Date.now();
  return Object.entries(srs)
    .filter(([, v]) => v.seen && v.due <= now)
    .sort((a, b) => a[1].due - b[1].due)
    .slice(0, limit)
    .map(([k]) => k);
}

export function counts() {
  const srs = get().srs;
  const now = Date.now();
  let due = 0;
  let learned = 0;
  for (const v of Object.values(srs)) {
    if (!v.seen) continue;
    learned += 1;
    if (v.due <= now) due += 1;
  }
  return { due, learned };
}

// Next due time among enrolled items that are not yet due (for "come back later").
export function nextDueAt() {
  const srs = get().srs;
  const now = Date.now();
  let min = null;
  for (const v of Object.values(srs)) {
    if (v.seen && v.due > now && (min === null || v.due < min)) min = v.due;
  }
  return min;
}

// Every vocab key in course order — used to enroll a whole unit.
export function unitVocabKeys(unit) {
  return unit.vocab.map((_, i) => vocabKey(unit.id, i));
}

export function totalVocabCount() {
  return ALL_UNITS.reduce((n, u) => n + u.vocab.length, 0);
}
