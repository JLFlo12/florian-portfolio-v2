import { useId } from 'react';
import { prefersReducedMotion } from '@/lib/motion';

/* ───────────────────────────────────────────────────────────────
   Logo : un trou noir (2026-12-10, d'après le dessin de Florian ; remplace le F sur le globe en réseau).
   Disque noir et son anneau de lumière blanc, disque de matière orange incliné qui passe devant, et derrière lui la
   lumière déviée tout autour (bandes en forme de lentille, tracés lissés en courbes de Bézier).
   Animation discrète : un reflet glisse le long du disque et l'anneau blanc respire ; rien si les animations sont
   réduites. Couleurs fixes (lisible sur fond sombre comme clair). Même dessin : public/favicon.svg.
   ─────────────────────────────────────────────────────────────── */

const LINE1 = 'M0.40 24.00C0.40 19.40 6.32 18.71 12.22 17.20A13.6 13.6 0 0 1 35.78 17.20C41.68 18.71 47.60 19.40 47.60 24.00C47.60 28.60 41.68 29.29 35.78 30.80A13.6 13.6 0 0 1 12.22 30.80C6.32 29.29 0.40 28.60 0.40 24.00ZM1.10 24.00C1.10 19.90 7.10 19.29 12.74 17.50A13.0 13.0 0 0 1 35.26 17.50C40.90 19.29 46.90 19.90 46.90 24.00C46.90 28.10 40.90 28.71 35.26 30.50A13.0 13.0 0 0 1 12.74 30.50C7.10 28.71 1.10 28.10 1.10 24.00Z';
const LINE2 = 'M1.80 24.00C1.80 20.30 7.88 19.75 13.26 17.80A12.4 12.4 0 0 1 34.74 17.80C40.12 19.75 46.20 20.30 46.20 24.00C46.20 27.70 40.12 28.25 34.74 30.20A12.4 12.4 0 0 1 13.26 30.20C7.88 28.25 1.80 27.70 1.80 24.00ZM2.40 24.00C2.40 20.70 8.53 20.21 13.69 18.05A11.9 11.9 0 0 1 34.31 18.05C39.47 20.21 45.60 20.70 45.60 24.00C45.60 27.30 39.47 27.79 34.31 29.95A11.9 11.9 0 0 1 13.69 29.95C8.53 27.79 2.40 27.30 2.40 24.00Z';
const BAND1 = 'M3.00 24.00C3.00 20.90 9.18 20.43 14.13 18.30A11.4 11.4 0 0 1 33.87 18.30C38.82 20.43 45.00 20.90 45.00 24.00C45.00 27.10 38.82 27.57 33.87 29.70A11.4 11.4 0 0 1 14.13 29.70C9.18 27.57 3.00 27.10 3.00 24.00Z';
const BAND2 = 'M4.10 24.00C4.10 21.40 10.09 21.01 14.73 18.65A10.7 10.7 0 0 1 33.27 18.65C37.91 21.01 43.90 21.40 43.90 24.00C43.90 26.60 37.91 26.99 33.27 29.35A10.7 10.7 0 0 1 14.73 29.35C10.09 26.99 4.10 26.60 4.10 24.00Z';
const BACK = 'M7.6 24.8A16.4 3.1 0 0 1 40.4 24.8';    // moitié arrière du disque (cachée par le trou noir)
const FRONT = 'M7.6 24.8A16.4 3.1 0 0 0 40.4 24.8';   // moitié avant, devant le trou noir
const GLINT = 'M10.2 25.1A13.8 2.2 0 0 0 37.8 25.1';

const Logo = ({ size = 40, className = '' }: { size?: number; className?: string }) => {
  const uid = `lg${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const animate = !prefersReducedMotion();
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={`flex-none overflow-visible ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}g`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity=".15" />
          <stop offset=".5" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity=".15" />
          {animate && <animateTransform attributeName="gradientTransform" type="translate" values="-1 0;1 0" dur="4.5s" repeatCount="indefinite" />}
        </linearGradient>
      </defs>
      <g transform="rotate(-17 24 24)">
        <path d={LINE1} fill="#ff6a1f" fillRule="evenodd" opacity=".85" />
        <path d={LINE2} fill="#ff6a1f" fillRule="evenodd" />
        <path d={BAND1} fill="#d9480f" />
        <path d={BAND2} fill="#ff6a1f" />
        <path d={BACK} fill="none" stroke="#e2480c" strokeWidth="2.6" />
        <circle cx="24" cy="24" r="9.6" fill="#000" />
        <circle cx="24" cy="24" r="8.6" fill="none" stroke="#fff" strokeWidth=".5">
          {animate && <animate attributeName="stroke-opacity" values="1;.55;1" dur="3.2s" repeatCount="indefinite" />}
        </circle>
        <path d={FRONT} fill="none" stroke="#ff6a1f" strokeWidth="2.9" strokeLinecap="round" />
        <path d={GLINT} fill="none" stroke={animate ? `url(#${uid}g)` : '#fff'} strokeWidth=".5" strokeLinecap="round" />
      </g>
    </svg>
  );
};

export default Logo;
