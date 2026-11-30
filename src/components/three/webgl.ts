/** Vrai si le navigateur sait afficher du WebGL (sinon : versions de secours en CSS / HTML). */
export const hasWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    (gl as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
};

/* ───────────────────────────────────────────────────────────────
   Puissance graphique, estimée une seule fois d'après la puce que le navigateur annonce. « low » : puce intégrée
   (Intel UHD / Iris / Arc intégré), rendu logiciel, ou machine modeste (≤ 4 cœurs, ≤ 4 Go). Les scènes 3D s'allègent
   alors (résolution plafonnée, sans ombres ni anticrénelage coûteux) et les effets plein écran se figent : la plupart
   des visiteurs (portables de bureau) n'ont pas de carte graphique dédiée. Forçable pour les tests : ?gpu=low|high.
   ─────────────────────────────────────────────────────────────── */
export type GpuTier = 'high' | 'low';
let tierCache: GpuTier | null = null;

export const gpuRenderer = () => {
  try {
    const gl = (document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch { return ''; }
};

export const gpuTier = (): GpuTier => {
  if (tierCache) return tierCache;
  const forced = new URLSearchParams(window.location.search).get('gpu');
  if (forced === 'low' || forced === 'high') return (tierCache = forced);
  const r = gpuRenderer().toLowerCase();
  const software = /swiftshader|llvmpipe|basic render|software/.test(r);
  // Intel intégré : tout sauf les cartes Arc dédiées (« Arc A770 », « Arc B580 »…)
  const intelIntegrated = r.includes('intel') && !/arc\S*\s*(\(tm\)\s*)?[ab]\d{3}/.test(r);
  const cores = navigator.hardwareConcurrency ?? 8;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  tierCache = software || intelIntegrated || cores <= 4 || memory <= 4 ? 'low' : 'high';
  return tierCache;
};

/** Résolution maximale d'un canvas 3D selon la machine (la valeur haute sur une vraie carte graphique). */
export const maxDpr = (high: number, low = 1) => Math.min(window.devicePixelRatio || 1, gpuTier() === 'low' ? low : high);
