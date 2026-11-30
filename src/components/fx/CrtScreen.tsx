import { useEffect, useRef } from 'react';
import { gpuTier } from '@/components/three/webgl';

/* ───────────────────────────────────────────────────────────────
   Écran cathodique : la page est vue sur une vieille télé (avec les lignes du filtre VHS, .vhs).
   - les coins de l'écran sont arrondis et sombres (le bord du tube), et l'image s'assombrit doucement vers eux ;
   - près de chaque coin, l'image se bombe : elle est tirée vers l'extérieur et se courbe comme sur un tube cathodique
     (déformation en tonneau, nulle vers le centre de l'écran : aucune couture). Filtre SVG feDisplacementMap dans
     backdrop-filter, comme le verre liquide : Chrome / Edge, grand écran seulement ; ailleurs, les coins arrondis.
   Un filtre par coin, recalculé quand la fenêtre change de taille. Rien ne bouge : rien à couper pour les animations
   réduites.
   ─────────────────────────────────────────────────────────────── */

const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;
type Corner = (typeof CORNERS)[number];
const CW = 0.24;    // largeur d'un coin déformé (part de l'écran)
const CH = 0.3;     // hauteur
const K = 0.055;    // courbure du tube

const isChromium = () => {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((b) => /Chromium/.test(b.brand));
};
const sm = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** Carte de déplacement d'un coin : rouge = décalage horizontal, vert = vertical (128 = aucun) ; et son échelle (px). */
function cornerMap(c: Corner, W: number, H: number) {
  const w = Math.round(W * CW), h = Math.round(H * CH);
  const mw = Math.max(8, Math.round(w / 4)), mh = Math.max(8, Math.round(h / 4));   // carte réduite, étirée par feImage
  const left = c.endsWith('l') ? 0 : W - w;
  const top = c.startsWith('t') ? 0 : H - h;
  const off = new Float32Array(mw * mh * 2);
  let max = 1;
  for (let j = 0; j < mh; j++) {
    for (let i = 0; i < mw; i++) {
      const x = ((i + 0.5) / mw) * w, y = ((j + 0.5) / mh) * h;
      const u = (left + x - W / 2) / (W / 2), v = (top + y - H / 2) / (H / 2);
      // 1 au coin de l'écran, 0 sur les bords intérieurs du coin (raccord invisible avec le reste de l'image)
      const fx = sm(c.endsWith('l') ? 1 - x / w : x / w);
      const fy = sm(c.startsWith('t') ? 1 - y / h : y / h);
      const f = fx * fy;
      const dx = u * K * v * v * (W / 2) * f, dy = v * K * u * u * (H / 2) * f;
      off[(j * mw + i) * 2] = dx; off[(j * mw + i) * 2 + 1] = dy;
      max = Math.max(max, Math.abs(dx), Math.abs(dy));
    }
  }
  const scale = Math.ceil(max * 2 + 2);
  const canvas = document.createElement('canvas');
  canvas.width = mw; canvas.height = mh;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(mw, mh);
  for (let k = 0; k < mw * mh; k++) {
    img.data[k * 4] = Math.round(128 + (off[k * 2] / scale) * 255);
    img.data[k * 4 + 1] = Math.round(128 + (off[k * 2 + 1] / scale) * 255);
    img.data[k * 4 + 2] = 128;
    img.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { url: canvas.toDataURL(), w, h, scale };
}

const CrtScreen = () => {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el || !isChromium()) return;
    const wide = window.matchMedia('(min-width: 768px)');
    const build = () => {
      el.classList.toggle('crt--warp', wide.matches && gpuTier() === 'high');   // coins bombés : pas sur puce intégrée
      if (!wide.matches) return;
      const W = window.innerWidth, H = window.innerHeight;
      CORNERS.forEach((c) => {
        const m = cornerMap(c, W, H);
        const filter = el.querySelector<SVGFilterElement>(`#crt-${c}`);
        const image = filter?.querySelector('feImage');
        const map = filter?.querySelector('feDisplacementMap');
        if (!filter || !image || !map) return;
        [filter, image].forEach((n) => { n.setAttribute('width', String(m.w)); n.setAttribute('height', String(m.h)); });
        image.setAttribute('href', m.url);
        map.setAttribute('scale', String(m.scale));
      });
    };
    build();
    window.addEventListener('resize', build);
    wide.addEventListener('change', build);
    return () => { window.removeEventListener('resize', build); wide.removeEventListener('change', build); el.classList.remove('crt--warp'); };
  }, []);

  return (
    <div ref={root} className="crt" aria-hidden="true">
      <svg width="0" height="0" style={{ position: 'absolute' }} focusable="false">
        {CORNERS.map((c) => (
          <filter key={c} id={`crt-${c}`} x="0" y="0" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage result="map" preserveAspectRatio="none" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale="0" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        ))}
      </svg>
      {CORNERS.map((c) => <i key={c} className={`crt__corner crt__corner--${c}`} />)}
    </div>
  );
};

export default CrtScreen;
