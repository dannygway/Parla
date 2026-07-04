// Persistent app state, stored in localStorage.
const KEY = 'parla-state-v1';

const DEFAULTS = {
  xp: 0,
  dailyGoal: 50,
  // day string (YYYY-MM-DD) -> xp earned that day
  days: {},
  streak: 0,
  lastStudyDay: null,
  // unitId -> { lessons: { [lessonId]: { done: true, best: 0-100 } } }
  units: {},
  // vocabKey -> { reps, ef, ivl (days), due (ms), seen }
  srs: {},
  settings: {
    audio: true,
    autoplay: true,
    rate: 0.9,
    typing: true, // include typing exercises
  },
};

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULTS),
        ...parsed,
        settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) },
      };
    }
  } catch (e) {
    console.warn('Could not load saved state', e);
  }
  return structuredClone(DEFAULTS);
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Could not save state', e);
  }
}

export function get() {
  return state;
}

export function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addXp(amount) {
  const today = todayStr();
  state.xp += amount;
  state.days[today] = (state.days[today] || 0) + amount;
  updateStreak(today);
  save();
}

function updateStreak(today) {
  if (state.lastStudyDay === today) return;
  const yesterday = todayStr(new Date(Date.now() - 86400000));
  state.streak = state.lastStudyDay === yesterday ? state.streak + 1 : 1;
  state.lastStudyDay = today;
}

// Streak shown to the user: broken if the last study day is before yesterday.
export function currentStreak() {
  if (!state.lastStudyDay) return 0;
  const today = todayStr();
  const yesterday = todayStr(new Date(Date.now() - 86400000));
  return state.lastStudyDay === today || state.lastStudyDay === yesterday ? state.streak : 0;
}

export function xpToday() {
  return state.days[todayStr()] || 0;
}

export function lessonProgress(unitId, lessonId) {
  return state.units[unitId]?.lessons?.[lessonId] || null;
}

export function completeLesson(unitId, lessonId, scorePct) {
  const unit = (state.units[unitId] ||= { lessons: {} });
  const prev = unit.lessons[lessonId];
  unit.lessons[lessonId] = { done: true, best: Math.max(prev?.best || 0, scorePct) };
  save();
}

export function unitCompletion(unitId, lessonIds) {
  const done = lessonIds.filter((id) => lessonProgress(unitId, id)?.done).length;
  return { done, total: lessonIds.length };
}

export function resetAll() {
  state = structuredClone(DEFAULTS);
  save();
}

export function exportJson() {
  return JSON.stringify(state, null, 2);
}

export function importJson(text) {
  const parsed = JSON.parse(text); // throws on invalid JSON
  if (typeof parsed !== 'object' || parsed === null || typeof parsed.xp !== 'number') {
    throw new Error('Not a valid Parla backup file');
  }
  state = {
    ...structuredClone(DEFAULTS),
    ...parsed,
    settings: { ...DEFAULTS.settings, ...(parsed.settings || {}) },
  };
  save();
}
