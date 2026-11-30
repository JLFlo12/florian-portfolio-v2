import * as THREE from 'three';

/* ───────────────────────────────────────────────────────────────
   Textures de la lune de l'accueil (three/Planet.tsx), dessinées sur toile au chargement (quelques ms, aucune image à
   télécharger) : couleur (map) et relief (bumpMap) en projection équirectangulaire. Des mers sombres, un sol granuleux,
   des cratères (fond creux, rebord clair, quelques grands avec des traînées), élargis vers les pôles pour rester ronds
   sur la sphère. Tirage fixe : la même lune à chaque visite.
   ─────────────────────────────────────────────────────────────── */

const W = 1024, H = 512;

// générateur pseudo-aléatoire à graine (mulberry32)
const rng = (seed: number) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// bruit : une petite toile de valeurs au hasard, agrandie en douceur
const noise = (rand: () => number, w: number, h: number, lo: number, hi: number) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(lo + (hi - lo) * rand());
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
};

export function moonTextures() {
  const rand = rng(1969);
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const color = make(), bump = make();
  const gc = color.getContext('2d')!, gb = bump.getContext('2d')!;

  // le sol : un gris chaud, granuleux à deux échelles
  gc.fillStyle = '#a69d92'; gc.fillRect(0, 0, W, H);
  gb.fillStyle = '#808080'; gb.fillRect(0, 0, W, H);
  for (const [w, h, a] of [[64, 32, 0.35], [256, 128, 0.22], [512, 256, 0.12]] as const) {
    const n = noise(rand, w, h, 60, 200);
    gc.globalAlpha = a; gc.imageSmoothingEnabled = true; gc.drawImage(n, 0, 0, W, H);
    gb.globalAlpha = a * 0.8; gb.drawImage(n, 0, 0, W, H);
  }
  gc.globalAlpha = 1; gb.globalAlpha = 1;

  // un disque déformé selon la latitude (rond une fois posé sur la sphère), répété de l'autre côté de la couture
  const blob = (g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | CanvasGradient) => {
    const lat = ((y / H) - 0.5) * Math.PI;
    const sx = 1 / Math.max(0.25, Math.cos(lat));
    for (const dx of [0, -W, W]) {
      if (x + dx + r * sx < 0 || x + dx - r * sx > W) continue;
      g.save(); g.translate(x + dx, y); g.scale(sx, 1);
      g.fillStyle = fill; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  };
  const radial = (g: CanvasRenderingContext2D, r: number, stops: [number, string][]) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    stops.forEach(([o, c]) => gr.addColorStop(o, c));
    return gr;
  };

  // les mers : de grandes plaines sombres, groupées sur une face (comme la face visible de la Lune)
  for (let i = 0; i < 26; i++) {
    const x = W * (0.18 + 0.42 * rand()), y = H * (0.25 + 0.45 * rand()), r = 30 + 70 * rand();
    blob(gc, x, y, r, radial(gc, r, [[0, 'rgba(70, 64, 58, .55)'], [0.7, 'rgba(78, 71, 64, .35)'], [1, 'rgba(78, 71, 64, 0)']]));
    blob(gb, x, y, r, radial(gb, r, [[0, 'rgba(70, 70, 70, .35)'], [1, 'rgba(70, 70, 70, 0)']]));
  }

  // les cratères : beaucoup de petits, peu de grands ; fond creux et rebord clair
  for (let i = 0; i < 700; i++) {
    const r = 1.5 + Math.pow(rand(), 3.2) * 34;
    const x = W * rand(), y = H * (0.06 + 0.88 * rand());
    blob(gc, x, y, r * 1.25, radial(gc, r * 1.25, [[0, 'rgba(92, 86, 79, .35)'], [0.72, 'rgba(96, 90, 82, .25)'], [0.82, 'rgba(214, 206, 194, .45)'], [1, 'rgba(214, 206, 194, 0)']]));
    blob(gb, x, y, r * 1.25, radial(gb, r * 1.25, [[0, 'rgba(30, 30, 30, .7)'], [0.7, 'rgba(60, 60, 60, .5)'], [0.82, 'rgba(235, 235, 235, .75)'], [1, 'rgba(235, 235, 235, 0)']]));
    // quelques grands cratères jeunes : des traînées claires tout autour
    if (r > 20 && rand() < 0.5) {
      gc.save(); gc.translate(x, y); gc.strokeStyle = 'rgba(226, 219, 207, .18)'; gc.lineWidth = 1.2;
      for (let k = 0; k < 18; k++) {
        const a = rand() * Math.PI * 2, len = r * (2 + 4 * rand());
        gc.beginPath(); gc.moveTo(Math.cos(a) * r, Math.sin(a) * r); gc.lineTo(Math.cos(a) * len, Math.sin(a) * len * 0.8); gc.stroke();
      }
      gc.restore();
    }
  }

  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bump);
  return { map, bumpMap };
}
