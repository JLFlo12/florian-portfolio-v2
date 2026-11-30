import { forwardRef, type CSSProperties, type ElementType } from 'react';

/* ───────────────────────────────────────────────────────────────
   Texte géant animé : chaque lettre monte de derrière un masque, l'une après l'autre.
   - <GiantText> rend le texte découpé : mots insécables, chaque lettre dans son masque, avec son rang (--ci, pour
     décaler son départ) ; les lecteurs d'écran lisent le texte entier, caché à l'écran ;
   - deux façons de l'animer :
     · setLetterState(bloc, état) : l'animation est jouée d'un trait (transitions CSS, voir index.css) quand le
       défilement passe un repère, fluide même si le défilement hésite ou s'arrête en route (la liste des projets) ;
     · revealLetters(el, p, out) : l'animation suit le défilement image par image (la station).
   ─────────────────────────────────────────────────────────────── */

export type LetterState = 'below' | 'in' | 'above';

type Props = { text: string; as?: ElementType; className?: string; id?: string; st?: LetterState };

export const GiantText = forwardRef<HTMLElement, Props>(({ text, as: Tag = 'span', className = '', id, st }, ref) => {
  const words = text.split(' ');
  let k = 0;   // rang de la lettre dans le texte
  return (
    <Tag ref={ref} className={`gt ${className}`} id={id} data-st={st}>
      <span className="sr-only">{text}</span>
      <span className="gt__letters" aria-hidden="true">
        {words.map((w, wi) => (
          <span key={wi}>
            {/* un mot long avec des barres (« JavaScript/TypeScript ») peut passer à la ligne après chacune */}
            {w.split('/').map((part, pi, all) => (pi < all.length - 1 ? `${part}/` : part)).map((part, pi) => (
              <span key={pi} className="gt__word">
                {Array.from(part).map((c, ci) => (
                  <span key={ci} className="gt__mask"><span className="gt__char" style={{ '--ci': k++ } as CSSProperties}>{c}</span></span>
                ))}
              </span>
            ))}
            {wi < words.length - 1 ? ' ' : null}
          </span>
        ))}
      </span>
    </Tag>
  );
});
GiantText.displayName = 'GiantText';

/** Joue l'entrée ou la sortie d'un bloc : pose son état (data-st) ; les lettres qu'il contient y vont d'elles-mêmes,
 *  une à une (transitions CSS). D'un côté à l'autre d'un coup (défilement très rapide) : sans transition, pour que les
 *  lettres ne traversent pas l'écran. */
export function setLetterState(scope: HTMLElement | null, st: LetterState) {
  if (!scope || scope.dataset.st === st) return;
  const jump = scope.dataset.st !== 'in' && st !== 'in';
  if (jump) scope.classList.add('gt-snap');
  scope.dataset.st = st;
  if (jump) {
    void scope.offsetWidth;            // le nouvel état est pris en compte sans transition…
    scope.classList.remove('gt-snap');  // … puis les transitions reviennent
  }
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeIn = (x: number) => x * x * x;

/** spread : part de la progression sur laquelle s'étalent les départs des lettres (0 : toutes ensemble). */
export function revealLetters(root: HTMLElement | null, p: number, out = 0, spread = 0.55) {
  if (!root) return;
  // tout caché (avant l'entrée ou après la sortie) : les lettres ne sont plus dessinées du tout (le texte reste lisible
  // par les lecteurs d'écran)
  const hidden = p <= 0 || out >= 1;
  const letters = root.querySelector<HTMLElement>('.gt__letters');
  const vis = hidden ? 'hidden' : '';
  if (letters && letters.style.visibility !== vis) letters.style.visibility = vis;
  if (hidden) return;
  // les lettres sortent d'un flou en montant, et y repartent en sortant (net une fois en place)
  if (letters) {
    const b = (1 - easeOut(clamp01(p))) * 12 + easeIn(clamp01(out)) * 12;
    const f = b > 0.3 ? `blur(${b.toFixed(1)}px)` : '';
    if (letters.style.filter !== f) letters.style.filter = f;
  }
  const chars = root.querySelectorAll<HTMLElement>('.gt__char');
  const n = chars.length;
  const span = Math.max(1e-3, 1 - spread);
  for (let i = 0; i < n; i++) {
    const d = n > 1 ? (i / (n - 1)) * spread : 0;
    const y = (1 - easeOut(clamp01((p - d) / span))) * 160 - easeIn(clamp01((out - d) / span)) * 160;
    const v = `translate3d(0, ${y.toFixed(2)}%, 0)`;
    if (chars[i].style.transform !== v) chars[i].style.transform = v;
  }
}
