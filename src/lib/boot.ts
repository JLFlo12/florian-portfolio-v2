import { createCRT } from './crt';

/* ───────────────────────────────────────────────────────────────
   Démarrage façon vieux PC de l'écran de chargement : le BIOS (en-tête, processeur, test de la mémoire qui compte,
   détection des disques), les vérifications, le lancement du système et une commande tapée lettre à lettre, puis
   « SYSTEM READY ». Le texte est dessiné dans un canvas puis passé dans l'écran cathodique (crt.ts).
   Tout dépend de l'horloge (pas de minuteries) : si le navigateur saute des images, le déroulé ne prend pas de
   retard. Utilisé dans un worker (bootWorker.ts : rendu hors du fil principal, fluide pendant que le site démarre)
   ou, à défaut, directement dans la page.
   Lignes « suivies » (gate) : leur « OK » attend que l'étape soit vraiment finie (les polices).
   Toucher (clic, Échap, Entrée, Espace) : avant « SYSTEM READY », le déroulé s'accélère ; à la première visite, l'écran
   attend ensuite un clic (« CLIQUEZ POUR CONTINUER ») pour s'éteindre et ouvrir le site.
   ─────────────────────────────────────────────────────────────── */

export type Gate = 'fonts';
type Kind = 'head' | 'blank' | 'mem' | 'detect' | 'check' | 'boot' | 'type' | 'ready';
export type BootRow = { kind: Kind; text: string; value?: string; gate?: Gate };

export const bootRows = (): BootRow[] => [
  { kind: 'head', text: 'FLORIAN.GL BIOS v2.6' },
  { kind: 'head', text: '(C) 2026 FLORIANLH.FR' },
  { kind: 'blank', text: '' },
  { kind: 'check', text: 'CPU FGL-486DX2' },
  { kind: 'mem', text: 'MEMORY ' },
  { kind: 'check', text: 'PORTFOLIO.SYS' },
  { kind: 'check', text: 'PROJETS.DAT' },
  { kind: 'check', text: 'NETWORK LINK' },
  { kind: 'check', text: 'FIREWALL' },
  { kind: 'check', text: 'PLANET.SYS' },
  { kind: 'check', text: 'FONTS', gate: 'fonts' },
  { kind: 'blank', text: '' },
  { kind: 'type', text: 'C:\\> ', value: 'PORTFOLIO.EXE' },
  { kind: 'ready', text: 'SYSTEM READY' },
];

// secondes : allumage, ligne, ligne vide, test mémoire, détection, points, « OK », démarrage, lettre tapée, après la
// commande, attente sur « SYSTEM READY », extinction
const TIMING = {
  // le temps de lire le démarrage (plus long qu'avant, à la demande de Florian), un peu moins aux visites suivantes
  first: { on: 0.24, head: 0.16, blank: 0.08, mem: 1.3, detect: 0.55, dots: 0.14, ok: 0.06, boot: 0.9, char: 0.07, after: 0.35, hold: 0.9, off: 0.45 },
  quick: { on: 0.14, head: 0.05, blank: 0.025, mem: 0.3, detect: 0.12, dots: 0.05, ok: 0.025, boot: 0.2, char: 0.018, after: 0.1, hold: 0.3, off: 0.35 },
};
const MEMORY_K = 655360;

export const FONT = '"Departure Mono", ui-monospace, monospace';   // la police mono du site (pixelisée : un vrai écran BIOS)
const ORANGE = '#ff8a2e';
const BRIGHT = '#ffc38c';
const DIM = 'rgba(255, 138, 46, .55)';
const MAX_TEXT_W = 960;   // le texte est dessiné au plus à cette largeur : le shader l'adoucit de toute façon

