// Italian text-to-speech via the Web Speech API.
import { get } from './state.js';

let voice = null;
let voicesLoaded = false;

function pickVoice() {
  const voices = speechSynthesis.getVoices();
  if (!voices.length) return;
  voicesLoaded = true;
  // Prefer an enhanced/premium Italian voice if available (iOS has several).
  const italian = voices.filter((v) => v.lang.toLowerCase().startsWith('it'));
  voice =
    italian.find((v) => /premium|enhanced|eloquence/i.test(v.name)) ||
    italian.find((v) => /alice|federica|luca/i.test(v.name)) ||
    italian[0] ||
    null;
}

if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.addEventListener('voiceschanged', pickVoice);
}

export function ttsAvailable() {
  return 'speechSynthesis' in window;
}

export function speak(text, { rate } = {}) {
  if (!ttsAvailable() || !get().settings.audio) return;
  if (!voicesLoaded) pickVoice();
  // Strip characters TTS reads awkwardly.
  const clean = String(text).replace(/[«»]/g, '').replace(/\s*\/\s*/g, ', ');
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = 'it-IT';
  if (voice) u.voice = voice;
  u.rate = rate ?? get().settings.rate ?? 0.9;
  speechSynthesis.speak(u);
}

export function stop() {
  if (ttsAvailable()) speechSynthesis.cancel();
}
