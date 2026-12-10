import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { hashSeed, makeRng } from '../utils/rng';
import type { QualityPreset } from '../engine/quality';
import { CANOPY, CARGO, DECK, HUB, PODS, PORTHOLES, SAS, SKIN, SPINE_R, engineRadius, hullPatch, noseRadius, onHull, type Porthole } from './hull';

/** Ce que le joueur sait déjà, pour que les notes de bord évoluent avec l'histoire. */
export interface InteriorContext {
  knows: (id: string) => boolean;
  discoveries: number;
}

export interface InteriorNote {
  id: string;
  title: string;
  text: string;
  /** 'seat' : reprendre les commandes. 'knock' : un bruit accompagne la lecture. */
  action?: 'seat' | 'knock';
}

export interface InteriorStatus {
  system: string;
  speed: string;
  target: string;
  distance: string;
}

export interface WalkInput {
  forward: number;
  strafe: number;
  turn: number;
  lookX: number;
  lookY: number;
  run: boolean;
}

type Mat =
  | 'wall' | 'floor' | 'frame' | 'dark' | 'panel' | 'white' | 'rail' | 'cloth' | 'rubber' | 'copper' | 'strap' | 'hazard' | 'body'
  | 'visor' | 'light' | 'screen' | 'label' | 'red' | 'green' | 'ember' | 'cryo' | 'glass' | 'frost';
type Rect = [number, number, number, number]; // x0, x1, z0, z1
interface Room { name: string; rect: Rect }
interface Hole { z0: number; z1: number; t0: number; t1: number }
interface Spot { id: string; x: number; y: number; z: number; label: string; title: string; text: (c: InteriorContext) => string; action?: 'seat' | 'knock' }

/** Tout est en mètres, dans le repère de la maquette : plancher en y = DECK, axe du vaisseau en y = 0. */
const F = DECK;
const EYE = 1.64;
const DOOR_W = 0.96;
const DOOR_H = 1.95;
const SILL = 0.1;
const DEG = Math.PI / 180;

// Rayons intérieurs (coque moins isolation et conduites)
const R_SPINE = SPINE_R - SKIN;
const R_HUB = HUB.r - SKIN;
const R_POD = PODS.r - SKIN;
const R_SAS = SAS.r - SKIN;
const R_CARGO = CARGO.r - SKIN;
const rNose = (z: number) => noseRadius(z) - SKIN;
const rEngine = (z: number) => engineRadius(z) - 0.25;
const halfWidth = (r: number) => Math.sqrt(Math.max(0, r * r - F * F));

// Cloisons, d'avant en arrière
const Z = {
  front: CANOPY.front.z, bridgeMess: -31, messSpine: -26.6,
  hubFront: HUB.z0 + SKIN, hubBack: HUB.z1 - SKIN,
  cargoFront: CARGO.z0 + SKIN, cargoBack: CARGO.z1 - SKIN,
  engineFront: 23.22, engineBack: 30.1,
  podFront: PODS.z0 + SKIN, podBack: PODS.z1 - SKIN,
};
const SAS_IN = SAS.x0 + SKIN;
const SAS_OUT = SAS.x1 - SKIN;
const POD_DOOR = 1;
const SEALED_Z = 3.2;
const REACTOR = { z0: 25.4, z1: 29.2, r: 1.2, hole: 1.45 };

const ROOMS: Room[] = [
  { name: 'Sas', rect: [1.3, 5.3, -21.5, -18.5] },
  { name: 'Laboratoire', rect: [-5, -2.1, Z.podFront, Z.podBack] },
  { name: 'Cryogénie', rect: [2.1, 5, Z.podFront, Z.podBack] },
  { name: 'Passerelle', rect: [-3, 3, -37.5, Z.bridgeMess] },
  { name: 'Salle commune', rect: [-3.3, 3.3, Z.bridgeMess, Z.messSpine] },
  { name: 'Quartiers de l’équipage', rect: [-2.2, 2.2, Z.hubFront, Z.hubBack] },
  { name: 'Soute', rect: [-2.4, 2.4, Z.cargoFront, Z.cargoBack] },
  { name: 'Salle des machines', rect: [-5, 5, Z.engineFront, 31] },
  { name: 'Coursive avant', rect: [-2.1, 2.1, Z.messSpine, Z.hubFront] },
  { name: 'Coursive arrière', rect: [-2.1, 2.1, Z.hubBack, Z.engineFront] },
];

const STORY = { beacon: 'ECHO-1', wreck: 'ORPH-M', rift: 'FAILLE', twin: 'AETH-0' };

/** Tout ce qu'on peut examiner à bord. Les textes changent quand l'enquête avance. */
const SPOTS: Spot[] = [
  { id: 'seat', x: -0.6, y: F + 0.95, z: -35.1, label: 'Reprendre les commandes', title: '', text: () => '', action: 'seat' },
  {
    id: 'log', x: -0.6, y: F + 0.95, z: -36.55, label: 'Lire le journal de bord', title: 'Journal de bord',
    text: (c) => [
      'AETHER-01, jour 847. Équipage : six. Éveillés : un. Mission : cartographier NEMESIS-01. Durée prévue : 300 jours. Dernier contact avec la Terre : jour 0.',
      c.knows(STORY.beacon) && 'Balise ORPHÉE analysée. Cette expédition ne figure dans aucune archive de bord.',
      c.knows(STORY.wreck) && 'Le signal répété précède nos émissions de onze secondes. Erreur d’horloge exclue, vérifiée trois fois.',
      c.knows(STORY.rift) && 'Le code relayé par l’anomalie est le nôtre. Je n’ai rien émis.',
      c.knows(STORY.twin) && 'L’épave porte notre numéro de coque. Je suis descendu vérifier le nôtre. Il est toujours là.',
    ].filter(Boolean).join('\n\n'),
  },
  {
    id: 'desk', x: -1.25, y: F + 0.8, z: -14.2, label: 'Lire la note sur le bureau', title: 'Votre bureau',
    text: (c) => 'Une liste, de votre main : « Vérifier les filtres. Réveiller Ilse au jour 900. Ne pas oublier de dormir. »'
      + (c.knows(STORY.twin) ? '\n\nDessous, une seconde note de la même écriture, que vous ne vous souvenez pas d’avoir écrite : « Tu l’as déjà fait. Tu le referas. Ne réveille personne. »' : ''),
  },
  { id: 'lockers', x: 1.2, y: F + 1.2, z: -11.75, label: 'Ouvrir les casiers', title: 'Casiers', text: () => 'Cinq casiers fermés à clé. Le sixième, le vôtre, est ouvert. Il contient deux combinaisons de vol à votre nom. Vous n’en avez emporté qu’une.' },
  { id: 'cryo', x: 2.2, y: F + 1.25, z: -0.6, label: 'Consulter le terminal', title: 'Cryogénie', text: () => 'Capsules 1 à 5 : sommeil nominal.\nCapsule 6 : ouverte, occupant éveillé.\nCapsule 7 : sommeil nominal.\n\nCette salle ne compte que six capsules.' },
  { id: 'pod', x: 4.15, y: F + 1.3, z: 0.2, label: 'Regarder dans la capsule', title: 'Capsule 3', text: () => 'Sous le givre, un visage. Les yeux sont ouverts. Le moniteur indique : sommeil profond, aucun rêve.' },
  { id: 'lab', x: -4.7, y: F + 1.25, z: 2.2, label: 'Consulter le terminal', title: 'Laboratoire', text: (c) => `Découvertes cataloguées : ${c.discoveries}.\nÉchantillons physiques : aucun.\n\nRemarque automatique : l’horloge de bord a été remise à zéro 61 fois. Aucune remise à zéro n’est prévue par la procédure.` },
  { id: 'table', x: 0.4, y: F + 0.8, z: -28.8, label: 'Regarder la table', title: 'Salle commune', text: () => 'Six couverts, dressés depuis le départ. Un seul a servi. La tasse est encore tiède. Vous n’avez pas fait de café aujourd’hui.' },
  { id: 'suits', x: 3.4, y: F + 1.2, z: SAS.z, label: 'Compter les combinaisons', title: 'Sas', text: () => 'Six emplacements, cinq combinaisons. La sixième n’est pas à bord.\n\nRegistre : le sas a été ouvert une fois, de l’extérieur, il y a 61 jours.' },
  { id: 'crate', x: 0.75, y: F + 0.6, z: 21, label: 'Examiner la caisse', title: 'Soute', text: () => 'Une caisse sans étiquette, absente du manifeste. Les sangles sont neuves. Elle est tiède au toucher.' },
  {
    id: 'sealed', x: 0, y: F + 2.1, z: SEALED_Z, label: 'Examiner l’écoutille', title: 'Compartiment 4',
    text: (c) => 'Scellé sur ordre du commandant. Le commandant, c’est vous. Vous ne vous souvenez pas d’avoir donné cet ordre.'
      + (c.knows(STORY.rift) ? '\n\nOn frappe de l’autre côté. Trois coups, espacés. Puis plus rien.' : ''),
    action: 'knock',
  },
  { id: 'reactor', x: 1.7, y: F + 1.05, z: 24.2, label: 'Consulter le pupitre', title: 'Salle des machines', text: () => 'Réacteur à 31 %. Autonomie restante : 212 ans. C’est bien plus qu’il n’en faut pour rentrer.\n\nAucune trajectoire de retour n’a jamais été programmée.' },
];

// ── Textures dessinées au chargement (aucun fichier externe) ──

type Ctx = CanvasRenderingContext2D;
const canvas2d = (w: number, h = w) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { canvas: c, ctx: c.getContext('2d')! };
};

/** Couleur, relief et rugosité dessinés ensemble, répétés tous les `tile` mètres. */
const surfaceKit = (seed: string, size: number, tile: number, draw: (c: Ctx, b: Ctx, r: Ctx, rng: () => number, S: number) => void) => {
  const rng = makeRng(hashSeed(seed));
  const layers = [canvas2d(size), canvas2d(size), canvas2d(size)];
  draw(layers[0].ctx, layers[1].ctx, layers[2].ctx, rng, size);
  return layers.map(({ canvas }, i) => {
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1 / tile, 1 / tile);
    texture.anisotropy = 8;
    if (i === 0) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }) as [THREE.CanvasTexture, THREE.CanvasTexture, THREE.CanvasTexture];
};