type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type BootOptions = {
  rows: BootRow[];
  quick: boolean;
  width: number;
  height: number;
  dpr: number;
  /** ligne d'aide en bas de l'écran (« PRESS ESC TO SKIP ») */
  hint?: string;
  /** à « SYSTEM READY », attendre un clic avant de s'éteindre (affiche `prompt`, qui clignote) */
  waitTap?: boolean;
  prompt?: string;
  now: () => number;
  raf: (cb: () => void) => unknown;
  onFirstFrame?: () => void;
  /** bruitages (lib/bootAudio) : allumage, ligne, « OK », touche tapée, prêt, extinction */
  onSfx?: (e: import('./bootAudio').Sfx) => void;
  /** début de l'extinction : le site (ou l'intro) peut démarrer derrière */
  onOff: () => void;
  /** l'écran est éteint */
  onDone: () => void;
};

/** Lance le démarrage sur `screen` (WebGL : écran cathodique ; sinon le texte seul, dessiné dessus). */
export function startBoot(screen: Canvas, opts: BootOptions) {
  const T = opts.quick ? TIMING.quick : TIMING.first;
  const text: Canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
  const crt = createCRT(screen, text);
  const target: Canvas = crt ? text : screen;   // sans WebGL, le texte est dessiné directement sur l'écran
  const ctx = target.getContext('2d') as Ctx2D | null;
  const rows = opts.rows.map((r) => ({ ...r, start: -1, ok: -1, done: -1 }));
  const gateAt: Partial<Record<Gate, number>> = {};
  let W = opts.width, H = opts.height, dpr = opts.dpr;
  let L = { fs: 16, cw: 10, x: 0, y: 0, lh: 24, cols: 40 };
  let next = 0;         // première ligne pas encore terminée
  let clock = 0;        // instant (horloge du déroulé) où la ligne suivante peut commencer
  let readyAt = -1;     // « SYSTEM READY » affiché
  let offAt = -1;       // début de l'extinction (temps réel)
  let stopped = false;
  let t0 = -1;          // l'horloge part de la première image affichée
  let last = 0;
  let vclock = 0;       // horloge du déroulé : accélérée après « passer »
  let speed = 1;
  let lastKey = '';
  let tapped = !opts.waitTap;   // le clic qui ouvre le site (déjà là si on n'attend pas)
  let typedSfx = 0;   // lettres de la commande déjà « tapées » (bruitage)
  const sfx = (e: import('./bootAudio').Sfx) => { try { opts.onSfx?.(e); } catch { /* pas de son */ } };

  const layout = () => {
    crt?.resize(Math.round(W * dpr), Math.round(H * dpr));
    const k = crt ? Math.min(1, MAX_TEXT_W / W) : dpr;
    target.width = Math.max(1, Math.round(W * k));
    target.height = Math.max(1, Math.round(H * k));
    if (!ctx) return;
    const tw = target.width, th = target.height;
    // plein écran : le texte remplit la hauteur (toutes les lignes, plus « CLIQUEZ POUR CONTINUER »), les lignes vont
    // d'un bord à l'autre (pointillés jusqu'à « OK », aligné à droite) ; au moins 26 colonnes (écran étroit)
    const LH = 1.5;
    const x = Math.round(tw * 0.055);
    ctx.font = `400 100px ${FONT}`;
    const cw100 = ctx.measureText('M').width / 100;
    const byH = (th * 0.86) / ((rows.length + 2) * LH);
    const byW = (tw - 2 * x) / (26 * cw100);
    const fs = Math.round(Math.max(9, Math.min(byH, byW)));
    ctx.font = `400 ${fs}px ${FONT}`;
    const cw = ctx.measureText('M').width;
    L = { fs, cw, x, y: Math.round(th * 0.06), lh: Math.round(fs * LH), cols: Math.floor((tw - 2 * x) / cw) };
    lastKey = '';
  };
  layout();

  const durationOf = (r: (typeof rows)[number]) => {
    switch (r.kind) {
      case 'blank': return T.blank;
      case 'mem': return T.mem;
      case 'detect': return T.detect;
      case 'boot': return T.boot;
      case 'type': return (r.value?.length ?? 0) * T.char + T.after;
      default: return T.head;
    }
  };

  // Avance le déroulé jusqu'à `now` (horloge du déroulé) : plusieurs lignes d'un coup si des images ont sauté
  const advance = (now: number) => {
    while (next < rows.length) {
      const r = rows[next];
      if (r.start < 0) {
        if (now < clock) return;
        r.start = clock;
        sfx({ k: 'row', kind: r.kind, dur: durationOf(r) / speed });
      }
      if (r.kind === 'check') {
        const due = r.start + T.dots;
        if (now < due) return;
        if (r.gate) {
          const at = gateAt[r.gate];
          if (at === undefined) return;   // l'étape n'est pas finie : le curseur clignote au bout des points
          r.ok = Math.max(due, at);
        } else r.ok = due;
        r.done = r.ok + T.ok;
        sfx({ k: 'ok' });
      } else {
        if (r.kind === 'ready' && readyAt < 0) { readyAt = r.start; sfx({ k: 'ready' }); }
        r.done = r.start + durationOf(r);
        if (r.kind !== 'ready' && now < r.done) return;
      }
      clock = r.done;
      next++;
    }
  };

  const draw = (now: number) => {
    if (!ctx) return;
    const { fs, cw, x, y, lh, cols } = L;
    ctx.clearRect(0, 0, target.width, target.height);
    if (!crt) { ctx.fillStyle = '#070302'; ctx.fillRect(0, 0, target.width, target.height); }
    ctx.font = `400 ${fs}px ${FONT}`;
    ctx.textBaseline = 'top';
    let cursor: [number, number] | null = null;
    for (let i = 0; i < rows.length && rows[i].start >= 0; i++) {
      const r = rows[i];
      const ly = y + i * lh;
      const p = Math.min(1, (now - r.start) / Math.max(1e-3, durationOf(r)));
      ctx.fillStyle = ORANGE;
      if (r.kind === 'check') {
        const leaders = Math.max(3, cols - r.text.length - 4);
        const grown = Math.min(leaders, Math.ceil(leaders * Math.min(1, (now - r.start) / T.dots)));
        ctx.fillText(`${r.text} ${'.'.repeat(grown)}`, x, ly);
        if (r.ok >= 0 && now >= r.ok) { ctx.fillStyle = BRIGHT; ctx.fillText('OK', x + (cols - 2) * cw, ly); }
        else cursor = [x + (r.text.length + 1 + grown) * cw + cw * 0.3, ly];
      } else if (r.kind === 'mem') {
        // le test de la mémoire compte, par blocs de 64 K, puis « OK »
        const n = Math.round((MEMORY_K * p) / 64) * 64;
        const label = `${r.text}${n}K`;
        if (p >= 1) {
          ctx.fillText(`${label} ${'.'.repeat(Math.max(3, cols - label.length - 4))}`, x, ly);
          ctx.fillStyle = BRIGHT; ctx.fillText('OK', x + (cols - 2) * cw, ly);
        } else {
          ctx.fillText(label, x, ly);
          cursor = [x + label.length * cw + cw * 0.3, ly];
        }
      } else if (r.kind === 'detect') {
        ctx.fillText(r.text, x, ly);
        if (p >= 0.6) { ctx.fillStyle = BRIGHT; ctx.fillText(r.value ?? '', x + (r.text.length + 1) * cw, ly); }
        else cursor = [x + (r.text.length + 1) * cw, ly];
      } else if (r.kind === 'boot') {
        ctx.fillText(`${r.text}${'.'.repeat(1 + (Math.floor(p * 6) % 3))}`, x, ly);
      } else if (r.kind === 'type') {
        const typed = Math.min(r.value?.length ?? 0, Math.floor((now - r.start) / T.char));
        ctx.fillText(`${r.text}${(r.value ?? '').slice(0, typed)}`, x, ly);
        if (r.done < 0 || now < r.done) cursor = [x + (r.text.length + typed) * cw, ly];
      } else if (r.text) {
        ctx.fillStyle = r.kind === 'ready' ? BRIGHT : ORANGE;
        ctx.fillText(r.text, x, ly);
        if (r.kind === 'ready') cursor = [x + (r.text.length + 1) * cw, ly];
      }
    }
    if (cursor && Math.floor(now * 2.4) % 2 === 0) { ctx.fillStyle = ORANGE; ctx.fillRect(cursor[0], cursor[1] + fs * 0.06, cw * 0.9, fs * 1.04); }
    if (opts.hint && readyAt < 0) { ctx.fillStyle = DIM; ctx.fillText(opts.hint, x, target.height - L.y - fs); }
    // prêt : « CLIQUEZ POUR CONTINUER », qui clignote, deux lignes sous « SYSTEM READY »
    if (opts.prompt && readyAt >= 0 && !tapped && Math.floor(now * 1.4) % 2 === 0) {
      ctx.fillStyle = BRIGHT;
      ctx.fillText(opts.prompt, x, L.y + (rows.length + 1) * L.lh);
    }
  };

  const frame = () => {
    if (stopped) return;
    const real = opts.now();
    if (t0 < 0) { t0 = real; last = real; }
    vclock += ((real - last) / 1000) * speed;
    last = real;
    const now = vclock;
    const realNow = (real - t0) / 1000;
    advance(now);
    // touches tapées depuis l'image précédente (une par lettre de la commande)
    for (const r of rows) {
      if (r.kind !== 'type' || r.start < 0) continue;
      const n = Math.max(0, Math.min(r.value?.length ?? 0, Math.floor((now - r.start) / T.char)));
      while (typedSfx < n) { typedSfx++; sfx({ k: 'key' }); }
    }
    // extinction : après un temps sur « SYSTEM READY », ou dès le clic quand on l'attend
    if (readyAt >= 0 && offAt < 0 && (opts.waitTap ? tapped : now >= readyAt + T.hold)) { offAt = realNow; sfx({ k: 'off' }); opts.onOff(); }
    const on = Math.min(1, realNow / T.on);
    const off = offAt < 0 ? 0 : Math.min(1, (realNow - offAt) / T.off);
    // on ne redessine le texte (et on ne l'envoie à la carte graphique) que s'il a changé
    const cur = rows[Math.min(next, rows.length - 1)];
    const step = cur.start >= 0 ? Math.min(40, Math.floor(((now - cur.start) / Math.max(1e-3, durationOf(cur))) * 40)) : 0;
    const key = `${next}|${step}|${Math.floor(now * 2.4) % 2}|${Math.floor(now * 1.4) % 2}|${readyAt >= 0}|${tapped}`;
    if (key !== lastKey) { lastKey = key; draw(now); crt?.update(); }
    crt?.render(realNow, 1 - (1 - on) * (1 - on), off * off);
    if (t0 === real) { sfx({ k: 'on' }); opts.onFirstFrame?.(); }
    if (off >= 1) { stopped = true; crt?.dispose(); opts.onDone(); return; }
    opts.raf(frame);
  };
  opts.raf(frame);

  return {
    /** vrai : écran cathodique (WebGL) ; faux : le texte seul, l'extinction est alors faite par la page (CSS) */
    crt: !!crt,
    resolve: (gate: Gate) => { if (gateAt[gate] === undefined) gateAt[gate] = vclock; },
    /** toucher : avant « SYSTEM READY », le déroulé s'accélère ; après, le clic attendu ouvre le site */
    tap: () => { if (readyAt >= 0) tapped = true; else speed = 12; },
    resize: (w: number, h: number, d: number) => { W = w; H = h; dpr = d; layout(); },
    redraw: () => { lastKey = ''; },
    stop: () => { if (!stopped) { stopped = true; crt?.dispose(); } },
  };
}
