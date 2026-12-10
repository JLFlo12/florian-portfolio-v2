import { soundWanted } from './ambient';

/* ───────────────────────────────────────────────────────────────
   Bruitages du démarrage façon PC des années 1980-1990 (écran BIOS, lib/boot.ts), générés en direct (Web Audio) :
   aucun fichier, aucun droit d'auteur. Le relais de l'alimentation claque, le ventilateur et le transformateur
   montent, le tube cathodique se démagnétise (« bwoum »), le haut-parleur du PC bipe, le disque dur gratte à chaque
   vérification, le clavier mécanique tape la commande, puis l'écran s'éteint.
   Les navigateurs interdisent le son avant un clic ou une touche (le défilement ne compte pas) : le contexte audio est
   ouvert au premier clic ou à la première touche (le clic sur le vieux PC de l'intro l'allume). Sans clic avant le
   démarrage, celui-ci reste muet. Le bouton son du site (florian-sound) est respecté.
   ─────────────────────────────────────────────────────────────── */

export type Sfx =
  | { k: 'on' }
  | { k: 'row'; kind: string; dur: number }
  | { k: 'ok' }
  | { k: 'key' }
  | { k: 'ready' }
  | { k: 'off' };

const VOLUME = 0.55;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let hum: { stop: (at: number) => void } | null = null;
const last: Record<string, number> = {};

const build = () => {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 4;
  out = ctx.createGain();
  out.gain.value = VOLUME;
  out.connect(comp).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
};

let armed = false;
/** Ouvre le contexte audio au premier clic ou à la première touche (obligatoire dans les navigateurs). */
export function armBootAudio() {
  if (armed || typeof window === 'undefined') return;
  armed = true;
  const unlock = () => {
    if (!soundWanted()) return;
    if (!ctx) build();
    void ctx?.resume();
  };
  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true });
}

const live = () => (ctx && out && ctx.state === 'running' && soundWanted() ? ctx : null);

/* ——— Briques ——— */
const env = (c: AudioContext, at: number, peak: number, attack: number, decay: number) => {
  const g = c.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  g.connect(out!);
  return g;
};
const burst = (c: AudioContext, at: number, dur: number, type: BiquadFilterType, freq: number, q: number, peak: number) => {
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = c.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  src.connect(f).connect(env(c, at, peak, 0.001, dur));
  src.start(at, Math.random() * 1.5, dur + 0.05);
};
const tone = (c: AudioContext, at: number, type: OscillatorType, from: number, to: number, peak: number, attack: number, decay: number) => {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
  o.connect(env(c, at, peak, attack, decay));
  o.start(at); o.stop(at + attack + decay + 0.05);
};
const limit = (name: string, gap: number, c: AudioContext) => {
  if ((last[name] ?? -1) + gap > c.currentTime) return false;
  last[name] = c.currentTime;
  return true;
};

/* ——— Sons ——— */
const relay = (c: AudioContext, at: number) => {
  burst(c, at, 0.012, 'bandpass', 3200, 1.2, 0.5);
  tone(c, at, 'sine', 140, 70, 0.35, 0.002, 0.05);
};

// alimentation + ventilateur + disque qui prend sa vitesse, tant que l'écran est allumé
const startHum = (c: AudioContext, at: number) => {
  const g = c.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(1, at + 2.2);
  g.connect(out!);
  const fan = c.createBufferSource(); fan.buffer = noise; fan.loop = true;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
  lp.frequency.setValueAtTime(180, at); lp.frequency.exponentialRampToValueAtTime(950, at + 2.5);
  const fg = c.createGain(); fg.gain.value = 0.075;
  fan.connect(lp).connect(fg).connect(g);
  const mains = c.createOscillator(); mains.type = 'sawtooth'; mains.frequency.value = 50;
  const mlp = c.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 160;
  const mg = c.createGain(); mg.gain.value = 0.035;
  mains.connect(mlp).connect(mg).connect(g);
  const disk = c.createOscillator(); disk.type = 'triangle';
  disk.frequency.setValueAtTime(30, at + 0.4); disk.frequency.exponentialRampToValueAtTime(90, at + 3.2);
  const dg = c.createGain(); dg.gain.value = 0.02;
  disk.connect(dg).connect(g);
  const whine = c.createOscillator(); whine.frequency.value = 15625;   // balayage ligne d'un écran cathodique
  const wg = c.createGain(); wg.gain.value = 0.0035;
  whine.connect(wg).connect(g);
  [fan, mains, disk, whine].forEach((s) => s.start(at));
  return {
    stop: (t: number) => {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + 1.6);
      lp.frequency.cancelScheduledValues(t);
      lp.frequency.setValueAtTime(lp.frequency.value, t);
      lp.frequency.exponentialRampToValueAtTime(150, t + 1.6);
      [fan, mains, disk, whine].forEach((s) => s.stop(t + 1.7));
    },
  };
};

