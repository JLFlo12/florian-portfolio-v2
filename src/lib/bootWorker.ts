import { startBoot, type BootRow, type Gate } from './boot';

/* ───────────────────────────────────────────────────────────────
   Worker de l'écran de chargement : l'écran cathodique est dessiné ici, hors du fil principal (OffscreenCanvas),
   pour rester fluide pendant que le site démarre (le fil principal est alors très occupé). La page lui envoie les
   étapes finies (polices, images de l'intro) ; il répond au début de l'extinction et quand l'écran est éteint.
   ─────────────────────────────────────────────────────────────── */

type Msg =
  | { type: 'init'; canvas: OffscreenCanvas; rows: BootRow[]; quick: boolean; width: number; height: number; dpr: number; font: string; hint?: string; waitTap?: boolean; prompt?: string }
  | { type: 'tap' }
  | { type: 'resolve'; gate: Gate }
  | { type: 'resize'; width: number; height: number; dpr: number }
  | { type: 'stop' };

const scope = self as unknown as {
  postMessage: (message: unknown) => void;
  onmessage: ((event: MessageEvent<Msg>) => void) | null;
  requestAnimationFrame?: (cb: () => void) => number;
  fonts?: { add: (face: FontFace) => void };
};

let boot: ReturnType<typeof startBoot> | null = null;
let size = { width: 1, height: 1, dpr: 1 };

scope.onmessage = (event) => {
  const m = event.data;
  if (m.type === 'init') {
    size = { width: m.width, height: m.height, dpr: m.dpr };
    const raf = scope.requestAnimationFrame
      ? (cb: () => void) => scope.requestAnimationFrame!(cb)
      : (cb: () => void) => setTimeout(cb, 16);
    let crt = true;
    boot = startBoot(m.canvas, {
      rows: m.rows, quick: m.quick, hint: m.hint, waitTap: m.waitTap, prompt: m.prompt, ...size,
      now: () => performance.now(),
      raf,
      onFirstFrame: () => scope.postMessage({ type: 'first', crt }),
      onSfx: (e) => scope.postMessage({ type: 'sfx', e }),
      onOff: () => scope.postMessage({ type: 'off', crt }),
      onDone: () => scope.postMessage({ type: 'done' }),
    });
    crt = boot.crt;
    // la police du site, chargée dans le worker (en attendant : la police à chasse fixe du système)
    if (scope.fonts && typeof FontFace !== 'undefined') {
      new FontFace('Departure Mono', `url(${m.font})`, { weight: '400' }).load()
        .then((face) => { scope.fonts!.add(face); boot?.resize(size.width, size.height, size.dpr); })
        .catch(() => { /* police du système */ });
    }
  } else if (m.type === 'resolve') boot?.resolve(m.gate);
  else if (m.type === 'resize') { size = { width: m.width, height: m.height, dpr: m.dpr }; boot?.resize(m.width, m.height, m.dpr); }
  else if (m.type === 'tap') boot?.tap();
  else if (m.type === 'stop') boot?.stop();
};
