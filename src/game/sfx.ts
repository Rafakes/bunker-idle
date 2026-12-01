/**
 * Sons gerados na hora com Web Audio (sem arquivos para baixar).
 * Mudo guardado no aparelho. O áudio só liga depois do primeiro toque (regra dos navegadores).
 */
const KEY = 'bunker-idle-mute';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();
const last: Record<string, number> = {};

function audio() {
  if (muted || document.hidden) return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Liga o áudio no primeiro toque (iOS/Android exigem). */
export function unlockAudio() {
  const once = () => {
    audio();
    window.removeEventListener('pointerdown', once);
  };
  window.addEventListener('pointerdown', once);
}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(KEY, m ? '1' : '0');
  } catch {
    /* ignora */
  }
  if (m) void ctx?.suspend();
  else audio();
}

/** Evita metralhadora de sons: no máximo 1 a cada `ms` por tipo. */
function throttle(name: string, ms: number) {
  const now = performance.now();
  if (now - (last[name] ?? 0) < ms) return false;
  last[name] = now;
  return true;
}

function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.3, delay = 0, slideTo?: number) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol = 0.2, delay = 0, lowpass = 2000) {
  const a = audio();
  if (!a || !master) return;
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = lowpass;
  const g = a.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

const NOTES = [523, 659, 784, 1047, 1319];

export const sfx = {
  hit(crit = false) {
    if (!throttle('hit', crit ? 40 : 90)) return;
    noise(0.05, crit ? 0.25 : 0.1, 0, crit ? 4000 : 1800);
    if (crit) tone(880, 0.06, 'square', 0.12);
  },
  kill() {
    if (!throttle('kill', 70)) return;
    tone(320, 0.12, 'square', 0.15, 0, 90);
  },
  boss() {
    noise(0.5, 0.45, 0, 400);
    tone(110, 0.6, 'sawtooth', 0.3, 0, 40);
  },
  bossWarn() {
    tone(220, 0.18, 'square', 0.2);
    tone(220, 0.18, 'square', 0.2, 0.25);
  },
  coin() {
    if (!throttle('coin', 60)) return;
    tone(988, 0.07, 'square', 0.15);
    tone(1319, 0.12, 'square', 0.15, 0.07);
  },
  chest() {
    noise(0.15, 0.2, 0, 900);
    NOTES.forEach((f, i) => tone(f, 0.18, 'triangle', 0.22, 0.12 + i * 0.07));
  },
  drop() {
    tone(784, 0.1, 'triangle', 0.2);
    tone(1175, 0.18, 'triangle', 0.2, 0.09);
  },
  level() {
    if (!throttle('level', 400)) return;
    [523, 784, 1047].forEach((f, i) => tone(f, 0.12, 'square', 0.14, i * 0.06));
  },
  craft(rarityIndex: number) {
    noise(0.08, 0.2, 0, 3000);
    NOTES.slice(0, 2 + rarityIndex).forEach((f, i) => tone(f, 0.2, 'triangle', 0.22, 0.1 + i * 0.08));
    if (rarityIndex >= 3) tone(2093, 0.5, 'sine', 0.15, 0.1 + NOTES.length * 0.08);
  },
  fail() {
    tone(196, 0.25, 'sawtooth', 0.2, 0, 98);
  },
  click() {
    if (!throttle('click', 40)) return;
    tone(1400, 0.025, 'square', 0.06);
  },
  evac() {
    noise(1.2, 0.3, 0, 600);
    [262, 330, 392, 523, 659, 784].forEach((f, i) => tone(f, 0.3, 'triangle', 0.2, 0.3 + i * 0.12));
  },
};
