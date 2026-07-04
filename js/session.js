// The exercise session engine: builds lesson/review step lists and runs them.
import { h, clear, shuffle, sample, renderGrammar } from './ui.js';
import { speak } from './audio.js';
import { get, addXp } from './state.js';
import { ALL_UNITS, vocabKey, vocabByKey } from '../data/course.js';
import { enroll, review } from './srs.js';

// ---------------------------------------------------------------------------
// Step builders
// ---------------------------------------------------------------------------

const GLOBAL_VOCAB = ALL_UNITS.flatMap((u) => u.vocab);

function distractors(correct, pool, field, n = 3) {
  const seen = new Set([norm(correct[field])]);
  const out = [];
  for (const v of shuffle(pool.concat(sample(GLOBAL_VOCAB, 40)))) {
    const val = v[field];
    if (!val || seen.has(norm(val))) continue;
    seen.add(norm(val));
    out.push(val);
    if (out.length >= n) break;
  }
  return out;
}

function drillFor(key, kind, pool) {
  const vocab = vocabByKey(key);
  if (!vocab) return null;
  if (kind === 'mc_it') {
    return {
      kind: 'choice', key,
      sub: 'What does this mean?',
      prompt: vocab.it, speakText: vocab.it,
      options: shuffle([vocab.en, ...distractors(vocab, pool, 'en')]),
      answer: vocab.en,
    };
  }
  if (kind === 'mc_en') {
    return {
      kind: 'choice', key,
      sub: 'Pick the Italian',
      prompt: vocab.en,
      options: shuffle([vocab.it, ...distractors(vocab, pool, 'it')]),
      answer: vocab.it, answerSpeak: vocab.it,
    };
  }
  if (kind === 'listen') {
    return {
      kind: 'choice', key,
      sub: 'What do you hear?',
      prompt: '🔊', listen: vocab.it, speakText: vocab.it,
      options: shuffle([vocab.it, ...distractors(vocab, pool, 'it')]),
      answer: vocab.it, answerSpeak: vocab.it, meaning: vocab.en,
    };
  }
  if (kind === 'type') {
    return {
      kind: 'type', key,
      sub: 'Type the Italian',
      prompt: vocab.en, answer: vocab.it, alts: [],
    };
  }
  return null;
}

function normalizeHandExercise(ex, unit) {
  if (ex.t === 'mc') {
    return { kind: 'choice', sub: 'Choose the right answer', prompt: ex.q, options: shuffle([...ex.opts]), answer: ex.a, small: true };
  }
  if (ex.t === 'fill') {
    return { kind: 'choice', sub: 'Complete the sentence', prompt: ex.q, options: shuffle([...ex.opts]), answer: ex.a, meaning: ex.en, small: true, fill: true };
  }
  if (ex.t === 'order') {
    return { kind: 'order', it: ex.it, en: ex.en };
  }
  if (ex.t === 'type') {
    return { kind: 'type', sub: 'Type the Italian', prompt: ex.q, answer: ex.a, alts: ex.alt || [] };
  }
  return null;
}

const DRILL_KINDS = ['mc_it', 'mc_en', 'listen', 'type'];

function pickDrillKind(i, allowTyping) {
  const kinds = allowTyping ? DRILL_KINDS : DRILL_KINDS.filter((k) => k !== 'type');
  return kinds[i % kinds.length];
}

// Lessons per unit: two vocab lessons, one grammar lesson, one checkpoint.
export function unitLessons(unit) {
  const half = Math.ceil(unit.vocab.length / 2);
  return [
    { id: 'v1', label: 'Vocabulary I', emoji: '🃏', desc: `Words 1–${half}` },
    { id: 'v2', label: 'Vocabulary II', emoji: '🎧', desc: `Words ${half + 1}–${unit.vocab.length}` },
    { id: 'g', label: 'Grammar & phrases', emoji: '📐', desc: unit.grammar.title },
    { id: 'q', label: 'Checkpoint', emoji: '🏁', desc: 'Mixed review quiz' },
  ];
}

