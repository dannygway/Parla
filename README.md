# Parla 🇮🇹

A personal Italian-learning app — a free, just-for-me take on Babbel. It's a
progressive web app (PWA): open it in the browser on your phone, add it to your
home screen, and it behaves like a native app, including fully offline.

## What's inside

- **A structured course** — 4 levels (Primi passi → Verso B1), 20 units, ~330
  words and phrases with example sentences. Covers greetings, essere/avere,
  numbers, articles, family, regular & irregular present tense, food &
  ordering, time & daily routine, directions, shopping, passato prossimo (avere
  *and* essere), piacere, future, imperfetto, object pronouns, the conditional,
  and everyday conversation fillers.
- **Babbel-style lessons** — each unit has two vocabulary lessons (new words
  introduced with audio, then drilled), a grammar & phrases lesson, and a
  mixed checkpoint quiz. Exercise types: multiple choice both directions,
  listening comprehension, fill-in-the-blank, sentence building from word
  tiles, and free typing (with accent helper keys and accent-tolerant checking).
- **Spaced repetition** — every word you learn enters an SM-2 style review
  queue. The Review tab tells you when words are due; reviewing at the right
  moment is what moves them into long-term memory.
- **Listening** — Italian text-to-speech via the built-in speech synthesis on
  your phone (works offline on iOS), with a slow-playback button.
- **Grammar reference** — every unit's grammar note and full vocabulary list
  (tappable to hear pronunciation) in one place.
- **Progress & motivation** — XP, adjustable daily goal, streak, weekly
  activity, per-lesson best scores. Progress is stored on-device
  (localStorage) and can be exported/imported as JSON.

No accounts, no tracking, no dependencies, no build step — plain HTML/CSS/JS.

## Run it

Any static file server works:

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

## Put it on your phone (GitHub Pages)

1. In this repo: **Settings → Pages → Source: Deploy from a branch**, pick
   `main` and `/ (root)`, save.
2. Open `https://<your-username>.github.io/parla/` on your phone.
3. iPhone: Share button → **Add to Home Screen**. Android: browser menu →
   **Install app**.

After the first visit the service worker caches everything, so the app works
with no connection at all.

## Notes

- Progress lives in the browser's localStorage — use **Profile → Export
  progress** for a backup before clearing browser data.
- Text-to-speech quality depends on the device's installed Italian voices. On
  iOS you can add nicer ones under Settings → Accessibility → Spoken Content →
  Voices → Italian.