const grime = (c: Ctx, rng: () => number, S: number, count: number, alpha: number) => {
  for (let i = 0; i < count; i++) {
    const x = rng() * S, y = rng() * S, radius = 20 + rng() * S * 0.12;
    const g = c.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(30,26,20,${alpha * (0.4 + rng() * 0.6)})`);
    g.addColorStop(1, 'rgba(30,26,20,0)');
    c.fillStyle = g;
    c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
};

const scratches = (c: Ctx, rng: () => number, S: number, count: number, style: string) => {
  c.strokeStyle = style;
  c.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    const x = rng() * S, y = rng() * S, a = rng() * Math.PI, l = 6 + rng() * 40;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
};

/** Cloisons : panneaux peints démontables, joints, vis, grilles d'aération, étiquettes, usure. */
const wallKit = () => surfaceKit('wall-panels', 1024, 2.4, (c, b, r, rng, S) => {
  c.fillStyle = '#b3b7bb'; c.fillRect(0, 0, S, S);
  b.fillStyle = '#808080'; b.fillRect(0, 0, S, S);
  r.fillStyle = 'rgb(150,150,150)'; r.fillRect(0, 0, S, S);
  const cols = 4, rows = 3, cw = S / cols, rh = S / rows;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const wide = x < cols - 1 && rng() < 0.22;
    const px = x * cw, py = y * rh, w = cw * (wide ? 2 : 1), h = rh;
    const k = 0.94 + rng() * 0.09;
    c.fillStyle = `rgb(${[179, 183, 187].map((v) => Math.round(v * k)).join(',')})`;
    c.fillRect(px, py, w, h);
    r.fillStyle = `rgb(${Math.round(125 + rng() * 55)},0,0)`.replace(/rgb\((\d+),0,0\)/, (_m, v) => `rgb(${v},${v},${v})`);
    r.fillRect(px, py, w, h);
    // Joint en creux, puis arête biseautée
    b.strokeStyle = '#2a2a2a'; b.lineWidth = 6; b.strokeRect(px + 3, py + 3, w - 6, h - 6);
    b.strokeStyle = '#a4a4a4'; b.lineWidth = 3; b.strokeRect(px + 8, py + 8, w - 16, h - 16);
    c.strokeStyle = 'rgba(38,42,48,.6)'; c.lineWidth = 3; c.strokeRect(px + 1.5, py + 1.5, w - 3, h - 3);
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 2; c.strokeRect(px + 6, py + 6, w - 12, h - 12);
    // Vis aux angles
    for (const [vx, vy] of [[px + 18, py + 18], [px + w - 18, py + 18], [px + 18, py + h - 18], [px + w - 18, py + h - 18]]) {
      c.fillStyle = 'rgba(70,74,80,.75)'; c.beginPath(); c.arc(vx, vy, 5.5, 0, Math.PI * 2); c.fill();
      b.fillStyle = '#cfcfcf'; b.beginPath(); b.arc(vx, vy, 5, 0, Math.PI * 2); b.fill();
      b.fillStyle = '#6a6a6a'; b.fillRect(vx - 4, vy - 1, 8, 2);
    }
    const roll = rng();
    if (roll < 0.16) {
      // Grille d'aération
      const gx = px + w * 0.22, gw = w * 0.56;
      for (let k2 = 0; k2 < 8; k2++) {
        const gy = py + h * 0.28 + k2 * 15;
        c.fillStyle = 'rgba(22,25,29,.9)'; c.fillRect(gx, gy, gw, 7);
        b.fillStyle = '#1e1e1e'; b.fillRect(gx, gy, gw, 7);
        b.fillStyle = '#b8b8b8'; b.fillRect(gx, gy + 7, gw, 2);
      }
    } else if (roll < 0.27) {
      // Plaque signalétique
      const lx = px + 26 + rng() * (w - 160), ly = py + 30 + rng() * (h - 90);
      c.fillStyle = rng() < 0.5 ? '#d9c06a' : '#e4e6e8';
      c.fillRect(lx, ly, 104, 34);
      c.fillStyle = 'rgba(20,22,26,.8)';
      c.fillRect(lx + 8, ly + 8, 60 + rng() * 30, 5); c.fillRect(lx + 8, ly + 19, 40 + rng() * 40, 4);
      b.fillStyle = '#9a9a9a'; b.fillRect(lx, ly, 104, 34);
    } else if (roll < 0.36) {
      // Trappe de visite avec poignée
      const ax = px + w * 0.3, ay = py + h * 0.3, aw = w * 0.4, ah = h * 0.4;
      b.strokeStyle = '#3a3a3a'; b.lineWidth = 4; b.strokeRect(ax, ay, aw, ah);
      c.strokeStyle = 'rgba(40,44,50,.55)'; c.lineWidth = 2; c.strokeRect(ax, ay, aw, ah);
      b.fillStyle = '#d8d8d8'; b.fillRect(ax + aw / 2 - 18, ay + ah - 20, 36, 8);
    }
  }
  grime(c, rng, S, 46, 0.16);
  scratches(c, rng, S, 160, 'rgba(255,255,255,.07)');
  scratches(c, rng, S, 60, 'rgba(30,30,30,.08)');
  // Traces de doigts : la rugosité baisse là où l'on touche
  for (let i = 0; i < 30; i++) {
    const x = rng() * S, y = rng() * S, radius = 10 + rng() * 40;
    const g = r.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, 'rgba(70,70,70,.4)'); g.addColorStop(1, 'rgba(70,70,70,0)');
    r.fillStyle = g; r.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
});

/** Plancher : tôle larmée antidérapante, plaques de 1,2 m, usure au centre. */
const floorKit = () => surfaceKit('floor-plates', 512, 1.2, (c, b, r, rng, S) => {
  c.fillStyle = '#464a50'; c.fillRect(0, 0, S, S);
  b.fillStyle = '#5a5a5a'; b.fillRect(0, 0, S, S);
  r.fillStyle = 'rgb(190,190,190)'; r.fillRect(0, 0, S, S);
  const step = 24;
  for (let gy = 0; gy < S / step; gy++) for (let gx = 0; gx < S / step; gx++) {
    const x = gx * step + step / 2, y = gy * step + step / 2, a = (gx + gy) % 2 ? Math.PI / 4 : -Math.PI / 4;
    for (const [ctx, style] of [[c, 'rgba(112,118,126,.85)'], [b, '#d6d6d6'], [r, 'rgb(95,95,95)']] as [Ctx, string][]) {
      ctx.fillStyle = style;
      ctx.beginPath(); ctx.ellipse(x, y, 8, 2.4, a, 0, Math.PI * 2); ctx.fill();
    }
  }
  b.strokeStyle = '#202020'; b.lineWidth = 4; b.strokeRect(2, 2, S - 4, S - 4);
  c.strokeStyle = 'rgba(16,18,22,.8)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, S - 3, S - 3);
  for (const [vx, vy] of [[14, 14], [S - 14, 14], [14, S - 14], [S - 14, S - 14], [S / 2, 14], [S / 2, S - 14]]) {
    b.fillStyle = '#e0e0e0'; b.beginPath(); b.arc(vx, vy, 5, 0, Math.PI * 2); b.fill();
  }
  grime(c, rng, S, 26, 0.22);
  scratches(c, rng, S, 120, 'rgba(200,205,210,.08)');
});

/** Bandes de danger jaunes et noires. */
const hazardTexture = () => {
  const { canvas, ctx } = canvas2d(128);
  ctx.fillStyle = '#d9a514'; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#16171a';
  for (let i = -2; i < 6; i++) {
    ctx.beginPath(); ctx.moveTo(i * 32, 0); ctx.lineTo(i * 32 + 16, 0); ctx.lineTo(i * 32 + 16 + 128, 128); ctx.lineTo(i * 32 + 128, 128); ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
};

const LABELS = ['PASSERELLE', 'SALLE COMMUNE', 'COURSIVE A', 'SAS', 'QUARTIERS', 'COURSIVE B', 'LABORATOIRE', 'CRYOGÉNIE', 'SOUTE', 'MACHINES', 'COMPARTIMENT 4 · SCELLÉ', 'ANNEAU', 'ZONE CONTRÔLÉE', 'AETHER-01', 'SORTIE', 'EXTINCTEUR'] as const;
type Label = (typeof LABELS)[number];

/** Pochoirs peints sur les cloisons, tous dans une seule texture. */
const labelAtlas = () => {
  const { canvas, ctx } = canvas2d(1024);
  const widths: number[] = [];
  const rng = makeRng(hashSeed('stencil'));
  ctx.font = '700 44px "Hubot Sans", "Arial Narrow", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  (ctx as Ctx & { letterSpacing?: string }).letterSpacing = '6px';
  LABELS.forEach((text, i) => {
    ctx.fillStyle = '#e2e5e8';
    ctx.fillText(text, 6, i * 64 + 34);
    widths.push(Math.min(1018, ctx.measureText(text).width + 16 + text.length * 6));
  });
  // Peinture usée : des trous dans le pochoir
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 2600; i++) { ctx.fillStyle = `rgba(0,0,0,${0.3 + rng() * 0.7})`; ctx.fillRect(rng() * 1024, rng() * 1024, 1 + rng() * 3, 1 + rng() * 2); }
  ctx.globalCompositeOperation = 'source-over';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, widths };
};

/** Écrans de bord : huit vues sobres dans une seule texture (2 colonnes × 4 lignes). */
const screenAtlas = () => {
  const { canvas, ctx } = canvas2d(1024);
  const rng = makeRng(hashSeed('screens'));
  const blue = (a: number) => `rgba(120,170,220,${a})`;
  const cell = (i: number, draw: (x: number, y: number, w: number, h: number) => void) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 256;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, 512, 256); ctx.clip();
    const g = ctx.createLinearGradient(x, y, x, y + 256);
    g.addColorStop(0, '#07101a'); g.addColorStop(1, '#03070b');
    ctx.fillStyle = g; ctx.fillRect(x, y, 512, 256);
    ctx.fillStyle = blue(0.18); ctx.fillRect(x + 16, y + 14, 480, 2);
    draw(x + 16, y + 26, 480, 214);
    // Trame de l'écran
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    for (let k = 0; k < 256; k += 3) ctx.fillRect(x, y + k, 512, 1);
    ctx.restore();
  };
  ctx.lineWidth = 2;
  // 0 : silhouette du vaisseau
  cell(0, (x, y, w, h) => {
    ctx.strokeStyle = blue(0.75);
    const m = h / 2 + y, s = w / 90;
    ctx.beginPath(); ctx.moveTo(x + 4 * s, m); ctx.lineTo(x + 12 * s, m - 3.3 * s * 2); ctx.lineTo(x + 20 * s, m - 3.3 * s * 2); ctx.lineTo(x + 22 * s, m - 1.5 * s * 2);
    ctx.lineTo(x + 70 * s, m - 1.5 * s * 2); ctx.lineTo(x + 72 * s, m - 5 * s * 2); ctx.lineTo(x + 80 * s, m - 5 * s * 2); ctx.lineTo(x + 80 * s, m + 5 * s * 2);
    ctx.lineTo(x + 72 * s, m + 5 * s * 2); ctx.lineTo(x + 70 * s, m + 1.5 * s * 2); ctx.lineTo(x + 22 * s, m + 1.5 * s * 2); ctx.lineTo(x + 20 * s, m + 3.3 * s * 2); ctx.lineTo(x + 12 * s, m + 3.3 * s * 2); ctx.closePath(); ctx.stroke();
    ctx.strokeRect(x + 34 * s, m - 10.5 * s * 2, 2 * s, 21 * s * 2);
    ctx.fillStyle = '#e58a32'; ctx.fillRect(x + 50 * s, m - 4, 8, 8);
  });
  // 1 : courbes lentes
  cell(1, (x, y, w, h) => {
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = blue(0.35 + k * 0.2);
      ctx.beginPath();
      let v = 0.5;
      for (let i = 0; i <= 60; i++) { v = Math.min(0.9, Math.max(0.1, v + (rng() - 0.5) * 0.12)); const px = x + (i / 60) * w, py = y + h * (0.15 + k * 0.28) + v * 50; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke();
    }
  });
  // 2 : listes
  cell(2, (x, y) => {
    for (let i = 0; i < 9; i++) { ctx.fillStyle = blue(i === 3 ? 0.85 : 0.4); ctx.fillRect(x, y + i * 22, 60 + rng() * 260, 8); ctx.fillRect(x + 380, y + i * 22, 30 + rng() * 60, 8); }
  });
  // 3 : carte du système
  cell(3, (x, y, w, h) => {
    ctx.strokeStyle = blue(0.12);
    for (let i = 0; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(x + (i / 12) * w, y); ctx.lineTo(x + (i / 12) * w, y + h); ctx.stroke(); }
    ctx.strokeStyle = blue(0.4);
    for (const rad of [30, 62, 98]) { ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, rad, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = blue(0.9);
    for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(x + rng() * w, y + rng() * h, 2.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = '#e58a32'; ctx.beginPath(); ctx.arc(x + w * 0.68, y + h * 0.34, 9, 0, Math.PI * 2); ctx.stroke();
  });
  // 4 : constantes d'un dormeur, presque plates
  cell(4, (x, y, w, h) => {
    ctx.strokeStyle = 'rgba(130,210,230,.8)';
    ctx.beginPath(); ctx.moveTo(x, y + h * 0.4);
    for (let i = 0; i <= w; i += 4) ctx.lineTo(x + i, y + h * 0.4 - (i % 220 < 8 ? 14 : 0));
    ctx.stroke();
    ctx.fillStyle = blue(0.35); ctx.fillRect(x, y + h * 0.72, w * 0.8, 10);
    ctx.fillStyle = blue(0.8); ctx.fillRect(x, y + h * 0.72, w * 0.08, 10);
  });
  // 5 : réacteur
  cell(5, (x, y, w, h) => {
    const cx = x + 110, cy = y + h / 2;
    ctx.strokeStyle = blue(0.4);
    for (const rad of [40, 70, 92]) { ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = '#e58a32'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, cy, 70, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * 0.31); ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) { ctx.fillStyle = blue(0.5); ctx.fillRect(x + 250, y + 20 + i * 30, 120 + rng() * 100, 8); }
  });
  // 6 : veille
  cell(6, (x, y, w, h) => {
    ctx.fillStyle = blue(0.5);
    ctx.font = '600 30px "Departure Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AETHER-01', x + w / 2, y + h / 2);
    ctx.textAlign = 'left';
    ctx.fillRect(x + w / 2 - 60, y + h / 2 + 18, 120, 2);
  });
  // 7 : alerte, ambre
  cell(7, (x, y, w) => {
    for (let i = 0; i < 6; i++) { ctx.fillStyle = `rgba(229,138,50,${i === 0 ? 0.95 : 0.45})`; ctx.fillRect(x, y + i * 30, i === 0 ? w : 80 + rng() * 300, i === 0 ? 14 : 8); }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

// ── Géométrie ──

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const uniqSorted = (values: number[], eps = 0.004) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.filter((v, i) => i === 0 || v - sorted[i - 1] > eps);
};

/** Assemble une géométrie non indexée à partir de triangles. */
class Builder {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  vertex(x: number, y: number, z: number, n: THREE.Vector3, u: number, v: number, ao: number) {
    this.positions.push(x, y, z); this.normals.push(n.x, n.y, n.z); this.uvs.push(u, v); this.colors.push(ao, ao, ao);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.userData.baked = true;
    return g;
  }
}

interface ShellSpec { cx?: number; z0: number; z1: number; r: (z: number) => number; full?: boolean; holes?: Hole[]; extraZ?: number[]; extraT?: number[] }

/**
 * Paroi intérieure d'un module cylindrique ou conique, du plancher au plancher en passant par
 * le plafond (ou cercle complet). Les ouvertures (portes, hublots, vitres) sont des cellules omises.
 * Ombrage d'occlusion cuit dans les couleurs de sommets : coins sombres au ras du sol et des cloisons.
 */
const shell = (s: ShellSpec) => {
  const cx = s.cx ?? 0, holes = s.holes ?? [];
  const conic = s.r(s.z0) !== s.r(s.z1) || s.r((s.z0 + s.z1) / 2) !== s.r(s.z0);
  const zs: number[] = [s.z0, s.z1, s.z0 + 0.4, s.z1 - 0.4, ...(s.extraZ ?? [])];
  holes.forEach((h) => zs.push(h.z0, h.z1));
  if (conic) for (let z = s.z0; z < s.z1; z += 0.6) zs.push(z);
  const rings = uniqSorted(zs.filter((z) => z >= s.z0 && z <= s.z1));
  const base: number[] = [];
  for (let d = -171; d <= 171; d += 9) base.push(d * DEG);
  const thetas = uniqSorted([...base, ...holes.flatMap((h) => [h.t0, h.t1]), ...(s.extraT ?? [])]);
  const out = new Builder();
  const n = new THREE.Vector3();
  const floorAngle = (r: number) => (s.full ? Math.PI : Math.acos(THREE.MathUtils.clamp(F / r, -1, 1)));
  const put = (z: number, t: number, r: number, slope: number) => {
    const sin = Math.sin(t), cos = Math.cos(t);
    const y = r * cos;
    n.set(-sin, -cos, slope).normalize();
    const ao = (0.5 + 0.5 * smooth(0, 0.7, y - F)) * (0.72 + 0.28 * smooth(0, 0.45, Math.min(z - s.z0, s.z1 - z)));
    out.vertex(cx + r * sin, y, z, n, r * t, z, ao);
  };
  for (let k = 0; k < rings.length - 1; k++) {
    const za = rings[k], zb = rings[k + 1];
    const ra = s.r(za), rb = s.r(zb);
    const slope = (rb - ra) / (zb - za);
    const ta = floorAngle(ra), tb = floorAngle(rb);
    const limit = Math.min(ta, tb) - 0.02;
    const inner = thetas.filter((t) => Math.abs(t) < limit);
    const colsA = [-ta, ...inner, ta], colsB = [-tb, ...inner, tb];
    for (let j = 0; j < colsA.length - 1; j++) {
      const tm = (colsA[j] + colsA[j + 1] + colsB[j] + colsB[j + 1]) / 4, zm = (za + zb) / 2;
      if (holes.some((h) => zm > h.z0 && zm < h.z1 && tm > h.t0 && tm < h.t1)) continue;
      // a b / c d : triangles tournés vers l'axe
      put(za, colsA[j], ra, slope); put(za, colsA[j + 1], ra, slope); put(zb, colsB[j], rb, slope);
      put(za, colsA[j + 1], ra, slope); put(zb, colsB[j + 1], rb, slope); put(zb, colsB[j], rb, slope);
    }
  }
  return out.build();
};

/** Plancher plat entre les deux parois d'un module, avec des trous rectangulaires éventuels. */
const deck = (cx: number, z0: number, z1: number, r: (z: number) => number, holes: Rect[] = []) => {
  const zs = [z0, z1, z0 + 0.4, z1 - 0.4, ...holes.flatMap((h) => [h[2], h[3]])];
  if (r(z0) !== r(z1)) for (let z = z0; z < z1; z += 0.6) zs.push(z);
  const rings = uniqSorted(zs.filter((z) => z >= z0 && z <= z1));
  const fixed = holes.flatMap((h) => [h[0], h[1]]);
  const out = new Builder();
  const up = new THREE.Vector3(0, 1, 0);
  const put = (x: number, z: number, w: number) => {
    const edge = Math.min(x - (cx - w), cx + w - x);
    const ao = (0.5 + 0.5 * smooth(0, 0.55, edge)) * (0.7 + 0.3 * smooth(0, 0.45, Math.min(z - z0, z1 - z)));
    out.vertex(x, F, z, up, x, z, ao);
  };
  for (let k = 0; k < rings.length - 1; k++) {
    const za = rings[k], zb = rings[k + 1];
    const wa = halfWidth(r(za)), wb = halfWidth(r(zb));
    const cols = (w: number) => uniqSorted([cx - w, cx - w + 0.5, cx + w - 0.5, cx + w, ...fixed.filter((x) => Math.abs(x - cx) < Math.min(wa, wb) - 0.5)]);
    const A = cols(wa), B = cols(wb);
    for (let j = 0; j < Math.min(A.length, B.length) - 1; j++) {
      const xm = (A[j] + A[j + 1]) / 2, zm = (za + zb) / 2;
      if (holes.some(([hx0, hx1, hz0, hz1]) => xm > hx0 && xm < hx1 && zm > hz0 && zm < hz1)) continue;
      put(A[j], za, wa); put(B[j], zb, wb); put(A[j + 1], za, wa);
      put(A[j + 1], za, wa); put(B[j], zb, wb); put(B[j + 1], zb, wb);
    }
  }
  return out.build();
};

/**
 * Retire les triangles d'aire quasi nulle (géométrie non indexée). La triangulation des formes à
 * trous en produit parfois ; leurs dérivées d'écran dégénérées donnent un NaN dans le relief
 * (bump map), et le bloom étale ce NaN sur toute l'image.
 */
const dropDegenerate = (geometry: THREE.BufferGeometry) => {
  const p = geometry.getAttribute('position');
  const keep: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i + 2 < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    if (b.sub(a).cross(c.sub(a)).lengthSq() > 1e-12) keep.push(i);
  }
  if (keep.length * 3 === p.count) return geometry;
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geometry.attributes)) {
    const src = geometry.getAttribute(name), size = src.itemSize;
    const data = new Float32Array(keep.length * 3 * size);
    keep.forEach((t, k) => { for (let v = 0; v < 3; v++) for (let s = 0; s < size; s++) data[(k * 3 + v) * size + s] = src.array[(t + v) * size + s]; });
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  out.userData = geometry.userData;
  geometry.dispose();
  return out;
};

/** Contour d'un rectangle aux angles arrondis (haut seulement si `roundBottom` est faux). */
const roundRect = <T extends THREE.Path>(path: T, x0: number, y0: number, x1: number, y1: number, radius: number, roundBottom = true) => {
  const rb = roundBottom ? radius : 0;
  path.moveTo(x0 + rb, y0);
  path.lineTo(x1 - rb, y0);
  if (rb) path.absarc(x1 - rb, y0 + rb, rb, -Math.PI / 2, 0, false);
  path.lineTo(x1, y1 - radius);
  path.absarc(x1 - radius, y1 - radius, radius, 0, Math.PI / 2, false);
  path.lineTo(x0 + radius, y1);
  path.absarc(x0 + radius, y1 - radius, radius, Math.PI / 2, Math.PI, false);
  path.lineTo(x0, y0 + rb);
  if (rb) path.absarc(x0 + rb, y0 + rb, rb, Math.PI, Math.PI * 1.5, false);
  return path;
};
const doorway = (cx = 0) => roundRect(new THREE.Path(), cx - DOOR_W / 2, F + SILL, cx + DOOR_W / 2, F + DOOR_H, 0.26);

/** Section d'un module au-dessus du plancher (ou cercle entier). */
const section = (r: number, full = false) => {
  const shape = new THREE.Shape();
  if (full) { shape.absarc(0, 0, r, 0, Math.PI * 2, false); return shape; }
  const w = halfWidth(r), a0 = Math.atan2(F, w);
  shape.moveTo(-w, F);
  shape.lineTo(w, F);
  shape.absarc(0, 0, r, a0, Math.PI - a0, false);
  return shape;
};

// ── Intérieur ──

/**
 * Intérieur d'AETHER-01, à l'échelle exacte de la maquette : on marche dans la vraie coque.
 * Passerelle dans le nez, salle commune, coursive dans la poutre centrale, quartiers dans le moyeu
 * de l'anneau, sas latéral, laboratoire et cryogénie dans les modules latéraux, soute, machines.
 * La scène est dessinée par-dessus celle de l'espace : les vitres et hublots sont de vrais trous,
 * on y voit l'espace, l'anneau qui tourne et la structure du vaisseau à leur vraie place.
 */
export class Interior {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 160);
  x = 0;
  z = -33.6;
  yaw = 0;
  pitch = 0;
  private stride = 0;
  private walk: Rect[] = [];
  private blockers: Rect[] = [];
  private disposables: { dispose: () => void }[] = [];
  private lamps: { light: THREE.PointLight; base: number; flicker: boolean; pulse: boolean }[] = [];
  private sun = new THREE.DirectionalLight(0xfff1dc, 0);
  private alarm = new THREE.PointLight(0xff3520, 0, 14, 2);
  private ember: THREE.MeshStandardMaterial;
  private stripLight: THREE.MeshStandardMaterial;
  private screen: { ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture } | null = null;
  private flickerAt = 6;
  private flicker = 0;

  constructor(preset: QualityPreset, environment: THREE.Texture) {
    this.scene.environment = environment;
    this.scene.environmentIntensity = 0.22;
    this.scene.fog = new THREE.Fog(0x06080c, 16, 62);
    const keep = <T extends { dispose: () => void }>(item: T) => { this.disposables.push(item); return item; };

    // ── Matériaux ──
    const [wallMap, wallBump, wallRough] = wallKit().map(keep);
    const [floorMap, floorBump, floorRough] = floorKit().map(keep);
    const hazardMap = keep(hazardTexture());
    const labels = labelAtlas(); keep(labels.texture);
    const screens = keep(screenAtlas());
    const standard = (options: THREE.MeshStandardMaterialParameters) => keep(new THREE.MeshStandardMaterial({ vertexColors: true, ...options }));
    this.ember = standard({ color: 0x1a0d04, emissive: 0xff8a32, emissiveIntensity: 1.6 });
    this.stripLight = standard({ color: 0x202020, emissive: 0xfff0dc, emissiveIntensity: 0.75 });
    const materials: Record<Mat, THREE.Material> = {
      wall: standard({ map: wallMap, bumpMap: wallBump, bumpScale: 1.2, roughnessMap: wallRough, roughness: 1, metalness: 0.12 }),
      floor: standard({ map: floorMap, bumpMap: floorBump, bumpScale: 1.6, roughnessMap: floorRough, roughness: 1, metalness: 0.55 }),
      frame: standard({ color: 0x6c737c, roughness: 0.4, metalness: 0.6 }),
      visor: standard({ color: 0x8a6420, roughness: 0.08, metalness: 1, envMapIntensity: 2.5 }),
      dark: standard({ color: 0x2a2e35, roughness: 0.55, metalness: 0.5 }),
      panel: standard({ color: 0x8e949b, roughness: 0.55, metalness: 0.25 }),
      white: standard({ color: 0xd6d8da, roughness: 0.42, metalness: 0.02 }),
      rail: standard({ color: 0xc98236, roughness: 0.45, metalness: 0.3 }),
      cloth: standard({ color: 0x3c4654, roughness: 0.95, metalness: 0 }),
      rubber: standard({ color: 0x141518, roughness: 0.9, metalness: 0 }),
      copper: standard({ color: 0xb87344, roughness: 0.35, metalness: 1 }),
      strap: standard({ color: 0xb0953a, roughness: 0.9, metalness: 0 }),
      hazard: standard({ map: hazardMap, roughness: 0.6, metalness: 0.1 }),
      body: standard({ color: 0x1d222a, roughness: 0.8, metalness: 0 }),
      light: this.stripLight,
      screen: standard({ color: 0x000000, emissive: 0xffffff, emissiveMap: screens, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0 }),
      label: standard({ map: labels.texture, alphaTest: 0.45, roughness: 0.75, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }),
      red: standard({ color: 0x1a0504, emissive: 0xff2a1a, emissiveIntensity: 1.8 }),
      green: standard({ color: 0x041a08, emissive: 0x3cff6a, emissiveIntensity: 1.2 }),
      ember: this.ember,
      cryo: standard({ color: 0x061220, emissive: 0x6fb4ff, emissiveIntensity: 1.5 }),
      glass: standard({ color: 0xb8d2ee, transparent: true, opacity: 0.08, roughness: 0.04, metalness: 0.2, depthWrite: false, envMapIntensity: 2 }),
      frost: standard({ color: 0xd6e6f4, emissive: 0x1a3a60, emissiveIntensity: 0.22, transparent: true, opacity: 0.3, roughness: 0.25, metalness: 0, depthWrite: false }),
    };

    // ── Outils de construction ──
    const parts: Partial<Record<Mat, THREE.BufferGeometry[]>> = {};
    const m4 = new THREE.Matrix4();
    const put = (mat: Mat, geometry: THREE.BufferGeometry, matrix?: THREE.Matrix4) => {
      if (matrix) geometry.applyMatrix4(matrix);
      (parts[mat] ??= []).push(geometry);
      return geometry;
    };
    const box = (mat: Mat, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
      put(mat, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    const cyl = (mat: Mat, x: number, y: number, z: number, r: number, h: number, axis: 'x' | 'y' | 'z' = 'y', sides = 16, rTop = r) => {
      const g = new THREE.CylinderGeometry(rTop, r, h, sides);
      if (axis === 'x') g.rotateZ(-Math.PI / 2);
      if (axis === 'z') g.rotateX(Math.PI / 2);
      return put(mat, g.translate(x, y, z));
    };
    /** Boîte aux arêtes arrondies : rien n'est à angle vif dans un vrai vaisseau. */
    const rbox = (mat: Mat, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, radius = 0.03, matrix?: THREE.Matrix4) => {
      const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
      const r = Math.min(radius, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
      return put(mat, new RoundedBoxGeometry(w, h, d, 2, Math.max(0.002, r)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), matrix);
    };
    const block = (x0: number, x1: number, z0: number, z1: number) => { this.blockers.push([Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1)]); };
    const area = (x0: number, x1: number, z0: number, z1: number) => { this.walk.push([x0, x1, z0, z1]); };
    /** Orientation d'un objet plat (+Z local) posé sur une paroi, tourné vers `facing`. */
    const facingMatrix = (position: THREE.Vector3, facing: THREE.Vector3, scale = 1) => {
      const o = new THREE.Object3D();
      o.position.copy(position);
      o.lookAt(position.clone().add(facing));
      o.scale.setScalar(scale);
      o.updateMatrix();
      return o.matrix.clone();
    };

    // Plaque de pochoir : le long de Z sur une paroi courbe (le cylindre est droit dans ce sens)
    const labelPlane = (text: Label, height: number) => {
      const row = LABELS.indexOf(text);
      const g = new THREE.PlaneGeometry((labels.widths[row] / 64) * height, height);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (labels.widths[row] / 1024), 1 - (row * 64 + 64) / 1024 + uv.getY(i) * (64 / 1024));
      return g;
    };
    const label = (text: Label, position: THREE.Vector3, facing: THREE.Vector3, height = 0.12) => {
      put('label', labelPlane(text, height), facingMatrix(position, facing));
    };
    /** Pochoir posé à plat : sens de lecture `across`, haut du texte `up`. */
    const flatLabel = (text: Label, position: THREE.Vector3, across: THREE.Vector3, up: THREE.Vector3, height = 0.1) => {
      const normal = new THREE.Vector3().crossVectors(across, up);
      put('label', labelPlane(text, height), new THREE.Matrix4().makeBasis(across, up, normal).setPosition(position));
    };
    /**
     * Pochoir sur la paroi d'un tube, à la hauteur y : le texte court le long de Z, sens où la
     * paroi est droite, donc il colle à la coque sans flotter.
     */
    const wallLabel = (text: Label, cx: number, r: number, side: 1 | -1, y: number, z: number, height = 0.12) => {
      const x = cx + side * (Math.sqrt(Math.max(0, r * r - y * y)) - 0.012);
      const position = new THREE.Vector3(x, y, z);
      const normal = new THREE.Vector3(cx - x, -y, 0).normalize();
      // Lu depuis la coursive : face à tribord, la droite du lecteur est +Z ; face à bâbord, -Z
      const across = new THREE.Vector3(0, 0, side > 0 ? 1 : -1);
      const upVec = new THREE.Vector3().crossVectors(normal, across).normalize();
      const basis = new THREE.Matrix4().makeBasis(across, upVec, normal).setPosition(position);
      put('label', labelPlane(text, height), basis);
    };
    /** Écran plat : variante de l'atlas, largeur, hauteur. */
    const screen = (variant: number, w: number, h: number, matrix: THREE.Matrix4) => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.getAttribute('uv');
      const u0 = (variant % 2) * 0.5, v0 = 1 - (Math.floor(variant / 2) + 1) * 0.25;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.25);
      put('screen', g, matrix);
      // Cadre de l'écran
      put('dark', new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.03).translate(0, 0, -0.018), matrix);
    };
    const atPose = (x: number, y: number, z: number, rx: number, ry: number) =>
      m4.clone().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')).setPosition(x, y, z);

    // Nervures (couples) qui raidissent la coque
    const rib = (cx: number, z: number, r: number, full = false) => {
      const R = r - 0.045;
      if (full) { put('frame', new THREE.TorusGeometry(R, 0.05, 6, 48).translate(cx, 0, z)); return; }
      const w = halfWidth(R), a0 = Math.atan2(F, w);
      put('frame', new THREE.TorusGeometry(R, 0.045, 6, 40, Math.PI - 2 * a0).rotateZ(a0).translate(cx, 0, z));
    };
    // Main courante le long d'une paroi (axe Z)
    const handrail = (cx: number, r: number, side: 1 | -1, z0: number, z1: number, y = F + 1.02) => {
      const x = cx + side * (Math.sqrt(r * r - y * y) - 0.085);
      cyl('rail', x, y, (z0 + z1) / 2, 0.02, z1 - z0, 'z', 8);
      for (let z = z0 + 0.15; z < z1; z += 0.9) cyl('frame', x + side * 0.04, y, z, 0.012, 0.08, 'x', 6);
    };
    // Conduites le long du plafond d'un tube
    const pipe = (cx: number, r: number, angle: number, radius: number, z0: number, z1: number, mat: Mat = 'frame') => {
      const R = r - radius - 0.04;
      const x = cx + R * Math.sin(angle), y = R * Math.cos(angle);
      cyl(mat, x, y, (z0 + z1) / 2, radius, z1 - z0, 'z', 10);
      for (let z = z0 + 0.4; z < z1; z += 1.2) cyl('dark', x, y, z, radius + 0.014, 0.05, 'z', 10);
    };
    // Lampe : point lumineux, nombre fixe (en ajouter en cours de partie recompilerait les matériaux)
    const lamp = (x: number, y: number, z: number, color: number, intensity: number, distance: number, flicker = false, pulse = false) => {
      const light = new THREE.PointLight(color, intensity, distance, 2);
      light.position.set(x, y, z);
      this.scene.add(light);
      this.lamps.push({ light, base: intensity, flicker, pulse });
    };
    // Bandeau lumineux au sommet d'un tube
    const topStrip = (cx: number, r: number, z0: number, z1: number) => {
      box('dark', cx - 0.13, cx + 0.13, r - 0.07, r - 0.02, z0, z1);
      box('light', cx - 0.09, cx + 0.09, r - 0.085, r - 0.07, z0, z1);
    };

    // Cloison : section du module, porte ronde optionnelle, encadrement épais, seuil rayé
    const bulkhead = (z: number, r: number, opts: { door?: boolean; full?: boolean; cx?: number; leaf?: 1 | -1; window?: boolean } = {}) => {
      const cx = opts.cx ?? 0;
      const shape = section(r, opts.full);
      if (opts.door) shape.holes.push(doorway(0));
      if (opts.window) {
        // Vitre frontale de la passerelle : une seule ouverture (deux ouvertures partageant le même bord
        // bas donnaient des triangles dégénérés, d'où un NaN dans le shader et une image noire via le
        // bloom). Le meneau central est une pièce à part.
        const y0 = CANOPY.front.y0, R = r - 0.12;
        const xEdge = Math.sqrt(R * R - y0 * y0), a0 = Math.atan2(y0, xEdge);
        const hole = new THREE.Path();
        hole.moveTo(-xEdge, y0);
        hole.lineTo(xEdge, y0);
        hole.absarc(0, 0, R, a0, Math.PI - a0, false);
        shape.holes.push(hole);
        put('glass', new THREE.ShapeGeometry(new THREE.Shape(hole.getPoints(24)), 16).translate(cx, 0, z + 0.02));
        box('frame', cx - 0.05, cx + 0.05, y0, R + 0.02, z - 0.07, z + 0.07);
        box('frame', cx - xEdge, cx + xEdge, y0 - 0.03, y0 + 0.02, z - 0.07, z + 0.07);
      }
      put('wall', new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false, curveSegments: 28 }).translate(cx, 0, z - 0.05));
      if (!opts.door) return;
      const W = DOOR_W / 2 + 0.17;
      const frame = roundRect(new THREE.Shape(), -W, F, W, F + DOOR_H + 0.17, 0.4, false);
      frame.holes.push(doorway(0));
      put('frame', new THREE.ExtrudeGeometry(frame, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 10 }).translate(cx, 0, z - 0.15));
      box('hazard', cx - DOOR_W / 2, cx + DOOR_W / 2, F + SILL + 0.002, F + SILL + 0.024, z - 0.17, z + 0.17);
      // Battant ouvert, rabattu contre la cloison
      if (opts.leaf) {
        const leaf = roundRect(new THREE.Shape(), -DOOR_W / 2 - 0.06, F + SILL - 0.04, DOOR_W / 2 + 0.06, F + DOOR_H + 0.05, 0.3);
        const lx = cx - (DOOR_W + 0.42), lz = z + opts.leaf * 0.21;
        put('frame', new THREE.ExtrudeGeometry(leaf, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1, curveSegments: 8 }).translate(lx, 0, lz - 0.04));
        const wz = lz + opts.leaf * 0.07;
        put('dark', new THREE.TorusGeometry(0.2, 0.022, 6, 24).translate(lx, F + 1.05, wz));
        for (let k = 0; k < 3; k++) put('dark', new THREE.BoxGeometry(0.4, 0.024, 0.024).rotateZ((k * Math.PI) / 3).translate(lx, F + 1.05, wz));
        box('dark', cx - DOOR_W / 2 - 0.3, cx - DOOR_W / 2 - 0.17, F + 0.35, F + 0.55, z - 0.22 * (opts.leaf < 0 ? 1 : 0), z + 0.22 * (opts.leaf > 0 ? 1 : 0));
        box('dark', cx - DOOR_W / 2 - 0.3, cx - DOOR_W / 2 - 0.17, F + 1.55, F + 1.75, z - 0.22 * (opts.leaf < 0 ? 1 : 0), z + 0.22 * (opts.leaf > 0 ? 1 : 0));
      }
      // Témoin vert au-dessus de la porte, des deux côtés
      for (const side of [-1, 1]) box('green', cx + 0.33, cx + 0.41, F + DOOR_H + 0.06, F + DOOR_H + 0.11, z + side * 0.16, z + side * 0.172);
      area(cx - (DOOR_W / 2 - 0.26), cx + (DOOR_W / 2 - 0.26), z - 0.48, z + 0.48);
    };

    // Passage latéral entre la coursive et un module voisin (sas, laboratoires)
    const sideHole = (side: 1 | -1, r: number, zc: number): Hole => {
      const top = Math.acos(THREE.MathUtils.clamp((F + DOOR_H + 0.12) / r, -1, 1));
      return side > 0 ? { z0: zc - 0.53, z1: zc + 0.53, t0: top, t1: Math.PI } : { z0: zc - 0.53, z1: zc + 0.53, t0: -Math.PI, t1: -top };
    };
    const vestibule = (side: 1 | -1, zc: number, xEnd: (y: number) => number) => {
      const top = F + DOOR_H + 0.12;
      const spineX = (y: number) => Math.sqrt(Math.max(0, R_SPINE * R_SPINE - y * y));
      for (const dz of [-0.53, 0.53]) {
        const pts: THREE.Vector2[] = [];
        for (let y = F; y <= top + 1e-6; y += (top - F) / 12) pts.push(new THREE.Vector2(side * (spineX(y) - 0.04), y));
        for (let y = top; y >= F - 1e-6; y -= (top - F) / 12) pts.push(new THREE.Vector2(side * (xEnd(y) + 0.04), y));
        put('wall', new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.06, bevelEnabled: false }).translate(0, 0, zc + dz - 0.03));
      }
      const xa = spineX(top) - 0.05, xb = xEnd(top) + 0.05;
      box('wall', Math.min(side * xa, side * xb), Math.max(side * xa, side * xb), top, top + 0.08, zc - 0.56, zc + 0.56);
      const fa = spineX(F) - 0.1, fb = xEnd(F) + 0.1;
      box('floor', Math.min(side * fa, side * fb), Math.max(side * fa, side * fb), F - 0.06, F, zc - 0.56, zc + 0.56);
      box('hazard', Math.min(side * (fa + 0.08), side * (fa + 0.28)), Math.max(side * (fa + 0.08), side * (fa + 0.28)), F, F + 0.006, zc - 0.5, zc + 0.5);
      // Montants du chambranle côté coursive
      for (const dz of [-0.56, 0.56]) box('frame', Math.min(side * (fa - 0.02), side * (fa + 0.16)), Math.max(side * (fa - 0.02), side * (fa + 0.16)), F, top, zc + dz - 0.05, zc + dz + 0.05);
      area(Math.min(side * 0.55, side * (xEnd(F) + 0.32)), Math.max(side * 0.55, side * (xEnd(F) + 0.32)), zc - (DOOR_W / 2 - 0.26), zc + (DOOR_W / 2 - 0.26));
    };

    // Hublot rond : plaque percée, bague, vitre ; le trou correspondant est retiré de la paroi
    const portholeHole = (p: Porthole, r: number): Hole => {
      const half = p.size * 1.25;
      return { z0: p.z - half, z1: p.z + half, t0: p.theta - half / r, t1: p.theta + half / r };
    };
    const porthole = (p: Porthole, r: number) => {
      // Bride ronde boulonnée : elle couvre la découpe carrée de la paroi (demi-diagonale de la cellule)
      const flange = p.size * 1.25 * Math.SQRT2 + 0.03;
      const plate = new THREE.Shape().absarc(0, 0, flange, 0, Math.PI * 2, false);
      plate.holes.push(new THREE.Path().absarc(0, 0, p.size, 0, Math.PI * 2, true));
      const { position, normal } = onHull(p.cx, r - 0.035, p.theta, p.z);
      const inward = normal.clone().negate();
      const matrix = facingMatrix(position, inward);
      put('frame', new THREE.ExtrudeGeometry(plate, { depth: 0.04, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -0.02), matrix);
      put('frame', new THREE.TorusGeometry(p.size + 0.03, 0.045, 8, 32), matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.03)));
      put('rubber', new THREE.TorusGeometry(p.size - 0.005, 0.018, 6, 32), matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0)));
      put('glass', new THREE.CircleGeometry(p.size, 32), matrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.03)));
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, rr = (p.size + flange) / 2 + 0.02; put('dark', new THREE.CylinderGeometry(0.014, 0.014, 0.02, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * rr, Math.sin(a) * rr, 0.03), matrix.clone()); }
    };

    // ══════════════════════════ Passerelle (nez) ══════════════════════════
    const canopyHoles: Hole[] = [];
    for (const [z0, z1] of CANOPY.rows) for (const [t0, t1] of CANOPY.columns) canopyHoles.push({ z0, z1, t0, t1 });
    for (const [t0, t1] of [CANOPY.columns[0], CANOPY.columns[6]]) canopyHoles.push({ z0: CANOPY.side[0], z1: CANOPY.side[1], t0, t1 });
    put('wall', shell({ z0: Z.front, z1: Z.bridgeMess, r: rNose, holes: canopyHoles }));
    for (const h of canopyHoles) {
      put('glass', hullPatch((z) => rNose(z) - 0.02, 0, h.z0, h.z1, h.t0, h.t1, true, 3, 6));
      // Encadrement des vitres
      for (const t of [h.t0, h.t1]) put('frame', hullPatch((z) => rNose(z) - 0.03, 0, h.z0, h.z1, t - 0.012, t + 0.012, true, 3, 1));
      for (const zz of [h.z0, h.z1]) put('frame', hullPatch((z) => rNose(z) - 0.03, 0, zz - 0.02, zz + 0.02, h.t0, h.t1, true, 1, 6));
    }
    put('floor', deck(0, Z.front, Z.bridgeMess, rNose));
    bulkhead(Z.front, rNose(Z.front), { window: true });
    for (let z = Z.front + 0.3; z < Z.bridgeMess - 0.3; z += 0.5) {
      const hw = halfWidth(rNose(z)) - 0.3;
      area(-hw, hw, z, Math.min(z + 0.5, Z.bridgeMess - 0.3));
    }
    // Pupitre avant, sous la grande vitre
    {
      const hw = halfWidth(rNose(-36.6)) - 0.05;
      box('panel', -hw + 0.12, hw - 0.12, F, F + 0.72, Z.front, -36.32);
      box('dark', -hw + 0.12, hw - 0.12, F + 0.04, F + 0.1, -36.34, -36.3);
      const top = atPose(0, F + 0.8, -36.55, -1.05, 0);
      put('dark', new THREE.BoxGeometry(2 * hw - 0.3, 0.52, 0.06), top);
      screen(3, 0.55, 0.3, atPose(0.62, F + 0.84, -36.52, -1.0, 0));
      screen(1, 0.5, 0.28, atPose(-1.0, F + 0.84, -36.52, -1.0, 0.25));
      for (let i = 0; i < 14; i++) box(i % 5 === 0 ? 'red' : 'light', -0.34 + i * 0.05, -0.32 + i * 0.05, F + 0.74, F + 0.75, -36.33, -36.31);
      block(-hw, hw, Z.front, -36.28);
    }
    // Deux sièges : pilote à bâbord, copilote à tribord
    for (const sx of [-0.6, 0.6]) {
      // Pied, rail de réglage, assise
      cyl('frame', sx, F + 0.2, -35.05, 0.07, 0.4, 'y', 14);
      rbox('frame', sx - 0.22, sx + 0.22, F, F + 0.04, -35.4, -34.7, 0.015);
      rbox('panel', sx - 0.27, sx + 0.27, F + 0.4, F + 0.47, -35.36, -34.78, 0.03);
      rbox('cloth', sx - 0.24, sx + 0.24, F + 0.47, F + 0.56, -35.34, -34.84, 0.04);
      // Dossier incliné, coussin, appui-tête sur deux tiges
      const back = atPose(sx, F + 0.5, -34.8, -0.2, 0);
      rbox('panel', -0.27, 0.27, 0, 0.78, -0.05, 0.04, 0.035, back.clone());
      rbox('cloth', -0.23, 0.23, 0.05, 0.74, -0.1, -0.04, 0.03, back.clone());
      for (const tx of [-0.07, 0.07]) put('frame', new THREE.CylinderGeometry(0.01, 0.01, 0.12, 6).translate(tx, 0.84, -0.02), back.clone());
      rbox('cloth', -0.15, 0.15, 0.88, 1.06, -0.09, 0.02, 0.04, back.clone());
      // Accoudoirs et harnais
      for (const ax of [-1, 1]) {
        rbox('panel', sx + ax * 0.26, sx + ax * 0.31, F + 0.6, F + 0.66, -35.3, -34.86, 0.02);
        box('frame', sx + ax * 0.275, sx + ax * 0.295, F + 0.47, F + 0.6, -34.95, -34.93);
        put('strap', new THREE.BoxGeometry(0.05, 0.62, 0.01).translate(ax * 0.11, 0.42, -0.105), back.clone());
      }
      put('strap', new THREE.BoxGeometry(0.4, 0.05, 0.01).translate(0, 0.25, -0.105), back.clone());
      block(sx - 0.32, sx + 0.32, -35.4, -34.72);
    }
    // Cloison arrière : armoires de part et d'autre de la porte, avec écrans de servitude
    for (const side of [-1, 1] as const) {
      const x0 = side * 0.95, x1 = side * 1.95, z1 = Z.bridgeMess - 0.05, z0 = z1 - 0.38;
      rbox('panel', Math.min(x0, x1), Math.max(x0, x1), F, F + 1.9, z0, z1, 0.03);
      for (const y of [F + 0.62, F + 1.24]) box('dark', Math.min(x0, x1) + 0.03, Math.max(x0, x1) - 0.03, y, y + 0.01, z0 - 0.004, z0);
      box('dark', side * 1.445, side * 1.455, F + 0.03, F + 1.87, z0 - 0.004, z0);
      screen(side < 0 ? 0 : 3, 0.36, 0.2, atPose(side * 1.45, F + 1.5, z0 - 0.02, 0, Math.PI));
      box(side < 0 ? 'red' : 'hazard', Math.min(x0, x1) + 0.05, Math.max(x0, x1) - 0.05, F + 0.08, F + 0.11, z0 - 0.006, z0);
      block(Math.min(x0, x1), Math.max(x0, x1), z0, z1);
    }
    // Pupitres latéraux sous les vitres de côté
    for (const side of [-1, 1] as const) {
      const x0 = side * 2.0, x1 = side * 2.62;
      box('panel', Math.min(x0, x1), Math.max(x0, x1), F, F + 0.78, -34.2, -32.3);
      put('dark', new THREE.BoxGeometry(0.62, 0.05, 1.9), atPose(side * 2.28, F + 0.83, -33.25, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(side * 0.35)));
      screen(side < 0 ? 2 : 0, 0.5, 0.28, atPose(side * 2.22, F + 0.87, -33.75, -Math.PI / 2, -side * Math.PI / 2 + 0).multiply(new THREE.Matrix4().makeRotationX(0)));
      screen(side < 0 ? 6 : 1, 0.5, 0.28, atPose(side * 2.22, F + 0.87, -32.85, -Math.PI / 2, -side * Math.PI / 2));
      block(Math.min(x0, x1), Math.max(x0, x1), -34.2, -32.3);
    }
    // Console suspendue au-dessus des sièges
    rbox('dark', -0.65, 0.65, F + 2.5, F + 2.6, -34.4, -33.1, 0.025);
    for (const sx of [-0.55, 0.55]) cyl('frame', sx, F + 2.95, -33.75, 0.02, 0.7, 'y', 6);
    for (let i = 0; i < 18; i++) box(i % 7 === 3 ? 'red' : i % 4 ? 'light' : 'green', -0.55 + (i % 9) * 0.13, -0.52 + (i % 9) * 0.13, F + 2.495, F + 2.5, -34.2 + Math.floor(i / 9) * 0.5, -34.17 + Math.floor(i / 9) * 0.5);
    // Bandeaux lumineux au ras du sol (balisage)
    for (const side of [-1, 1]) box('light', side * 1.5, side * 1.52, F + 0.02, F + 0.04, -35.8, -31.3);
    lamp(0, F + 1.9, -32.3, 0xc8d0dc, 5, 9);
    lamp(0, F + 1.7, -31.9, 0xe0d4c0, 2.2, 5);
    wallLabel('PASSERELLE', 0, rNose(-31.3), -1, F + 1.85, -31.6);

    // ══════════════════════════ Salle commune ══════════════════════════
    const messPorts = PORTHOLES.filter((p) => p.cx === 0 && p.z < Z.messSpine && p.z > Z.bridgeMess);
    put('wall', shell({ z0: Z.bridgeMess, z1: Z.messSpine, r: rNose, holes: messPorts.map((p) => portholeHole(p, rNose(p.z))) }));
    messPorts.forEach((p) => porthole(p, rNose(p.z)));
    put('floor', deck(0, Z.bridgeMess, Z.messSpine, rNose));
    bulkhead(Z.bridgeMess, rNose(Z.bridgeMess), { door: true, leaf: 1 });
    bulkhead(Z.messSpine, rNose(Z.messSpine), { door: true, leaf: -1 });
    // Faux plafond et panneaux lumineux
    {
      const y = F + 2.4;
      const w = Math.sqrt(rNose(-29) ** 2 - y * y);
      box('panel', -w, w, y, y + 0.05, Z.bridgeMess, Z.messSpine);
      for (const lz of [-30.1, -27.6]) { box('dark', -0.75, 0.75, y - 0.03, y, lz - 0.32, lz + 0.32); box('light', -0.7, 0.7, y - 0.035, y - 0.025, lz - 0.27, lz + 0.27); }
      for (let i = -3; i <= 3; i++) box('dark', i * 0.75 - 0.01, i * 0.75 + 0.01, y - 0.005, y, Z.bridgeMess, Z.messSpine);
    }
    area(-halfWidth(rNose(-26.9)) + 0.3, halfWidth(rNose(-26.9)) - 0.3, Z.bridgeMess + 0.3, Z.messSpine - 0.3);
    // Table pour six, fixée au sol
    box('white', -1.1, 1.1, F + 0.73, F + 0.77, -29.25, -28.35);
    box('frame', -1.08, 1.08, F + 0.7, F + 0.73, -29.22, -28.38);
    for (const lx of [-0.8, 0.8]) { box('frame', lx - 0.05, lx + 0.05, F, F + 0.7, -28.85, -28.75); box('frame', lx - 0.3, lx + 0.3, F, F + 0.03, -28.9, -28.7); }
    block(-1.1, 1.1, -29.25, -28.35);
    for (let i = 0; i < 6; i++) {
      const sx = -0.72 + (i % 3) * 0.72, sz = i < 3 ? -29.75 : -27.85;
      cyl('frame', sx, F + 0.22, sz, 0.035, 0.44, 'y', 8);
      cyl('cloth', sx, F + 0.47, sz, 0.19, 0.06, 'y', 16);
      cyl('frame', sx, F + 0.01, sz, 0.16, 0.02, 'y', 12);
      block(sx - 0.18, sx + 0.18, sz - 0.18, sz + 0.18);
      // Couverts dressés
      const pz = i < 3 ? -29.05 : -28.55;
      cyl('white', sx, F + 0.777, pz, 0.12, 0.012, 'y', 20);
      cyl('white', sx, F + 0.784, pz, 0.075, 0.004, 'y', 20);
      box('frame', sx + 0.15, sx + 0.17, F + 0.771, F + 0.774, pz - 0.09, pz + 0.09);
    }
    // La tasse tiède
    cyl('white', 0.72 + 0.12, F + 0.82, -28.62, 0.042, 0.09, 'y', 14);
    put('white', new THREE.TorusGeometry(0.025, 0.007, 6, 12).translate(0.72 + 0.17, F + 0.82, -28.62));
    // Coin cuisine contre la paroi bâbord, sous les hublots
    {
      const x0 = -2.72, x1 = -2.12;
      box('panel', x0, x1, F, F + 0.88, -30.65, -27.25);
      box('white', x0 - 0.02, x1 + 0.03, F + 0.88, F + 0.92, -30.67, -27.23);
      for (let z = -30.6; z < -27.3; z += 0.55) box('dark', x1, x1 + 0.006, F + 0.1, F + 0.82, z + 0.52, z + 0.53);
      box('dark', x1 + 0.006, x1 + 0.012, F + 0.66, F + 0.68, -30.45, -27.45);
      box('dark', x0 + 0.08, x1 - 0.1, F + 0.86, F + 0.92, -29.9, -29.3);
      box('frame', x0 + 0.12, x0 + 0.42, F + 0.92, F + 1.36, -28.3, -27.85);
      box('red', x0 + 0.41, x0 + 0.42, F + 1.2, F + 1.22, -28.1, -28.06);
      block(x0 - 0.3, x1, -30.65, -27.25);
    }
    // Rangement de vivres contre la cloison arrière, tribord
    box('panel', 1.05, 2.25, F, F + 1.95, Z.messSpine - 0.42, Z.messSpine - 0.05);
    for (let k = 0; k < 4; k++) box('dark', 1.05, 2.25, F + 0.47 * (k + 1), F + 0.47 * (k + 1) + 0.012, Z.messSpine - 0.425, Z.messSpine - 0.415);
    box('dark', 1.645, 1.655, F + 0.02, F + 1.93, Z.messSpine - 0.425, Z.messSpine - 0.415);
    block(1.05, 2.25, Z.messSpine - 0.42, Z.messSpine);
    lamp(0, F + 1.75, -28.8, 0xf0d2a8, 3.6, 9);

    // ══════════════════════════ Coursive avant ══════════════════════════
    const sasHole = sideHole(1, R_SPINE, SAS.z);
    put('wall', shell({ z0: Z.messSpine, z1: Z.hubFront, r: () => R_SPINE, holes: [sasHole] }));
    put('floor', deck(0, Z.messSpine, Z.hubFront, () => R_SPINE));
    area(-(halfWidth(R_SPINE) - 0.28), halfWidth(R_SPINE) - 0.28, Z.messSpine + 0.25, Z.hubFront - 0.25);
    vestibule(1, SAS.z, () => SAS_IN);
    // ══════════════════════════ Coursive arrière ══════════════════════════
    const podHoles = [sideHole(1, R_SPINE, POD_DOOR), sideHole(-1, R_SPINE, POD_DOOR)];
    const sealedHole: Hole = { z0: SEALED_Z - 0.37, z1: SEALED_Z + 0.37, t0: -0.28, t1: 0.28 };
    put('wall', shell({ z0: Z.hubBack, z1: Z.cargoFront, r: () => R_SPINE, holes: [...podHoles, sealedHole] }));
    put('floor', deck(0, Z.hubBack, Z.cargoFront, () => R_SPINE));
    area(-(halfWidth(R_SPINE) - 0.28), halfWidth(R_SPINE) - 0.28, Z.hubBack + 0.25, Z.cargoFront - 0.25);
    put('wall', shell({ z0: Z.cargoBack, z1: Z.engineFront, r: () => R_SPINE }));
    put('floor', deck(0, Z.cargoBack, Z.engineFront, () => R_SPINE));
    const podX = (side: 1 | -1) => (y: number) => PODS.offset - Math.sqrt(Math.max(0, R_POD * R_POD - y * y));
    vestibule(1, POD_DOOR, podX(1));
    vestibule(-1, POD_DOOR, podX(-1));
    // Équipement commun des deux coursives
    const spineRuns: [number, number][] = [[Z.messSpine, Z.hubFront], [Z.hubBack, Z.cargoFront]];
    const doorsAt = [SAS.z, POD_DOOR];
    for (const [z0, z1] of spineRuns) {
      // Le bandeau lumineux s'interrompt sous l'écoutille scellée, les conduites passent à côté
      if (z0 < SEALED_Z && z1 > SEALED_Z) { topStrip(0, R_SPINE, z0 + 0.3, SEALED_Z - 0.55); topStrip(0, R_SPINE, SEALED_Z + 0.55, z1 - 0.3); }
      else topStrip(0, R_SPINE, z0 + 0.3, z1 - 0.3);
      for (const a of [-0.35, 0.35]) pipe(0, R_SPINE, a, 0.045, z0, z1, a < 0 ? 'copper' : 'frame');
      pipe(0, R_SPINE, -0.42, 0.03, z0, z1, 'rail');
      for (let z = z0 + 0.8; z < z1 - 0.3; z += 1.3) if (!doorsAt.some((d) => Math.abs(d - z) < 0.75) && Math.abs(z - SEALED_Z) > 0.5) rib(0, z, R_SPINE);
      // Mains courantes interrompues aux portes
      for (const side of [-1, 1] as const) {
        let start = z0 + 0.3;
        const cuts = doorsAt.filter((d) => d > z0 && d < z1 && (side > 0 || d === POD_DOOR)).sort((a, b) => a - b);
        for (const d of cuts) { if (d - 0.7 > start) handrail(0, R_SPINE, side, start, d - 0.7); start = d + 0.7; }
        if (z1 - 0.3 > start) handrail(0, R_SPINE, side, start, z1 - 0.3);
      }
    }
    lamp(0, 0.6, -23.4, 0xe6dccb, 1.7, 6, true);
    lamp(0, 0.6, -17.6, 0xe6dccb, 1.7, 6, true);
    lamp(0, 0.6, -6.5, 0xe6dccb, 1.6, 6, true);
    lamp(0, 0.5, 1.0, 0xe6dccb, 1.6, 6, true);
    lamp(0, 0.6, 10, 0xd8c8a8, 1.1, 6, true);
    // Extincteurs, masques à oxygène, signalétique
    for (const [ez, side] of [[-24.6, -1], [-8.5, 1], [12.5, -1]] as [number, 1 | -1][]) {
      const x = side * (Math.sqrt(R_SPINE ** 2 - (F + 0.75) ** 2) - 0.14);
      cyl('red', x, F + 0.72, ez, 0.075, 0.5, 'y', 14);
      cyl('dark', x, F + 1.01, ez, 0.03, 0.08, 'y', 8);
      box('frame', x - 0.1, x + 0.1, F + 0.42, F + 0.46, ez - 0.1, ez + 0.1);
      wallLabel('EXTINCTEUR', 0, R_SPINE, side, F + 1.25, ez, 0.06);
    }
    for (const oz of [-21.8, -3.5, 7.5]) {
      const x = -(Math.sqrt(R_SPINE ** 2 - (F + 1.5) ** 2) - 0.07);
      box('rail', x - 0.05, x + 0.05, F + 1.32, F + 1.62, oz - 0.18, oz + 0.18);
      box('dark', x + 0.05, x + 0.052, F + 1.36, F + 1.42, oz - 0.12, oz + 0.12);
    }
    wallLabel('COURSIVE A', 0, R_SPINE, -1, F + 1.45, -25.4);
    wallLabel('SAS', 0, R_SPINE, 1, F + 1.95, SAS.z - 0.95, 0.1);
    wallLabel('COURSIVE B', 0, R_SPINE, 1, F + 1.45, -10.4);
    wallLabel('LABORATOIRE', 0, R_SPINE, -1, F + 1.45, POD_DOOR - 1.35, 0.1);
    wallLabel('CRYOGÉNIE', 0, R_SPINE, 1, F + 1.45, POD_DOOR - 1.25, 0.1);
    wallLabel('COMPARTIMENT 4 · SCELLÉ', 0, R_SPINE, -1, F + 1.6, SEALED_Z + 0.4, 0.07);
    wallLabel('SOUTE', 0, R_SPINE, 1, F + 1.45, 14.5);
    // Section des réservoirs : vannes et panneaux de distribution
    for (let i = 0; i < 4; i++) {
      const vz = 6.8 + i * 2.1, side = i % 2 ? 1 : -1;
      const x = side * (Math.sqrt(R_SPINE ** 2 - (F + 1.2) ** 2) - 0.1);
      put('rail', new THREE.TorusGeometry(0.11, 0.016, 6, 18).rotateY(Math.PI / 2).translate(x - side * 0.06, F + 1.2, vz));
      cyl('frame', x, F + 1.2, vz, 0.03, 0.12, 'x', 8);
      box('panel', x - 0.06, x + 0.06, F + 0.45, F + 0.95, vz + 0.4, vz + 0.85);
      box('light', x - side * 0.065, x - side * 0.06, F + 0.85, F + 0.88, vz + 0.5, vz + 0.56);
    }
    // Écoutille scellée du compartiment 4, dans le plafond
    {
      const y = R_SPINE - 0.02;
      // Puits court vers le module du dessus, écoutille ronde de 0,64 m, volant de manœuvre
      cyl('dark', 0, y + 0.12, SEALED_Z, 0.36, 0.34, 'y', 28);
      put('frame', new THREE.TorusGeometry(0.36, 0.045, 8, 32).rotateX(Math.PI / 2).translate(0, y - 0.05, SEALED_Z));
      cyl('frame', 0, y + 0.02, SEALED_Z, 0.33, 0.05, 'y', 28);
      put('dark', new THREE.TorusGeometry(0.15, 0.02, 6, 24).rotateX(Math.PI / 2).translate(0, y - 0.06, SEALED_Z));
      for (let k = 0; k < 3; k++) put('dark', new THREE.BoxGeometry(0.3, 0.02, 0.02).rotateY((k * Math.PI) / 3).translate(0, y - 0.06, SEALED_Z));
      // Deux bandes en croix sur l'écoutille
      for (const a of [-1, 1]) put('hazard', new THREE.BoxGeometry(0.66, 0.006, 0.07).rotateY((a * Math.PI) / 4).translate(0, y - 0.01, SEALED_Z));
      box('red', -0.05, 0.05, y - 0.03, y - 0.02, SEALED_Z + 0.42, SEALED_Z + 0.48);
    }

    // ══════════════════════════ Sas ══════════════════════════
    {
      // Construit le long de Z puis tourné : l'axe du sas est X, vers tribord
      const toSas = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0, SAS.z);
      put('wall', shell({ z0: SAS_IN, z1: SAS_OUT, r: () => R_SAS }), toSas);
      put('floor', deck(0, SAS_IN, SAS_OUT, () => R_SAS), toSas);
      for (let x = SAS_IN + 0.6; x < SAS_OUT - 0.3; x += 1.1) put('frame', new THREE.TorusGeometry(R_SAS - 0.045, 0.045, 6, 40, Math.PI - 2 * Math.atan2(F, halfWidth(R_SAS - 0.045))).rotateZ(Math.atan2(F, halfWidth(R_SAS - 0.045))).translate(0, 0, x), toSas);
      // Cloisons intérieure (porte) et extérieure (écoutille fermée)
      const inner = section(R_SAS);
      inner.holes.push(doorway(0));
      put('wall', new THREE.ExtrudeGeometry(inner, { depth: 0.1, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, SAS_IN - 0.05), toSas);
      const frame = roundRect(new THREE.Shape(), -DOOR_W / 2 - 0.15, F, DOOR_W / 2 + 0.15, F + DOOR_H + 0.15, 0.38, false);
      frame.holes.push(doorway(0));
      put('frame', new THREE.ExtrudeGeometry(frame, { depth: 0.22, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, SAS_IN - 0.06), toSas);
      put('wall', new THREE.ExtrudeGeometry(section(R_SAS), { depth: 0.1, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, SAS_OUT - 0.05), toSas);
      const hatch = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(SAS_OUT - 0.06, 0.1, SAS.z);
      put('frame', new THREE.CylinderGeometry(0.72, 0.72, 0.12, 36).rotateX(Math.PI / 2), hatch);
      put('dark', new THREE.TorusGeometry(0.78, 0.07, 8, 36), hatch);
      put('dark', new THREE.TorusGeometry(0.26, 0.025, 6, 24).translate(0, 0, 0.12), hatch);
      for (let k = 0; k < 3; k++) put('dark', new THREE.BoxGeometry(0.52, 0.03, 0.03).rotateZ((k * Math.PI) / 3).translate(0, 0, 0.12), hatch);
      put('glass', new THREE.CircleGeometry(0.13, 20).translate(0, 0.45, 0.07), hatch);
      box('red', SAS_OUT - 0.1, SAS_OUT - 0.06, F + 2.0, F + 2.08, SAS.z - 0.55, SAS.z - 0.45);
      box('green', SAS_OUT - 0.1, SAS_OUT - 0.06, F + 2.0, F + 2.08, SAS.z + 0.45, SAS.z + 0.55);
      box('panel', SAS_OUT - 0.2, SAS_OUT - 0.06, F + 0.95, F + 1.35, SAS.z + 0.7, SAS.z + 0.95);
      screen(7, 0.2, 0.12, atPose(SAS_OUT - 0.21, F + 1.22, SAS.z + 0.825, 0, -Math.PI / 2));
      topStrip(0, R_SAS, SAS_IN + 0.3, SAS_OUT - 0.3);
      parts.light!.slice(-1)[0].applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).translate(0, 0, SAS.z);
      parts.dark!.slice(-1)[0].applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2)).translate(0, 0, SAS.z);
      // Six emplacements de combinaisons, le quatrième vide
      for (let i = 0; i < 6; i++) {
        const side = i < 3 ? -1 : 1, sx = SAS_IN + 0.85 + (i % 3) * 0.95;
        const sz = SAS.z + side * 0.9;
        const f = -side; // l'avant de la combinaison regarde l'allée
        const zr = (a: number, b: number): [number, number] => [Math.min(sz + side * a, sz + side * b), Math.max(sz + side * a, sz + side * b)];
        // Râtelier : plaque murale, barre de suspension, cale-pieds
        box('frame', sx - 0.3, sx + 0.3, F + 0.3, F + 1.95, ...zr(0.38, 0.43));
        box('rail', sx - 0.3, sx + 0.3, F + 1.9, F + 1.95, ...zr(0.26, 0.43));
        box('frame', sx - 0.28, sx + 0.28, F, F + 0.03, ...zr(-0.16, 0.4));
        if (i === 4) { box('hazard', sx - 0.25, sx + 0.25, F + 0.03, F + 0.035, ...zr(-0.14, 0.36)); continue; }
        // Jambes (cuisse, tibia, botte)
        for (const lx of [-0.1, 0.1]) {
          put('white', new THREE.CapsuleGeometry(0.068, 0.3, 4, 10).translate(sx + lx, F + 0.34, sz));
          put('white', new THREE.CapsuleGeometry(0.08, 0.28, 4, 10).translate(sx + lx, F + 0.72, sz));
          put('frame', new THREE.TorusGeometry(0.075, 0.012, 5, 14).rotateX(Math.PI / 2).translate(sx + lx, F + 0.53, sz));
          rbox('rubber', sx + lx - 0.07, sx + lx + 0.07, F + 0.03, F + 0.15, ...zr(-0.12, 0.08), 0.03);
        }
        // Bassin, torse souple, torse rigide, boîtier de commande sur la poitrine
        rbox('white', sx - 0.18, sx + 0.18, F + 0.84, F + 1.02, sz - 0.12, sz + 0.12, 0.06);
        put('white', new THREE.CapsuleGeometry(0.16, 0.22, 4, 12).scale(1.1, 1, 0.78).translate(sx, F + 1.17, sz));
        rbox('white', sx - 0.21, sx + 0.21, F + 1.24, F + 1.56, sz - 0.135, sz + 0.135, 0.08);
        rbox('panel', sx - 0.1, sx + 0.1, F + 1.27, F + 1.39, ...zr(-0.2, -0.12), 0.02);
        box('red', sx + 0.04, sx + 0.07, F + 1.35, F + 1.37, ...zr(-0.205, -0.2));
        box('rail', sx - 0.06, sx + 0.06, F + 1.46, F + 1.5, ...zr(-0.142, -0.135));
        // Anneau de cou, casque, visière dorée
        put('frame', new THREE.TorusGeometry(0.125, 0.025, 6, 20).rotateX(Math.PI / 2).translate(sx, F + 1.58, sz));
        put('white', new THREE.SphereGeometry(0.155, 18, 14).translate(sx, F + 1.73, sz));
        put('visor', new THREE.SphereGeometry(0.16, 18, 12, Math.PI / 2 - 0.85, 1.7, 0.95, 0.95).rotateY(f > 0 ? 0 : Math.PI).translate(sx, F + 1.73, sz));
        // Bras ballants : épaule, bras, avant-bras, gant
        for (const ax of [-1, 1]) {
          put('white', new THREE.SphereGeometry(0.075, 12, 10).translate(sx + ax * 0.24, F + 1.5, sz));
          put('white', new THREE.CapsuleGeometry(0.06, 0.2, 4, 10).rotateZ(ax * 0.12).translate(sx + ax * 0.27, F + 1.33, sz));
          put('white', new THREE.CapsuleGeometry(0.055, 0.2, 4, 10).rotateZ(ax * 0.05).translate(sx + ax * 0.29, F + 1.08, sz + f * 0.02));
          put('rubber', new THREE.SphereGeometry(0.055, 10, 8).scale(0.8, 1.2, 1).translate(sx + ax * 0.295, F + 0.9, sz + f * 0.03));
        }
        // Sac dorsal de survie, contre le râtelier
        rbox('panel', sx - 0.2, sx + 0.2, F + 1.0, F + 1.6, ...zr(0.13, 0.35), 0.04);
        box('dark', sx - 0.14, sx + 0.14, F + 1.08, F + 1.12, ...zr(0.12, 0.13));
      }
      area(SAS_IN + 0.3, SAS_OUT - 0.32, SAS.z - 0.42, SAS.z + 0.42);
      lamp(3.3, F + 1.65, SAS.z, 0xd6e2ee, 2.4, 6);
      // Étiquette au-dessus de la porte intérieure, côté sas
      label('SAS', new THREE.Vector3(SAS_IN + 0.07, F + DOOR_H + 0.32, SAS.z), new THREE.Vector3(1, 0, 0), 0.12);
    }

    // ══════════════════════════ Quartiers (moyeu de l'anneau) ══════════════════════════
    {
      const ports = PORTHOLES.filter((p) => p.z === -13);
      put('wall', shell({ z0: Z.hubFront, z1: Z.hubBack, r: () => R_HUB, holes: ports.map((p) => portholeHole(p, R_HUB)) }));
      ports.forEach((p) => porthole(p, R_HUB));
      put('floor', deck(0, Z.hubFront, Z.hubBack, () => R_HUB));
      bulkhead(Z.hubFront, R_HUB, { door: true });
      bulkhead(Z.hubBack, R_HUB, { door: true });
      const y = F + 2.36, w = Math.sqrt(R_HUB * R_HUB - y * y);
      box('panel', -w, w, y, y + 0.05, Z.hubFront, Z.hubBack);
      box('light', -0.5, 0.5, y - 0.012, y, -13.85, -13.75);
      box('light', -0.5, 0.5, y - 0.012, y, -12.25, -12.15);
      // Écoutille vers l'anneau, dans le faux plafond
      cyl('frame', 0, y - 0.01, -13, 0.4, 0.04, 'y', 28);
      put('dark', new THREE.TorusGeometry(0.15, 0.018, 6, 20).rotateX(Math.PI / 2).translate(0, y - 0.04, -13));
      flatLabel('ANNEAU', new THREE.Vector3(0, y - 0.035, -12.45), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), 0.08);
      // Quatre couchettes, deux de chaque côté
      for (const side of [-1, 1] as const) {
        const x0 = side * 1.22, x1 = side * 2.06;
        for (const by of [F + 0.32, F + 1.28]) {
          box('frame', Math.min(x0, x1), Math.max(x0, x1), by, by + 0.06, -13.95, -12.0);
          box('cloth', Math.min(x0, x1) + 0.03, Math.max(x0, x1) - 0.03, by + 0.06, by + 0.2, -13.92, -12.03);
          box('white', Math.min(x0, x1) + 0.1, Math.max(x0, x1) - 0.1, by + 0.2, by + 0.28, -13.88, -13.55);
          put('cloth', new THREE.BoxGeometry(Math.abs(x1 - x0) - 0.02, 0.04, 1.2).translate((x0 + x1) / 2, by + 0.22, -12.65));
          box('strap', Math.min(x0, x1) + 0.02, Math.max(x0, x1) - 0.02, by + 0.205, by + 0.215, -12.9, -12.85);
        }
        for (const pz of [-13.95, -12.0]) box('frame', side * 1.22 - 0.03, side * 1.22 + 0.03, F, F + 1.62, pz - 0.03, pz + 0.03);
        box('dark', Math.min(x0, x1), Math.max(x0, x1), F + 1.62, F + 1.66, -13.98, -11.97);
        // Rideau tiré à moitié sur la couchette du bas
        box('cloth', side * 1.2 - 0.01, side * 1.2 + 0.01, F + 0.42, F + 1.2, -12.9, -12.0);
        block(Math.min(x0, x1), Math.max(x0, x1), -13.95, -12.0);
      }
      // Bureau rabattable contre la cloison avant, bâbord
      box('white', -1.78, -0.74, F + 0.74, F + 0.78, Z.hubFront + 0.05, Z.hubFront + 0.52);
      box('frame', -1.75, -0.77, F + 0.7, F + 0.74, Z.hubFront + 0.05, Z.hubFront + 0.1);
      put('frame', new THREE.BoxGeometry(0.03, 0.03, 0.5).rotateX(-0.85).translate(-1.7, F + 0.55, Z.hubFront + 0.28));
      box('white', -1.42, -1.2, F + 0.781, F + 0.784, Z.hubFront + 0.2, Z.hubFront + 0.5);
      box('white', -1.37, -1.15, F + 0.785, F + 0.788, Z.hubFront + 0.24, Z.hubFront + 0.47);
      cyl('dark', -0.9, F + 0.79, Z.hubFront + 0.2, 0.006, 0.14, 'z', 6);
      screen(6, 0.42, 0.24, atPose(-1.26, F + 1.15, Z.hubFront + 0.07, 0, 0));
      cyl('frame', -1.2, F + 0.24, Z.hubFront + 0.75, 0.035, 0.46, 'y', 8);
      cyl('cloth', -1.2, F + 0.48, Z.hubFront + 0.75, 0.18, 0.05, 'y', 14);
      block(-1.78, -0.74, Z.hubFront, Z.hubFront + 0.52);
      // Casiers contre la cloison arrière, tribord : le sixième est ouvert
      const lz0 = Z.hubBack - 0.42, lz1 = Z.hubBack - 0.05;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
        const lx0 = 0.66 + i * 0.38, ly0 = F + 0.06 + j * 0.95;
        if (i === 2 && j === 1) {
          box('dark', lx0, lx0 + 0.36, ly0, ly0 + 0.92, lz0 + 0.04, lz1);
          put('panel', new THREE.BoxGeometry(0.34, 0.9, 0.02).translate(0.17, 0, 0), new THREE.Matrix4().makeRotationY(-1.9).setPosition(lx0 + 0.36, ly0 + 0.46, lz0 + 0.03));
          box('cloth', lx0 + 0.05, lx0 + 0.31, ly0 + 0.1, ly0 + 0.82, lz0 + 0.12, lz0 + 0.24);
          box('cloth', lx0 + 0.08, lx0 + 0.3, ly0 + 0.15, ly0 + 0.8, lz0 + 0.26, lz0 + 0.34);
        } else {
          box('panel', lx0, lx0 + 0.36, ly0, ly0 + 0.92, lz0, lz1);
          box('dark', lx0 + 0.27, lx0 + 0.31, ly0 + 0.42, ly0 + 0.52, lz0 - 0.012, lz0);
          for (let k = 0; k < 4; k++) box('dark', lx0 + 0.08, lx0 + 0.28, ly0 + 0.7 + k * 0.035, ly0 + 0.715 + k * 0.035, lz0 - 0.004, lz0);
        }
      }
      block(0.66, 1.8, lz0, Z.hubBack);
      area(-(halfWidth(R_HUB) - 0.3), halfWidth(R_HUB) - 0.3, Z.hubFront + 0.28, Z.hubBack - 0.28);
      lamp(0, F + 1.75, -13, 0xe8c79a, 2.6, 7);
      wallLabel('QUARTIERS', 0, R_SPINE, -1, F + 1.45, Z.hubFront - 0.75);
    }

    // ══════════════════════════ Laboratoire et cryogénie (modules latéraux) ══════════════════════════
    for (const side of [-1, 1] as const) {
      const cx = side * PODS.offset;
      const doorHole = sideHole(-side as 1 | -1, R_POD, POD_DOOR);
      const ports = PORTHOLES.filter((p) => p.cx === cx);
      put('wall', shell({ cx, z0: Z.podFront, z1: Z.podBack, r: () => R_POD, holes: [doorHole, ...ports.map((p) => portholeHole(p, R_POD))] }));
      ports.forEach((p) => porthole(p, R_POD));
      put('floor', deck(cx, Z.podFront, Z.podBack, () => R_POD));
      for (const z of [Z.podFront, Z.podBack]) put('wall', new THREE.ExtrudeGeometry(section(R_POD), { depth: 0.1, bevelEnabled: false, curveSegments: 24 }).translate(cx, 0, z - 0.05));
      for (let z = Z.podFront + 0.7; z < Z.podBack - 0.3; z += 1.25) if (Math.abs(z - POD_DOOR) > 0.75) rib(cx, z, R_POD);
      topStrip(cx, R_POD, Z.podFront + 0.3, Z.podBack - 0.3);
      area(cx - (halfWidth(R_POD) - 0.3), cx + (halfWidth(R_POD) - 0.3), Z.podFront + 0.3, Z.podBack - 0.3);
      const outer = cx + side * halfWidth(R_POD); // pied de la paroi extérieure
      if (side < 0) {
        // ── Laboratoire ──
        const bx0 = outer + 0.02, bx1 = outer + 0.68;
        box('panel', bx0, bx1, F, F + 0.86, Z.podFront + 0.4, Z.podBack - 0.4);
        box('white', bx0 - 0.02, bx1 + 0.03, F + 0.86, F + 0.9, Z.podFront + 0.38, Z.podBack - 0.38);
        for (let z = Z.podFront + 0.4; z < Z.podBack - 0.5; z += 0.6) box('dark', bx1, bx1 + 0.006, F + 0.08, F + 0.8, z + 0.58, z + 0.59);
        block(bx0 - 0.4, bx1, Z.podFront + 0.38, Z.podBack - 0.38);
        // Boîte à gants
        box('frame', bx0 + 0.05, bx1 - 0.02, F + 0.9, F + 0.94, -1.6, -0.3);
        put('glass', new THREE.BoxGeometry(0.58, 0.5, 1.24).translate((bx0 + bx1) / 2 + 0.01, F + 1.2, -0.95));
        for (const gz of [-1.25, -0.65]) put('rubber', new THREE.TorusGeometry(0.08, 0.02, 6, 16).rotateY(Math.PI / 2).translate(bx1 + 0.02, F + 1.15, gz));
        for (const e of [[-0.03, 0.03], [0.56, 0.62]]) box('frame', bx0 + 0.04 + e[0], bx0 + 0.04 + e[1], F + 0.94, F + 1.46, -1.58, -0.32);
        box('frame', bx0 + 0.04, bx1, F + 1.44, F + 1.48, -1.58, -0.32);
        // Microscope, centrifugeuse, portoir à tubes
        cyl('white', bx0 + 0.35, F + 0.98, 0.4, 0.14, 0.16, 'y', 18);
        cyl('dark', bx0 + 0.35, F + 1.07, 0.4, 0.13, 0.02, 'y', 18);
        box('white', bx0 + 0.15, bx0 + 0.5, F + 0.9, F + 0.95, 1.1, 1.4);
        cyl('dark', bx0 + 0.25, F + 1.15, 1.25, 0.035, 0.42, 'y', 10);
        put('dark', new THREE.CylinderGeometry(0.03, 0.04, 0.22, 10).rotateZ(0.5).translate(bx0 + 0.33, F + 1.28, 1.25));
        box('frame', bx0 + 0.1, bx0 + 0.55, F + 0.9, F + 0.96, 3.2, 3.6);
        for (let i = 0; i < 8; i++) cyl(i === 5 ? 'ember' : 'glass', bx0 + 0.14 + (i % 4) * 0.11, F + 1.02, 3.3 + Math.floor(i / 4) * 0.18, 0.018, 0.14, 'y', 8);
        // Terminal du laboratoire
        screen(2, 0.56, 0.32, atPose(cx - (Math.sqrt(R_POD * R_POD - 0.35 * 0.35) - 0.07), F + 1.25, 2.2, 0, Math.PI / 2));
        // Rangements côté coursive
        const ix = cx - side * (halfWidth(R_POD) - 0.02);
        for (const [z0, z1] of [[Z.podFront + 0.35, POD_DOOR - 0.7], [POD_DOOR + 0.7, Z.podBack - 0.35]]) {
          box('panel', ix - 0.42, ix, F, F + 0.9, z0, z1);
          box('white', ix - 0.44, ix, F + 0.9, F + 0.93, z0, z1);
          for (let k = 1; k < 3; k++) box('dark', ix - 0.425, ix - 0.42, F + k * 0.3, F + k * 0.3 + 0.01, z0 + 0.03, z1 - 0.03);
          block(ix - 0.42, ix, z0, z1);
        }
        cyl('frame', -3.6, F + 0.24, 2.6, 0.035, 0.46, 'y', 8);
        cyl('cloth', -3.6, F + 0.48, 2.6, 0.17, 0.05, 'y', 14);
        lamp(cx, 0.55, POD_DOOR + 0.6, 0xdfe8f2, 2.2, 6);
      } else {
        // ── Cryogénie : six capsules contre la paroi extérieure ──
        for (let i = 0; i < 6; i++) {
          const zc = Z.podFront + 0.6 + i * 1.17;
          const lean = new THREE.Matrix4().makeRotationZ(-0.24).setPosition(cx + 0.68, F + 1.12, zc);
          box('frame', cx + 0.22, cx + 1.22, F, F + 0.2, zc - 0.48, zc + 0.48);
          box('cryo', cx + 0.2, cx + 0.22, F + 0.05, F + 0.12, zc - 0.4, zc + 0.4);
          // Coque arrière, socle et chapeau techniques, cerclages
          rbox('white', 0.2, 0.46, -0.98, 0.98, -0.43, 0.43, 0.08, lean.clone());
          put('frame', new THREE.CylinderGeometry(0.36, 0.4, 0.16, 28).translate(0.06, -0.86, 0), lean.clone());
          put('frame', new THREE.CylinderGeometry(0.3, 0.36, 0.14, 28).translate(0.06, 0.88, 0), lean.clone());
          put('dark', new THREE.CylinderGeometry(0.12, 0.12, 0.06, 16).translate(0.06, 0.97, 0), lean.clone());
          for (const by of [-0.35, 0.35]) put('frame', new THREE.TorusGeometry(0.335, 0.018, 6, 28).rotateX(Math.PI / 2).translate(0.06, by, 0), lean.clone());
          if (i < 5) {
            put('body', new THREE.CapsuleGeometry(0.17, 1.05, 4, 10).scale(1, 1, 1.2).translate(0.14, -0.06, 0), lean.clone());
            put('body', new THREE.SphereGeometry(0.12, 12, 10).translate(0.12, 0.66, 0), lean.clone());
            put('frost', new THREE.CapsuleGeometry(0.33, 1.08, 6, 20).scale(0.85, 1, 1), lean.clone().multiply(new THREE.Matrix4().makeTranslation(0.06, 0, 0)));
          } else {
            // La vôtre : ouverte, couverture repoussée
            put('cloth', new THREE.BoxGeometry(0.06, 1.3, 0.6).translate(0.22, -0.1, 0), lean.clone());
            put('frost', new THREE.CapsuleGeometry(0.33, 1.08, 6, 20).scale(0.3, 1, 1).translate(-0.1, 0, 0), lean.clone().multiply(new THREE.Matrix4().makeRotationY(1.1)));
          }
          put('cryo', new THREE.BoxGeometry(0.02, 1.4, 0.03).translate(0.2, 0, 0.42), lean.clone());
          screen(4, 0.26, 0.14, atPose(cx + 0.14, F + 0.42, zc, -0.5, -Math.PI / 2));
          block(cx + 0.2, cx + 1.3, zc - 0.5, zc + 0.5);
        }
        // Terminal de la salle, contre la paroi côté coursive
        const ix = cx - side * (halfWidth(R_POD) - 0.02);
        box('panel', ix, ix + 0.18, F + 0.95, F + 1.5, -0.95, -0.25);
        screen(4, 0.5, 0.3, atPose(ix + 0.19, F + 1.25, -0.6, 0, Math.PI / 2));
        block(ix, ix + 0.18, -0.95, -0.25);
        lamp(cx, 0.55, POD_DOOR, 0x9fc0ea, 1.5, 6);
      }
    }
    // Étiquettes au-dessus des portes, dans les modules
    wallLabel('LABORATOIRE', -PODS.offset, R_POD, 1, F + 1.5, POD_DOOR - 1.25, 0.08);
    wallLabel('CRYOGÉNIE', PODS.offset, R_POD, -1, F + 1.5, POD_DOOR + 1.25, 0.08);

    // ══════════════════════════ Soute ══════════════════════════
    {
      put('wall', shell({ z0: Z.cargoFront, z1: Z.cargoBack, r: () => R_CARGO }));
      put('floor', deck(0, Z.cargoFront, Z.cargoBack, () => R_CARGO));
      bulkhead(Z.cargoFront, R_CARGO, { door: true, leaf: 1 });
      bulkhead(Z.cargoBack, R_CARGO, { door: true });
      for (let z = Z.cargoFront + 0.9; z < Z.cargoBack - 0.3; z += 1.4) rib(0, z, R_CARGO);
      topStrip(0, R_CARGO, Z.cargoFront + 0.4, Z.cargoBack - 0.4);
      // Rail de manutention au plafond
      box('frame', -0.06, 0.06, R_CARGO - 0.35, R_CARGO - 0.2, Z.cargoFront + 0.3, Z.cargoBack - 0.3);
      // Étagères et caisses arrimées
      const rng = makeRng(hashSeed('hold'));
      for (const side of [-1, 1] as const) {
        const x0 = side * 1.22, x1 = side * 2.12, zEnd = side < 0 ? Z.cargoBack - 0.5 : 20.2;
        for (const sy of [F + 0.02, F + 0.86, F + 1.7]) box('frame', Math.min(x0, x1), Math.max(x0, x1), sy, sy + 0.05, Z.cargoFront + 0.5, zEnd);
        for (let z = Z.cargoFront + 0.5; z <= zEnd + 0.01; z += (zEnd - Z.cargoFront - 0.5) / 4) box('frame', side * 1.2, side * 1.26, F, F + 2.1, z - 0.03, z + 0.03);
        for (const sy of [F + 0.07, F + 0.91, F + 1.75]) {
          let z = Z.cargoFront + 0.6;
          while (z < zEnd - 0.5) {
            const d = 0.45 + rng() * 0.5, h = 0.35 + rng() * 0.38, wx = 0.55 + rng() * 0.3;
            if (sy > F + 1.7 && h > 0.5) { z += d + 0.08; continue; }
            box(rng() < 0.3 ? 'white' : 'panel', Math.min(side * 1.28, side * (1.28 + wx)), Math.max(side * 1.28, side * (1.28 + wx)), sy, sy + h, z, z + d);
            box('strap', Math.min(side * 1.27, side * (1.29 + wx)), Math.max(side * 1.27, side * (1.29 + wx)), sy, sy + h + 0.01, z + d / 2 - 0.025, z + d / 2 + 0.025);
            z += d + 0.08;
          }
        }
        block(Math.min(x0, x1), Math.max(x0, x1), Z.cargoFront + 0.5, zEnd);
      }
      // Conteneurs au sol, côté tribord arrière
      box('dark', 1.25, 2.1, F, F + 1.1, 20.5, 21.9);
      box('strap', 1.24, 2.11, F, F + 1.11, 21.15, 21.22);
      block(1.25, 2.1, 20.5, 21.9);
      // La caisse sans étiquette
      box('dark', 0.35, 1.15, F, F + 0.62, 20.62, 21.38);
      box('ember', 0.34, 1.16, F + 0.3, F + 0.31, 20.61, 21.39);
      for (const sz of [20.8, 21.2]) box('strap', 0.33, 1.17, F, F + 0.632, sz - 0.025, sz + 0.025);
      block(0.35, 1.15, 20.62, 21.38);
      area(-(halfWidth(R_CARGO) - 0.3), halfWidth(R_CARGO) - 0.3, Z.cargoFront + 0.28, Z.cargoBack - 0.28);
      lamp(0, 1.0, 18.9, 0xd8c8a8, 3.4, 9, true);
      label('SOUTE', new THREE.Vector3(-1.1, F + DOOR_H - 0.1, Z.cargoFront + 0.06), new THREE.Vector3(0, 0, 1), 0.1);
    }

    // ══════════════════════════ Salle des machines ══════════════════════════
    {
      const hole: Rect = [-REACTOR.hole, REACTOR.hole, 25.15, 29.45];
      put('wall', shell({ z0: Z.engineFront, z1: Z.engineBack, r: rEngine, full: true }));
      put('floor', deck(0, Z.engineFront, Z.engineBack, rEngine, [hole]));
      bulkhead(Z.engineFront, rEngine(Z.engineFront), { door: true, full: true, leaf: 1 });
      bulkhead(Z.engineBack, rEngine(Z.engineBack), { full: true });
      // Couples complets : on voit le fond de la coque par la fosse du réacteur
      for (const z of [24.4, 26.2, 28.0, 29.6]) rib(0, z, rEngine(z), true);
      // Réacteur, horizontal sur l'axe, qui traverse le plancher
      cyl('frame', 0, 0, (REACTOR.z0 + REACTOR.z1) / 2, REACTOR.r, REACTOR.z1 - REACTOR.z0, 'z', 48);
      for (let z = REACTOR.z0 + 0.25; z < REACTOR.z1; z += 0.35) cyl('dark', 0, 0, z, REACTOR.r + 0.012, 0.04, 'z', 48);
      for (const z of [25.9, 27.3, 28.7]) cyl('ember', 0, 0, z, REACTOR.r + 0.025, 0.05, 'z', 48);
      for (const z of [26.6, 28.0]) put('copper', new THREE.TorusGeometry(REACTOR.r + 0.1, 0.11, 10, 48).translate(0, 0, z));
      // Face avant : bride boulonnée, hublot d'inspection, couronne incandescente
      cyl('dark', 0, 0, REACTOR.z0 - 0.06, REACTOR.r - 0.05, 0.12, 'z', 48);
      put('frame', new THREE.TorusGeometry(REACTOR.r - 0.1, 0.06, 8, 48).translate(0, 0, REACTOR.z0 - 0.12));
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; cyl('frame', Math.cos(a) * (REACTOR.r - 0.22), Math.sin(a) * (REACTOR.r - 0.22), REACTOR.z0 - 0.13, 0.03, 0.05, 'z', 8); }
      put('frame', new THREE.TorusGeometry(0.26, 0.04, 8, 32).translate(0, 0, REACTOR.z0 - 0.13));
      put('ember', new THREE.TorusGeometry(0.2, 0.012, 6, 32).translate(0, 0, REACTOR.z0 - 0.15));
      put('glass', new THREE.CircleGeometry(0.22, 32).rotateY(Math.PI).translate(0, 0, REACTOR.z0 - 0.13));
      put('ember', new THREE.CircleGeometry(0.12, 24).rotateY(Math.PI).translate(0, 0, REACTOR.z0 - 0.124));
      // Conduites : du réacteur vers le plafond et le long des parois
      for (const a of [-1, 1]) {
        cyl('frame', a * 0.6, 2.8, 26.0, 0.16, 3.4, 'y', 14);
        cyl('frame', a * 0.6, 2.85, 28.4, 0.16, 3.5, 'y', 14);
        for (const ang of [55, 125]) {
          const R = rEngine(27) - 0.35, t = (a * ang) * DEG;
          cyl(ang === 55 ? 'frame' : 'copper', R * Math.sin(t), R * Math.cos(t), 27, 0.14, Z.engineBack - Z.engineFront - 0.6, 'z', 12);
        }
      }
      // Pompes contre les parois
      for (const side of [-1, 1] as const) {
        box('panel', side * 3.0, side * 3.55, F, F + 1.2, 26.2, 27.9);
        cyl('frame', side * 3.27, F + 1.35, 27.05, 0.2, 0.3, 'y', 16);
        box('light', side * 2.995, side * 3.0, F + 0.9, F + 0.95, 26.4, 26.7);
        block(Math.min(side * 3.0, side * 3.6), Math.max(side * 3.0, side * 3.6), 26.2, 27.9);
      }
      // Garde-corps autour de la fosse
      const [hx0, hx1, hz0, hz1] = hole;
      const rails: [number, number, number, number][] = [[hx0, hx1, hz0, hz0], [hx0, hx0, hz0, hz1], [hx1, hx1, hz0, hz1]];
      for (const [x0, x1, z0, z1] of rails) {
        const len = Math.hypot(x1 - x0, z1 - z0), axis: 'x' | 'z' = x1 !== x0 ? 'x' : 'z';
        for (const ry of [F + 0.55, F + 1.05]) cyl('rail', (x0 + x1) / 2, ry, (z0 + z1) / 2, 0.025, len, axis, 8);
        for (let t = 0; t <= len + 1e-6; t += len / Math.max(1, Math.round(len / 1.1))) cyl('rail', x0 + ((x1 - x0) * t) / len, F + 0.53, z0 + ((z1 - z0) * t) / len, 0.022, 1.06, 'y', 8);
      }
      box('hazard', hx0 - 0.12, hx1 + 0.12, F, F + 0.004, hz0 - 0.14, hz0 - 0.02);
      for (const x of [hx0 - 0.14, hx1 + 0.02]) box('hazard', x, x + 0.12, F, F + 0.004, hz0, hz1);
      // Pupitre du réacteur
      box('panel', 1.2, 2.2, F, F + 0.85, 23.9, 24.5);
      put('dark', new THREE.BoxGeometry(1.0, 0.05, 0.62), atPose(1.7, F + 0.9, 24.2, -0.35, 0));
      screen(5, 0.7, 0.36, atPose(1.7, F + 0.93, 24.2, -1.22, Math.PI));
      block(1.2, 2.2, 23.9, 24.5);
      label('ZONE CONTRÔLÉE', new THREE.Vector3(1.55, F + DOOR_H - 0.15, Z.engineFront + 0.06), new THREE.Vector3(0, 0, 1), 0.09);
      label('MACHINES', new THREE.Vector3(1.1, F + DOOR_H - 0.1, Z.cargoBack - 0.06), new THREE.Vector3(0, 0, -1), 0.1);
      // Zones praticables : entrée, puis deux passerelles de part et d'autre du réacteur
      const hw = (z: number) => halfWidth(rEngine(z)) - 0.32;
      area(-hw(Z.engineFront + 0.3), hw(Z.engineFront + 0.3), Z.engineFront + 0.28, hz0 - 0.28);
      for (const side of [-1, 1]) area(Math.min(side * (REACTOR.hole + 0.18), side * hw(25)), Math.max(side * (REACTOR.hole + 0.18), side * hw(25)), hz0 - 0.4, Z.engineBack - 0.32);
      lamp(0, 2.3, 24.6, 0xdfe6ef, 5, 9);
      lamp(0, 1.9, 27.4, 0xff9a52, 10, 10, false, true);
    }

    // ── Normalisation, ombrage de contact, fusion par matériau ──
    const shadows = preset.shadowMap > 0;
    const unlit = new Set<Mat>(['light', 'screen', 'label', 'red', 'green', 'ember', 'cryo', 'glass', 'frost']);
    const worldUv = (geometry: THREE.BufferGeometry) => {
      const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv');
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
        if (ay > 0.5) uv.setXY(i, p.getX(i), p.getZ(i));
        else if (ax > 0.5) uv.setXY(i, p.getZ(i), p.getY(i));
        else uv.setXY(i, p.getX(i), p.getY(i));
      }
    };
    for (const key of Object.keys(parts) as Mat[]) {
      const list = parts[key]!.map((g) => {
        let geometry = g.index ? g.toNonIndexed() : g;
        if (geometry !== g) g.dispose();
        if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
        if (!geometry.getAttribute('uv')) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2));
        if (!geometry.userData.baked) {
          if (key === 'wall' || key === 'floor') worldUv(geometry);
          const p = geometry.getAttribute('position');
          const colors = new Float32Array(p.count * 3);
          for (let i = 0; i < p.count; i++) {
            // Contact avec le sol : le bas des objets est plus sombre
            const ao = unlit.has(key) ? 1 : 0.6 + 0.4 * smooth(0, 0.45, p.getY(i) - F);
            colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = ao;
          }
          geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        }
        for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) geometry.deleteAttribute(name);
        geometry = dropDegenerate(geometry);
        // Garde-fou : une normale nulle devient NaN une fois normalisée dans le shader, et le bloom
        // étale ce NaN sur toute l'image (écran noir). On les remplace par une normale quelconque.
        const normal = geometry.getAttribute('normal');
        for (let i = 0; i < normal.count; i++) {
          if (normal.getX(i) === 0 && normal.getY(i) === 0 && normal.getZ(i) === 0) normal.setXYZ(i, 0, 1, 0);
        }
        geometry.morphAttributes = {};
        return geometry;
      });
      const merged = keep(mergeGeometries(list, false) as THREE.BufferGeometry);
      list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, materials[key]);
      mesh.castShadow = shadows && !unlit.has(key);
      mesh.receiveShadow = shadows && key !== 'light';
      if (key === 'glass' || key === 'frost') mesh.renderOrder = 2;
      this.scene.add(mesh);
    }

    // ── Écran de navigation (passerelle), redessiné deux fois par seconde ──
    const nav = canvas2d(640, 256);
    const texture = keep(new THREE.CanvasTexture(nav.canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    this.screen = { ctx: nav.ctx, texture };
    const navMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.62, 0.25)), keep(new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })));
    navMesh.position.set(-0.32, F + 0.86, -36.5);
    navMesh.rotation.set(-1.0, 0, 0);
    this.scene.add(navMesh);
    this.setStatus({ system: '', speed: '', target: '', distance: '' });

    // ── Lumières d'ensemble ──
    this.scene.add(new THREE.HemisphereLight(0x8fa2bc, 0x2a241c, 0.28));
    this.sun.target.position.set(0, 0, -3);
    if (shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.setScalar(Math.min(preset.shadowMap, 2048));
      const s = this.sun.shadow.camera;
      s.left = s.bottom = -42; s.right = s.top = 42; s.near = 30; s.far = 170;
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sun, this.sun.target, this.alarm);
  }

  /** Entrée dans le vaisseau : debout derrière les sièges, face à la grande vitre. */
  enter() {
    this.x = 0; this.z = -33.6; this.yaw = 0; this.pitch = -0.05;
  }

  setAspect(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Écran de navigation de la passerelle. */
  setStatus(status: InteriorStatus) {
    if (!this.screen) return;
    const { ctx, texture } = this.screen;
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, 640, 256);
    ctx.fillStyle = '#e58a32'; ctx.fillRect(0, 0, 640, 6);
    ctx.textBaseline = 'top';
    const row = (label: string, value: string, y: number) => {
      ctx.fillStyle = 'rgba(220,229,239,.55)'; ctx.font = '22px "Departure Mono", Consolas, monospace'; ctx.fillText(label, 28, y);
      ctx.fillStyle = '#dce5ef'; ctx.font = '600 32px "Segoe UI", system-ui, sans-serif'; ctx.fillText(value, 28, y + 26);
    };
    row('SYSTÈME', status.system, 22);
    row('VITESSE', status.speed, 96);
    row('CIBLE', `${status.target}  ·  ${status.distance}`, 170);
    texture.needsUpdate = true;
  }

  private free(x: number, z: number) {
    if (!this.walk.some(([x0, x1, z0, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1)) return false;
    return !this.blockers.some(([x0, x1, z0, z1]) => x > x0 - 0.28 && x < x1 + 0.28 && z > z0 - 0.28 && z < z1 + 0.28);
  }

  /** Salle où se trouve le joueur. */
  room() {
    return ROOMS.find(({ rect: [x0, x1, z0, z1] }) => this.x >= x0 && this.x <= x1 && this.z >= z0 && this.z <= z1) ?? ROOMS[ROOMS.length - 1];
  }

  /** Ce que le joueur regarde et peut examiner, s'il y a quelque chose à portée. */
  lookedAt(): Spot | null {
    const dirX = -Math.sin(this.yaw) * Math.cos(this.pitch), dirY = Math.sin(this.pitch), dirZ = -Math.cos(this.yaw) * Math.cos(this.pitch);
    let best: Spot | null = null, score = 0.55;
    for (const spot of SPOTS) {
      const dx = spot.x - this.x, dy = spot.y - (F + EYE), dz = spot.z - this.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > 2.6) continue;
      const facing = (dx * dirX + dy * dirY + dz * dirZ) / (d || 1) - d * 0.06;
      if (facing > score) { score = facing; best = spot; }
    }
    return best;
  }

  read(spot: Spot, context: InteriorContext): InteriorNote {
    return { id: spot.id, title: spot.title, text: spot.text(context), action: spot.action };
  }

  /**
   * @param sunLocal direction de l'étoile dans le repère du vaisseau : sa lumière entre par les vitres
   * @param gain compensation de l'exposition (près du trou noir l'image extérieure est assombrie)
   * @returns true à chaque pas, pour le bruit des pas
   */
  update(dt: number, input: WalkInput, time: number, sunLocal: THREE.Vector3, alarm: boolean, gain: number) {
    this.yaw -= input.lookX * 0.0026 + input.turn * dt * 1.9;
    this.pitch = THREE.MathUtils.clamp(this.pitch - input.lookY * 0.0026, -1.35, 1.35);
    const length = Math.hypot(input.forward, input.strafe);
    let stepped = false;
    if (length > 0) {
      // Pas d'homme : 1,4 m/s en marchant, 3,2 m/s en courant
      const speed = (input.run ? 3.2 : 1.45) * dt / Math.max(1, length);
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      const dx = (-sin * input.forward + cos * input.strafe) * speed;
      const dz = (-cos * input.forward - sin * input.strafe) * speed;
      // Un axe à la fois : on glisse le long des parois au lieu de rester bloqué
      const before = this.stride;
      if (this.free(this.x + dx, this.z)) { this.x += dx; this.stride += Math.abs(dx); }
      if (this.free(this.x, this.z + dz)) { this.z += dz; this.stride += Math.abs(dz); }
      stepped = Math.floor(this.stride / 0.72) !== Math.floor(before / 0.72);
    }
    const bob = Math.sin((this.stride / 0.72) * Math.PI) * 0.022;
    this.camera.position.set(this.x, F + EYE + bob, this.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // Éclairage : les coursives vacillent de temps en temps, le réacteur respire
    if (time > this.flickerAt) { this.flicker = 0.5 + Math.random() * 0.9; this.flickerAt = time + 9 + Math.random() * 26; }
    this.flicker = Math.max(0, this.flicker - dt);
    const waver = this.flicker > 0 ? (Math.sin(time * 71) * Math.sin(time * 23) > 0.1 ? 0.12 : 1) : 1;
    const boost = Math.min(3.2, Math.pow(gain, 0.8));
    for (const lamp of this.lamps) {
      const k = lamp.pulse ? 0.8 + 0.2 * Math.sin(time * 1.3) : lamp.flicker ? waver : 1;
      lamp.light.intensity = lamp.base * k * boost * (alarm ? 0.35 : 1);
    }
    this.stripLight.emissiveIntensity = 0.75 * waver * (alarm ? 0.25 : 1);
    this.ember.emissiveIntensity = 1.3 + 0.6 * Math.sin(time * 1.3);
    this.alarm.intensity = alarm ? (Math.sin(time * 4.2) > 0 ? 18 * boost : 1) : 0;
    this.alarm.position.set(this.x, F + 2.0, this.z);
    this.sun.position.copy(sunLocal).multiplyScalar(90).add(this.sun.target.position);
    this.sun.intensity = 2.6 * boost;
    return stepped;
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}