export function buildLessonSteps(unit, lessonId) {
  const allowTyping = get().settings.typing;
  const half = Math.ceil(unit.vocab.length / 2);
  const keys = unit.vocab.map((_, i) => vocabKey(unit.id, i));

  if (lessonId === 'v1' || lessonId === 'v2') {
    const slice = lessonId === 'v1' ? keys.slice(0, half) : keys.slice(half);
    const steps = [];
    // Introduce words in pairs, then immediately drill them.
    for (let i = 0; i < slice.length; i += 2) {
      const pair = slice.slice(i, i + 2);
      for (const k of pair) steps.push({ kind: 'learn', key: k, vocab: vocabByKey(k) });
      pair.forEach((k, j) => steps.push(drillFor(k, pickDrillKind(i + j, false), unit.vocab)));
    }
    // Second pass: harder drills over the same words.
    shuffle(slice).forEach((k, i) => {
      steps.push(drillFor(k, pickDrillKind(i + 2, allowTyping), unit.vocab));
    });
    return steps.filter(Boolean);
  }

  if (lessonId === 'g') {
    const steps = [{ kind: 'note', grammar: unit.grammar }];
    for (const ex of unit.exercises) {
      const step = normalizeHandExercise(ex, unit);
      if (step) steps.push(step);
    }
    return steps;
  }

  if (lessonId === 'q') {
    // Checkpoint: mixed vocab drills + a sample of grammar exercises.
    const vocabDrills = sample(keys, Math.min(8, keys.length)).map((k, i) =>
      drillFor(k, pickDrillKind(i, allowTyping), unit.vocab)
    );
    const grammarSteps = sample(unit.exercises, Math.min(5, unit.exercises.length))
      .map((ex) => normalizeHandExercise(ex, unit));
    return shuffle([...vocabDrills, ...grammarSteps]).filter(Boolean);
  }

  return [];
}