// démagnétisation du tube : un « bwoum » grave qui vibre, et quelques crépitements d'électricité statique
const degauss = (c: AudioContext, at: number) => {
  tone(c, at, 'sine', 62, 48, 0.32, 0.02, 0.9);
  tone(c, at, 'square', 124, 96, 0.03, 0.02, 0.5);
  for (let i = 0; i < 9; i++) burst(c, at + 0.05 + Math.random() * 0.45, 0.004, 'highpass', 4500, 0.7, 0.12 + Math.random() * 0.12);
};

// le haut-parleur du PC : bip carré à 1 kHz, un peu adouci
const beep = (c: AudioContext, at: number) => {
  const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 1000;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3500;
  const g = c.createGain();
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.07, at + 0.004);
  g.gain.setValueAtTime(0.07, at + 0.16); g.gain.linearRampToValueAtTime(0, at + 0.17);
  o.connect(f).connect(g).connect(out!);
  o.start(at); o.stop(at + 0.2);
};

// tête du disque dur qui cherche : quelques grattements secs
const seek = (c: AudioContext, at: number, n: number) => {
  for (let i = 0; i < n; i++) {
    const t = at + i * (0.028 + Math.random() * 0.03);
    burst(c, t, 0.005, 'bandpass', 2200 + Math.random() * 900, 2.5, 0.22);
    tone(c, t, 'sine', 820 + Math.random() * 200, 700, 0.04, 0.001, 0.012);
  }
};

// clavier mécanique à ressorts (années 1980) : le clic, le ressort qui chante un peu, la touche qui tape le fond
const key = (c: AudioContext, at: number) => {
  burst(c, at, 0.009, 'bandpass', 2400 + Math.random() * 600, 0.9, 0.38);
  tone(c, at, 'sine', 2100 + Math.random() * 300, 1900, 0.02, 0.001, 0.05);
  burst(c, at + 0.018 + Math.random() * 0.01, 0.02, 'lowpass', 420, 0.8, 0.3);
};

// écran qui s'éteint : un « tchac » et le sifflement qui descend
const powerOff = (c: AudioContext, at: number) => {
  burst(c, at, 0.01, 'bandpass', 1800, 1, 0.3);
  tone(c, at, 'sine', 1800, 70, 0.045, 0.002, 0.3);
  tone(c, at, 'sine', 70, 40, 0.18, 0.005, 0.25);
};

/** Un événement du démarrage (lib/boot.ts, éventuellement depuis le worker). Muet si le son n'est pas ouvert. */
export function bootSfx(e: Sfx) {
  const c = live();
  if (!c) return;
  const at = c.currentTime + 0.01;
  switch (e.k) {
    case 'on':
      relay(c, at);
      hum?.stop(at);
      hum = startHum(c, at + 0.05);
      degauss(c, at + 0.25);
      break;
    case 'row':
      if (e.kind === 'mem' && limit('beep', 1, c)) beep(c, at);   // le bip du BIOS au début du test mémoire
      else if ((e.kind === 'check' || e.kind === 'detect') && limit('seek', 0.06, c)) seek(c, at, 2 + Math.floor(Math.random() * 3));
      break;
    case 'ok':
      if (limit('ok', 0.05, c)) seek(c, at, 1);
      break;
    case 'key':
      if (limit('key', 0.022, c)) key(c, at);
      break;
    case 'ready':
      if (limit('ready', 1, c)) seek(c, at, 5);
      break;
    case 'off':
      powerOff(c, at);
      hum?.stop(at + 0.05);
      hum = null;
      break;
  }
}
