# Règles d'animation et de typographie

Un site cohérent répète les mêmes gestes partout. Avant d'ajouter une animation, la ranger dans une des cases ci-dessous ; si elle n'y entre pas, se demander si elle est utile.

## Courbes

| Rôle | CSS | GSAP |
|---|---|---|
| Entrer, apparaître, se déplacer vers sa place | `var(--ease-out)` | `EASE.out` |
| Sortir, disparaître | `var(--ease-in)` | `EASE.in` |
| Aller-retour, boucle, passage d'un état à l'autre | `var(--ease-in-out)` | `EASE.inOut` |
| Suivre le défilement (scrub), fondu d'opacité | `linear` | `'none'` |

- Jamais de courbe ponctuelle (`cubic-bezier(...)` écrit à la main) : ajouter un jeton dans `:root` s'il en faut vraiment une nouvelle.
- Exception tolérée : les boucles décoratives (balancement du cerisier, barres du son) en `ease-in-out`, et le petit rebond des fleurs.

## Durées

| Jeton | Valeur | Usage |
|---|---|---|
| `--dur-1` | 0,2 s | couleur, petit retour au survol |
| `--dur-2` | 0,45 s | élément d'interface (menu, bouton, lien) |
| `--dur-3` | 0,8 s | apparition d'un texte ou d'une image |
| `--dur-4` | 1,2 s | grand mouvement (titre géant, page) |

- Une sortie est plus courte qu'une entrée : environ la moitié.
- Des éléments qui arrivent ensemble se suivent de 45 à 90 ms, pas plus.
- Rien n'apparaît avant d'être à l'écran : une apparition par élément (`data-reveal`, `data-stagger`), pas un groupe entier d'un coup.

## Gestes du site (les seuls)

1. **Texte** : il monte un peu en sortant d'un flou (`data-reveal`, titres en lettres `GiantText`).
2. **Lien** : la couleur passe à l'orange, un trait se dessine de gauche à droite et repart vers la droite.
3. **Image** : elle s'approche lentement au survol (échelle 1,045 en `--dur-4`).
4. **Page** : la nouvelle page sort d'un flou.

## Typographie

- **Hubot Sans** : titres (grandes capitales, ou minuscules grasses pour les titres de projets et d'étapes).
- **Mona Sans** : texte courant.
- **Departure Mono** : toute l'interface (menu, étiquettes, dates, outils, écran de démarrage). C'est la seule police mono, sans faux gras, avec une approche d'au plus 0,04 em.
- **Instrument Serif italique** : seulement pour un mot d'accent ou un lieu, jamais pour un paragraphe.

## Défilement

- La page défile partout de la même façon (Lenis). Ce qui est piloté par le défilement avance au même rythme que lui, sans le rattraper en retard.
- Seule exception : la liste des projets, où un cran de molette fait passer un projet.