export function buildReviewSteps(keys) {
  const allowTyping = get().settings.typing;
  return keys
    .map((k, i) => {
      const unitId = k.split(':')[0];
      const unit = ALL_UNITS.find((u) => u.id === unitId);
      return drillFor(k, pickDrillKind(i, allowTyping), unit ? unit.vocab : GLOBAL_VOCAB);
    })
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Answer checking helpers
// ---------------------------------------------------------------------------

export function norm(s) {
  return String(s)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.,!?;:«»"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAccents(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function typeMatch(input, answer, alts) {
  const cands = [answer, ...alts].map(norm);
  const inp = norm(input);
  if (cands.includes(inp)) return 'exact';
  const inpNoAcc = stripAccents(inp).replace(/'/g, ' ').replace(/\s+/g, ' ').trim();
  if (cands.some((c) => stripAccents(c).replace(/'/g, ' ').replace(/\s+/g, ' ').trim() === inpNoAcc)) {
    return 'accents';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Session runner
// ---------------------------------------------------------------------------

export function runSession(root, steps, { title, onFinish, onExit }) {
  const queue = steps.map((s, i) => ({ ...s, _id: i }));
  const gradable = queue.filter((s) => s.kind !== 'learn' && s.kind !== 'note').length;
  const firstTry = new Map(); // _id -> boolean (correct on first attempt)
  let completed = 0;
  let xpEarned = 0;

  clear(root);
  const bar = h('div', { class: 'sbar-fill' });
  const header = h('div', { class: 'session-head' },
    h('button', { class: 'icon-btn', 'aria-label': 'Exit lesson', onclick: () => confirmExit() }, '✕'),
    h('div', { class: 'sbar' }, bar),
    h('div', { class: 'session-xp' }, '')
  );
  const stage = h('div', { class: 'session-stage' });
  const footer = h('div', { class: 'session-foot' });
  root.append(h('div', { class: 'session' }, header, stage, footer));

  function confirmExit() {
    if (completed === 0 || confirm('Leave this lesson? Progress in it will be lost.')) onExit();
  }

  function updateBar() {
    const total = queue.length;
    const pct = total === 0 ? 100 : Math.min(100, Math.round((completed / (completed + remaining())) * 100));
    bar.style.width = pct + '%';
    header.querySelector('.session-xp').textContent = xpEarned ? `+${xpEarned} XP` : '';
  }

  let idx = 0;
  function remaining() {
    return queue.length - idx;
  }

  function next() {
    if (idx >= queue.length) return finish();
    updateBar();
    renderStep(queue[idx]);
  }

  function stepDone(step, { correct, retry }) {
    if (step.kind !== 'learn' && step.kind !== 'note') {
      if (!firstTry.has(step._id)) firstTry.set(step._id, correct);
      if (correct) {
        xpEarned += firstTry.get(step._id) ? 10 : 5;
      } else if (retry) {
        // Re-queue the step (fresh shuffle of options) a bit later.
        const clone = { ...step };
        if (clone.options) clone.options = shuffle([...clone.options]);
        queue.push(clone);
      }
    }
    completed += 1;
    idx += 1;
    next();
  }

  function finish() {
    bar.style.width = '100%';
    header.querySelector('.session-xp').textContent = xpEarned ? `+${xpEarned} XP` : '';
    const correctFirst = [...firstTry.values()].filter(Boolean).length;
    const scorePct = gradable === 0 ? 100 : Math.round((correctFirst / gradable) * 100);
    if (xpEarned > 0) addXp(xpEarned);
    // Update SRS based on first-attempt performance.
    for (const s of steps) {
      if (s.key && s.kind === 'learn') enroll(s.key);
    }
    const graded = new Set();
    for (const s of steps) {
      if (s.key && s.kind !== 'learn' && !graded.has(s.key)) {
        graded.add(s.key);
        review(s.key, firstTry.get(s._id) ? 5 : 2);
      }
    }
    clear(stage);
    clear(footer);
    stage.append(
      h('div', { class: 'finish' },
        h('div', { class: 'finish-emoji' }, scorePct >= 80 ? '🎉' : scorePct >= 50 ? '👏' : '💪'),
        h('h2', {}, scorePct >= 80 ? 'Fantastico!' : scorePct >= 50 ? 'Ben fatto!' : 'Continua così!'),
        h('p', { class: 'muted' }, title),
        h('div', { class: 'finish-stats' },
          statBox(`${scorePct}%`, 'accuracy'),
          statBox(`+${xpEarned}`, 'XP earned'),
          statBox(`${gradable}`, 'exercises')
        )
      )
    );
    footer.append(h('button', { class: 'btn primary big', onclick: () => onFinish(scorePct, xpEarned) }, 'Continue'));
  }

  function statBox(v, label) {
    return h('div', { class: 'stat-box' }, h('div', { class: 'stat-v' }, v), h('div', { class: 'stat-l' }, label));
  }

  // ---- feedback footer ----
  function showFeedback({ correct, correctAnswer, note, speakText }, onContinue) {
    clear(footer);
    const panel = h('div', { class: 'feedback ' + (correct ? 'good' : 'bad') },
      h('div', { class: 'feedback-title' }, correct ? ['Corretto! ', note || ''] : 'Not quite.'),
      !correct && correctAnswer ? h('div', { class: 'feedback-answer' }, 'Answer: ', h('strong', {}, correctAnswer)) : null,
      speakText
        ? h('button', { class: 'chip-btn', onclick: () => speak(speakText) }, '🔊 hear it')
        : null
    );
    const btn = h('button', { class: 'btn big ' + (correct ? 'primary' : 'danger'), onclick: onContinue }, 'Continue');
    footer.append(panel, btn);
    btn.focus();
    if (speakText && get().settings.autoplay) speak(speakText);
  }

  // ---- step renderers ----
  function renderStep(step) {
    clear(stage);
    clear(footer);
    if (step.kind === 'learn') return renderLearn(step);
    if (step.kind === 'note') return renderNote(step);
    if (step.kind === 'choice') return renderChoice(step);
    if (step.kind === 'type') return renderType(step);
    if (step.kind === 'order') return renderOrder(step);
    // Unknown step: skip.
    stepDone(step, { correct: true });
  }

  function renderLearn(step) {
    const v = step.vocab;
    stage.append(
      h('div', { class: 'card learn-card' },
        h('div', { class: 'learn-tag' }, 'NEW WORD'),
        h('button', { class: 'learn-word', onclick: () => speak(v.it) }, v.it, ' ', h('span', { class: 'speaker' }, '🔊')),
        h('div', { class: 'learn-en' }, v.en),
        v.ex ? h('div', { class: 'learn-ex' },
          h('button', { class: 'ex-it', onclick: () => speak(v.ex) }, v.ex),
          h('div', { class: 'ex-en' }, v.exEn || '')
        ) : null
      )
    );
    footer.append(h('button', { class: 'btn primary big', onclick: () => stepDone(step, { correct: true }) }, 'Got it'));
    if (get().settings.autoplay) speak(v.it);
  }

  function renderNote(step) {
    stage.append(h('div', { class: 'card note-card' }, renderGrammar(step.grammar)));
    footer.append(h('button', { class: 'btn primary big', onclick: () => stepDone(step, { correct: true }) }, "Let's practice"));
  }

  function renderChoice(step) {
    const wrap = h('div', { class: 'exercise' });
    wrap.append(h('div', { class: 'ex-sub' }, step.sub || 'Choose the answer'));
    if (step.listen) {
      wrap.append(
        h('button', { class: 'listen-big', onclick: () => speak(step.listen), 'aria-label': 'Play audio' }, '🔊'),
        h('button', { class: 'chip-btn', onclick: () => speak(step.listen, { rate: 0.6 }) }, '🐢 slower')
      );
      if (get().settings.autoplay) setTimeout(() => speak(step.listen), 250);
    } else {
      const promptBtn = step.speakText
        ? h('button', { class: 'ex-prompt speakable', onclick: () => speak(step.speakText) }, step.prompt, ' 🔊')
        : h('div', { class: 'ex-prompt' + (step.small ? ' small' : '') }, step.prompt);
      wrap.append(promptBtn);
      if (step.speakText && get().settings.autoplay) speak(step.speakText);
    }
    const opts = h('div', { class: 'options' });
    let answered = false;
    for (const opt of step.options) {
      opts.append(
        h('button', {
          class: 'option',
          onclick: (e) => {
            if (answered) return;
            answered = true;
            const correct = norm(opt) === norm(step.answer);
            e.currentTarget.classList.add(correct ? 'right' : 'wrong');
            if (!correct) {
              for (const b of opts.children) {
                if (norm(b.textContent) === norm(step.answer)) b.classList.add('right');
              }
            }
            for (const b of opts.children) b.disabled = true;
            showFeedback(
              {
                correct,
                correctAnswer: correct ? null : step.answer,
                note: step.meaning ? `— ${step.meaning}` : '',
                speakText: step.answerSpeak || (step.listen ? step.listen : null),
              },
              () => stepDone(step, { correct, retry: !correct })
            );
          },
        }, opt)
      );
    }
    wrap.append(opts);
    if (step.meaning && step.fill) wrap.append(h('div', { class: 'ex-hint muted' }, step.meaning));
    stage.append(wrap);
  }

  function renderType(step) {
    const wrap = h('div', { class: 'exercise' });
    wrap.append(
      h('div', { class: 'ex-sub' }, step.sub || 'Type the Italian'),
      h('div', { class: 'ex-prompt' }, step.prompt)
    );
    const input = h('input', {
      class: 'type-input', type: 'text', autocapitalize: 'off', autocomplete: 'off',
      autocorrect: 'off', spellcheck: 'false', placeholder: 'Scrivi in italiano…',
      enterkeyhint: 'done',
    });
    const accents = h('div', { class: 'accent-row' },
      ['à', 'è', 'é', 'ì', 'ò', 'ù', '’'].map((ch) =>
        h('button', {
          class: 'accent-btn',
          onclick: (e) => {
            e.preventDefault();
            const start = input.selectionStart ?? input.value.length;
            input.setRangeText(ch, start, input.selectionEnd ?? start, 'end');
            input.focus();
          },
        }, ch)
      )
    );
    wrap.append(input, accents);
    stage.append(wrap);

    let done = false;
    const check = () => {
      if (done) return;
      const val = input.value;
      if (!norm(val)) { input.focus(); return; }
      done = true;
      input.disabled = true;
      const match = typeMatch(val, step.answer, step.alts || []);
      const correct = match !== null;
      showFeedback(
        {
          correct,
          correctAnswer: step.answer,
          note: match === 'accents' ? `— almost! Watch the accents: ${step.answer}` : '',
          speakText: step.answer,
        },
        () => stepDone(step, { correct, retry: !correct })
      );
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
    footer.append(h('button', { class: 'btn primary big', onclick: check }, 'Check'));
    input.focus();
  }

  function renderOrder(step) {
    const words = step.it.split(/\s+/);
    const chosen = [];
    const wrap = h('div', { class: 'exercise' });
    wrap.append(
      h('div', { class: 'ex-sub' }, 'Build the sentence'),
      h('div', { class: 'ex-prompt small' }, `“${step.en}”`)
    );
    const answerRow = h('div', { class: 'tile-answer' });
    const bank = h('div', { class: 'tile-bank' });
    wrap.append(answerRow, bank);
    stage.append(wrap);

    const tiles = shuffle(words.map((w, i) => ({ w, i })));
    for (const t of tiles) {
      const btn = h('button', { class: 'tile', onclick: () => toggle(t, btn) }, t.w);
      bank.append(btn);
    }

    function toggle(t, btn) {
      const pos = chosen.indexOf(t);
      if (pos === -1) {
        chosen.push(t);
        btn.classList.add('used');
        btn.disabled = true;
        const chip = h('button', { class: 'tile chosen', onclick: () => untake(t, btn, chip) }, t.w);
        answerRow.append(chip);
      }
    }
    function untake(t, bankBtn, chip) {
      const pos = chosen.indexOf(t);
      if (pos !== -1) chosen.splice(pos, 1);
      chip.remove();
      bankBtn.classList.remove('used');
      bankBtn.disabled = false;
    }

    let done = false;
    const check = () => {
      if (done) return;
      if (chosen.length !== words.length) return;
      done = true;
      const built = chosen.map((t) => t.w).join(' ');
      const correct = norm(built) === norm(step.it);
      for (const b of [...answerRow.children, ...bank.children]) b.disabled = true;
      showFeedback(
        { correct, correctAnswer: step.it, speakText: step.it },
        () => stepDone(step, { correct, retry: !correct })
      );
    };
    footer.append(h('button', { class: 'btn primary big', onclick: check }, 'Check'));
  }

  next();
}
