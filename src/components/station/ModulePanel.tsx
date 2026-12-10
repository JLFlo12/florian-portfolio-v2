import React, { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Tool } from '@/data/tools';
import type { StationModule } from './scrollTimeline';

/* ───────────────────────────────────────────────────────────────
   ModulePanel : le texte du module visité, à côté de lui (la caméra cadre le module juste à gauche ; plus de ligne
   entre eux depuis que le cône de projection a disparu : elle ne pointait plus sur rien). Comme le reste du site, du texte et pas de cadre (il remplace le panneau holographique, 2026-11-26) :
   la famille et le nombre d'outils en mono, le nom du module en grand, ses outils sur deux colonnes, chacun avec son
   logo (« plus intuitif avec les icônes ») mais sans case : des filets fins entre les lignes, l'outil en cours en
   orange ; dessous, la phrase de l'outil en cours et « Voir la fiche ↗ ». Le défilement fait passer d'un
   outil à l'autre ; le survol, un clic ou le clavier le choisit. Il entre au fil de --p (présence de l'étape) en
   sortant d'un flou ; un voile sombre, à droite de l'écran, le garde lisible sur la station.
   ─────────────────────────────────────────────────────────────── */

export type Logos = Record<string, string> | null;

/** ToolDisplay : logo officiel (tracé Simple Icons) ou, à défaut, l'icône du site (fiches des outils). */
export const ToolDisplay = ({ tool, logos, size = 'h-6 w-6' }: { tool: Tool; logos: Logos; size?: string }) =>
  logos?.[tool.name] ? (
    <svg viewBox="0 0 24 24" className={`${size} shrink-0`} fill="currentColor" aria-hidden="true"><path d={logos[tool.name]} /></svg>
  ) : (
    <span className={`station-icon ${size} shrink-0`} aria-hidden="true">{tool.icon}</span>
  );

interface Props {
  module: StationModule;
  focus: number;          // outil mis en avant
  logos: Logos;
  onFocus: (i: number) => void;
  onOpen: (tool: Tool) => void;
}

const ModulePanel = forwardRef<HTMLDivElement, Props>(({ module, focus, logos, onFocus, onOpen }, ref) => {
  const { t } = useTranslation();
  const tool = module.tools[Math.min(focus, module.tools.length - 1)];
  const categories = module.categories.map((c) => t(`home.categories.${c}`)).join(' · ');
  return (
    <div ref={ref} className="mod" data-module={module.id} role="region" aria-label={t(`home.station.modules.${module.id}`)}>
      <p className="mod__eyebrow">{categories} · {t('home.station.tools', { count: module.tools.length })}</p>
      <h3 className="mod__title">{t(`home.station.modules.${module.id}`)}</h3>
      <ul className="mod__tools" data-many={module.tools.length > 10 || undefined} style={{ '--n': module.tools.length } as React.CSSProperties}>
        {module.tools.map((item, i) => (
          <li key={item.name} style={{ '--i': i } as React.CSSProperties}>
            <button
              type="button"
              className="mod__tool"
              aria-pressed={i === focus}
              onClick={() => onFocus(i)}
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') onFocus(i); }}
              onFocus={() => onFocus(i)}
            >
              <ToolDisplay tool={item} logos={logos} size="h-[18px] w-[18px]" />
              <span className="mod__tool-name">{item.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* l'outil en cours : sa phrase et sa fiche (rejouées à chaque changement) */}
      <div key={tool.name} className="mod__detail">
        <p className="mod__desc">{tool.description}</p>
        <button type="button" className="mod__open" onClick={() => onOpen(tool)}>
          {t('home.station.open')} <span aria-hidden="true">↗</span>
        </button>
      </div>
    </div>
  );
});
ModulePanel.displayName = 'ModulePanel';

export default ModulePanel;
