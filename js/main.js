import { h, clear, renderGrammar, shuffle } from './ui.js';
import { COURSE, ALL_UNITS, unitById } from '../data/course.js';
import * as state from './state.js';
import * as srs from './srs.js';
import { speak, ttsAvailable } from './audio.js';
import { unitLessons, buildLessonSteps, buildReviewSteps, runSession } from './session.js';

const app = document.getElementById('app');
const nav = document.getElementById('nav');

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

const routes = [
  { re: /^#?\/?$/, view: viewLearn, tab: 'learn' },
  { re: /^#\/unit\/([\w-]+)$/, view: (m) => viewUnit(m[1]), tab: 'learn' },
  { re: /^#\/lesson\/([\w-]+)\/([\w-]+)$/, view: (m) => viewLesson(m[1], m[2]), tab: 'learn', session: true },
  { re: /^#\/review$/, view: viewReview, tab: 'review' },
  { re: /^#\/review\/go$/, view: viewReviewSession, tab: 'review', session: true },
  { re: /^#\/practice\/go$/, view: viewPracticeSession, tab: 'review', session: true },
  { re: /^#\/grammar$/, view: viewGrammar, tab: 'grammar' },
  { re: /^#\/grammar\/([\w-]+)$/, view: (m) => viewGrammarUnit(m[1]), tab: 'grammar' },
  { re: /^#\/profile$/, view: viewProfile, tab: 'profile' },
];

function render() {
  const hash = location.hash || '#/';
  for (const r of routes) {
    const m = hash.match(r.re);
    if (m) {
      clear(app);
      nav.style.display = r.session ? 'none' : '';
      document.querySelectorAll('#nav .nav-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === r.tab);
      });
      r.view(m);
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/';
}

window.addEventListener('hashchange', render);

// ---------------------------------------------------------------------------
// Learn tab
// ---------------------------------------------------------------------------

function goalRing() {
  const goal = state.get().dailyGoal;
  const today = state.xpToday();
  const pct = Math.min(100, Math.round((today / goal) * 100));
  const r = 26;
  const c = 2 * Math.PI * r;
  const ring = h('div', { class: 'goal-ring', html: `
    <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--ring-bg)" stroke-width="7"/>
      <circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--green)" stroke-width="7"
        stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct / 100)}"
        transform="rotate(-90 32 32)"/>
      <text x="32" y="37" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">${pct}%</text>
    </svg>` });
  return h('div', { class: 'goal-wrap' }, ring, h('div', { class: 'goal-label' }, h('strong', {}, `${today} / ${goal} XP`), h('span', { class: 'muted' }, 'daily goal')));
}

function statChips() {
  const streak = state.currentStreak();
  const { due, learned } = srs.counts();
  return h('div', { class: 'chips' },
    h('span', { class: 'chip' }, `🔥 ${streak} day${streak === 1 ? '' : 's'}`),
    h('span', { class: 'chip' }, `⭐ ${state.get().xp} XP`),
    h('span', { class: 'chip' }, `📚 ${learned} words`),
    due > 0 ? h('a', { class: 'chip due', href: '#/review' }, `⏰ ${due} due`) : null
  );
}

function viewLearn() {
  const page = h('div', { class: 'page' });
  page.append(
    h('header', { class: 'page-head' },
      h('div', {},
        h('h1', { class: 'brand' }, 'Parla ', h('span', { class: 'flag' }, '🇮🇹')),
        statChips()
      ),
      goalRing()
    )
  );

  // "Continue" card: first unit with an unfinished lesson.
  const next = nextLesson();
  if (next) {
    const { unit, lesson } = next;
    page.append(
      h('a', { class: 'card continue-card', href: `#/lesson/${unit.id}/${lesson.id}` },
        h('div', { class: 'continue-emoji' }, unit.emoji),
        h('div', { class: 'continue-body' },
          h('div', { class: 'muted small-caps' }, 'Continue learning'),
          h('div', { class: 'continue-title' }, `${unit.title} · ${lesson.label}`)
        ),
        h('div', { class: 'continue-go' }, '▶')
      )
    );
  }

  for (const level of COURSE.levels) {
    page.append(h('h2', { class: 'level-title' }, level.title, ' ', h('span', { class: 'muted level-sub' }, level.subtitle)));
    const grid = h('div', { class: 'unit-grid' });
    for (const unit of level.units) {
      const lessons = unitLessons(unit);
      const { done, total } = state.unitCompletion(unit.id, lessons.map((l) => l.id));
      const pct = Math.round((done / total) * 100);
      grid.append(
        h('a', { class: 'unit-card' + (done === total ? ' complete' : ''), href: `#/unit/${unit.id}` },
          h('div', { class: 'unit-emoji' }, unit.emoji),
          h('div', { class: 'unit-name' }, unit.title),
          h('div', { class: 'unit-sub muted' }, unit.subtitle),
          h('div', { class: 'unit-bar' }, h('div', { class: 'unit-bar-fill', style: `width:${pct}%` })),
          h('div', { class: 'unit-count muted' }, done === total ? '✓ complete' : `${done}/${total} lessons`)
        )
      );
    }
    page.append(grid);
  }
  app.append(page);
}

function nextLesson() {
  for (const unit of ALL_UNITS) {
    for (const lesson of unitLessons(unit)) {
      if (!state.lessonProgress(unit.id, lesson.id)?.done) return { unit, lesson };
    }
  }
  return null;
}

function viewUnit(unitId) {
  const unit = unitById(unitId);
  if (!unit) { location.hash = '#/'; return; }
  const page = h('div', { class: 'page' });
  page.append(
    h('header', { class: 'sub-head' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Back' }, '‹'),
      h('div', {},
        h('h1', {}, unit.emoji + ' ' + unit.title),
        h('div', { class: 'muted' }, unit.subtitle)
      )
    )
  );
  const list = h('div', { class: 'lesson-list' });
  for (const lesson of unitLessons(unit)) {
    const prog = state.lessonProgress(unit.id, lesson.id);
    list.append(
      h('a', { class: 'lesson-row card' + (prog?.done ? ' done' : ''), href: `#/lesson/${unit.id}/${lesson.id}` },
        h('div', { class: 'lesson-emoji' }, lesson.emoji),
        h('div', { class: 'lesson-body' },
          h('div', { class: 'lesson-name' }, lesson.label),
          h('div', { class: 'muted' }, lesson.desc)
        ),
        h('div', { class: 'lesson-state' }, prog?.done ? `✓ ${prog.best}%` : '▶')
      )
    );
  }
  page.append(list);
  page.append(
    h('a', { class: 'card grammar-link', href: `#/grammar/${unit.id}` },
      '📖 Read the grammar note: ', h('strong', {}, unit.grammar.title)
    )
  );
  app.append(page);
}

function viewLesson(unitId, lessonId) {
  const unit = unitById(unitId);
  if (!unit) { location.hash = '#/'; return; }
  const lesson = unitLessons(unit).find((l) => l.id === lessonId);
  if (!lesson) { location.hash = `#/unit/${unitId}`; return; }
  const steps = buildLessonSteps(unit, lessonId);
  runSession(app, steps, {
    title: `${unit.title} · ${lesson.label}`,
    onExit: () => { location.hash = `#/unit/${unitId}`; },
    onFinish: (scorePct) => {
      state.completeLesson(unitId, lessonId, scorePct);
      location.hash = `#/unit/${unitId}`;
    },
  });
}

// ---------------------------------------------------------------------------
// Review tab
// ---------------------------------------------------------------------------

function viewReview() {
  const page = h('div', { class: 'page' });
  const { due, learned } = srs.counts();
  page.append(h('header', { class: 'page-head' }, h('h1', {}, 'Review')));

  if (learned === 0) {
    page.append(h('div', { class: 'card empty-card' },
      h('div', { class: 'big-emoji' }, '🌱'),
      h('p', {}, 'Words you learn in lessons land here for spaced-repetition review — the secret to actually remembering them.'),
      h('a', { class: 'btn primary', href: '#/' }, 'Start your first lesson')
    ));
  } else if (due > 0) {
    page.append(h('div', { class: 'card empty-card' },
      h('div', { class: 'big-emoji' }, '⏰'),
      h('h2', {}, `${due} word${due === 1 ? '' : 's'} to review`),
      h('p', { class: 'muted' }, 'Reviewing at the right moment moves words into long-term memory.'),
      h('a', { class: 'btn primary big', href: '#/review/go' }, 'Start review')
    ));
  } else {
    const nextAt = srs.nextDueAt();
    const when = nextAt ? formatWhen(nextAt) : null;
    page.append(h('div', { class: 'card empty-card' },
      h('div', { class: 'big-emoji' }, '✅'),
      h('h2', {}, 'All caught up!'),
      h('p', { class: 'muted' }, when ? `Next review ${when}.` : 'Learn new words to fill your review queue.'),
      h('a', { class: 'btn ghost', href: '#/practice/go' }, 'Practice anyway')
    ));
  }
  page.append(h('p', { class: 'muted center' }, `${learned} of ${srs.totalVocabCount()} course words learned`));
  app.append(page);
}

function formatWhen(ts) {
  const diff = ts - Date.now();
  if (diff < 3600000) return `in ${Math.max(1, Math.round(diff / 60000))} min`;
  if (diff < 86400000) return `in ${Math.round(diff / 3600000)} h`;
  return 'on ' + new Date(ts).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

function viewReviewSession() {
  const keys = srs.dueKeys(20);
  if (keys.length === 0) { location.hash = '#/review'; return; }
  runSession(app, buildReviewSteps(shuffle(keys)), {
    title: 'Review session',
    onExit: () => { location.hash = '#/review'; },
    onFinish: () => { location.hash = '#/review'; },
  });
}

function viewPracticeSession() {
  // Practice: random sample of already-learned words, no SRS pressure.
  const learnedKeys = Object.entries(state.get().srs).filter(([, v]) => v.seen).map(([k]) => k);
  if (learnedKeys.length === 0) { location.hash = '#/review'; return; }
  const keys = shuffle(learnedKeys).slice(0, 15);
  runSession(app, buildReviewSteps(keys), {
    title: 'Practice session',
    onExit: () => { location.hash = '#/review'; },
    onFinish: () => { location.hash = '#/review'; },
  });
}

// ---------------------------------------------------------------------------
// Grammar tab
// ---------------------------------------------------------------------------

function viewGrammar() {
  const page = h('div', { class: 'page' });
  page.append(h('header', { class: 'page-head' }, h('h1', {}, 'Grammar')));
  for (const level of COURSE.levels) {
    page.append(h('h2', { class: 'level-title' }, level.title));
    for (const unit of level.units) {
      page.append(
        h('a', { class: 'card grammar-row', href: `#/grammar/${unit.id}` },
          h('span', { class: 'unit-emoji-sm' }, unit.emoji),
          h('div', {},
            h('div', { class: 'lesson-name' }, unit.grammar.title),
            h('div', { class: 'muted' }, unit.title)
          ),
          h('span', { class: 'go' }, '›')
        )
      );
    }
  }
  app.append(page);
}

function viewGrammarUnit(unitId) {
  const unit = unitById(unitId);
  if (!unit) { location.hash = '#/grammar'; return; }
  const page = h('div', { class: 'page' });
  page.append(
    h('header', { class: 'sub-head' },
      h('a', { class: 'icon-btn', href: '#/grammar', 'aria-label': 'Back' }, '‹'),
      h('h1', {}, unit.emoji + ' ' + unit.title)
    ),
    h('div', { class: 'card' }, renderGrammar(unit.grammar)),
    h('h2', { class: 'level-title' }, 'Vocabulary in this unit'),
    h('div', { class: 'card vocab-list' },
      unit.vocab.map((v) =>
        h('button', { class: 'vocab-row', onclick: () => speak(v.it) },
          h('span', { class: 'vocab-it' }, v.it, ' 🔊'),
          h('span', { class: 'vocab-en muted' }, v.en)
        )
      )
    ),
    h('a', { class: 'btn primary big block', href: `#/unit/${unit.id}` }, 'Practice this unit')
  );
  app.append(page);
}

// ---------------------------------------------------------------------------
// Profile tab
// ---------------------------------------------------------------------------

function viewProfile() {
  const s = state.get();
  const { learned } = srs.counts();
  const unitsDone = ALL_UNITS.filter((u) => {
    const ls = unitLessons(u).map((l) => l.id);
    return state.unitCompletion(u.id, ls).done === ls.length;
  }).length;

  const page = h('div', { class: 'page' });
  page.append(h('header', { class: 'page-head' }, h('h1', {}, 'Profile')));

  page.append(h('div', { class: 'finish-stats profile-stats' },
    pStat(`🔥 ${state.currentStreak()}`, 'day streak'),
    pStat(`⭐ ${s.xp}`, 'total XP'),
    pStat(`📚 ${learned}`, 'words learned'),
    pStat(`🏁 ${unitsDone}/${ALL_UNITS.length}`, 'units done')
  ));

  // Last 7 days activity.
  const week = h('div', { class: 'week-row' });
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const xp = s.days[state.todayStr(d)] || 0;
    const met = xp >= s.dailyGoal;
    week.append(h('div', { class: 'week-day' },
      h('div', { class: 'week-dot' + (xp > 0 ? (met ? ' full' : ' some') : '') }, xp > 0 ? (met ? '✓' : '·') : ''),
      h('div', { class: 'week-label muted' }, d.toLocaleDateString(undefined, { weekday: 'narrow' }))
    ));
  }
  page.append(h('div', { class: 'card' }, h('h3', {}, 'This week'), week));

  // Settings.
  const settings = h('div', { class: 'card settings' }, h('h3', {}, 'Settings'));
  settings.append(
    settingRow('Daily goal', selectEl(
      [['20', '20 XP · casual'], ['50', '50 XP · regular'], ['100', '100 XP · serious'], ['200', '200 XP · intense']],
      String(s.dailyGoal),
      (v) => { s.dailyGoal = Number(v); state.save(); render(); }
    )),
    toggleRow('Sound', s.settings.audio, (v) => { s.settings.audio = v; state.save(); }),
    toggleRow('Autoplay audio', s.settings.autoplay, (v) => { s.settings.autoplay = v; state.save(); }),
    toggleRow('Typing exercises', s.settings.typing, (v) => { s.settings.typing = v; state.save(); }),
    settingRow('Voice speed', selectEl(
      [['0.7', 'Slow'], ['0.9', 'Normal'], ['1.1', 'Fast']],
      String(s.settings.rate),
      (v) => { s.settings.rate = Number(v); state.save(); }
    ))
  );
  if (!ttsAvailable()) {
    settings.append(h('p', { class: 'muted' }, '⚠️ Text-to-speech is not available in this browser.'));
  }
  page.append(settings);

  // Data.
  const data = h('div', { class: 'card settings' }, h('h3', {}, 'Your data'));
  data.append(
    h('button', { class: 'btn ghost block', onclick: exportProgress }, 'Export progress'),
    h('button', { class: 'btn ghost block', onclick: () => document.getElementById('import-file').click() }, 'Import progress'),
    h('button', {
      class: 'btn danger-ghost block',
      onclick: () => {
        if (confirm('Really reset ALL progress? This cannot be undone.')) {
          state.resetAll();
          render();
        }
      },
    }, 'Reset all progress')
  );
  const fileInput = h('input', { type: 'file', id: 'import-file', accept: 'application/json,.json', style: 'display:none' });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files[0];
    if (!f) return;
    try {
      state.importJson(await f.text());
      alert('Progress imported!');
      render();
    } catch (e) {
      alert('Import failed: ' + e.message);
    }
  });
  data.append(fileInput);
  page.append(data);

  page.append(h('p', { class: 'muted center' }, 'Parla · made just for you · progress lives on this device'));
  app.append(page);
}

function pStat(v, label) {
  return h('div', { class: 'stat-box' }, h('div', { class: 'stat-v' }, v), h('div', { class: 'stat-l' }, label));
}

function settingRow(label, control) {
  return h('label', { class: 'setting-row' }, h('span', {}, label), control);
}

function toggleRow(label, value, onChange) {
  const cb = h('input', { type: 'checkbox' });
  cb.checked = value;
  cb.addEventListener('change', () => onChange(cb.checked));
  return h('label', { class: 'setting-row' }, h('span', {}, label), h('span', { class: 'switch' }, cb, h('span', { class: 'slider' })));
}

function selectEl(options, value, onChange) {
  const sel = h('select', {}, options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

function exportProgress() {
  const blob = new Blob([state.exportJson()], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `parla-progress-${state.todayStr()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

render();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
