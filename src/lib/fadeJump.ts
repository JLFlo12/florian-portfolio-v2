import type Lenis from 'lenis';
import { gsap, ScrollTrigger, EASE } from '@/lib/motion';

/* ───────────────────────────────────────────────────────────────
   Saut instantané caché par un fondu au noir : l'écran passe au noir, la page saute à `y`, puis tout ressort du
   noir. Sert à « Passer la visite » (station) et à « Retour en haut » (pied de page) : un défilement animé
   traverserait toutes les scènes 3D en accéléré (station, mains, projets), en saccadant.
   ─────────────────────────────────────────────────────────────── */

let busy = false;

export function fadeJump(
  y: number,
  lenis: Lenis | null | undefined,
  opts: { fadeIn?: number; hold?: number; fadeOut?: number; onJump?: () => void } = {},
) {
  if (busy) return;
  busy = true;
  const { fadeIn = 0.35, hold = 0.15, fadeOut = 0.6, onJump } = opts;
  const veil = document.createElement('div');
  veil.className = 'skip-veil';
  veil.setAttribute('aria-hidden', 'true');
  document.body.appendChild(veil);
  gsap.timeline({ onComplete: () => { veil.remove(); busy = false; } })
    .to(veil, { opacity: 1, duration: fadeIn, ease: EASE.in })
    .call(() => {
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
      ScrollTrigger.update();
      onJump?.();
    })
    .to(veil, { opacity: 0, duration: fadeOut, ease: EASE.out }, `+=${hold}`);
}
