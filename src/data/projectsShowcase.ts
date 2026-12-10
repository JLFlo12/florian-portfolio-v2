/* ───────────────────────────────────────────────────────────────
   Les projets de l'accueil, sortis de l'étincelle entre les deux mains (creation/ProjectsList.tsx). Le projet est le
   sujet : son titre en grand ; la compétence qu'il montre n'est qu'une étiquette, avec une phrase et les outils.
   Couverture : public/thumbs/<thumb>-*.webp (photos Unsplash, crédits dans data/legal.ts) ; le lien vers la page du projet est retrouvé par cette couverture dans la
   liste des projets (base de données). Titres courts : ceux de la base sont trop longs pour une ligne.
   ─────────────────────────────────────────────────────────────── */

type Text = { fr: string; en: string };
/** cover : image de l'accueil (sinon la couverture du projet) ; photos Unsplash, même étalonnage pour toutes */
export interface ShowcaseProject { thumb: string; cover?: string; title: Text; skill: Text; text: Text; tags: string[] }

export const SHOWCASE: ShowcaseProject[] = [
  {
    thumb: 'torii',
    title: { fr: 'Le Voyage de Torii', en: 'Torii’s Journey' },
    skill: { fr: 'Jeu vidéo', en: 'Game dev' },
    text: { fr: 'Un jeu d’aventure sous Unreal Engine 5 : game design, niveaux et ambiance.', en: 'An adventure game in Unreal Engine 5: game design, levels and mood.' },
    tags: ['Unreal Engine 5', 'Game design'],
  },
  {
    thumb: 'wifi', cover: '/thumbs/showcase/wifi',
    title: { fr: 'Analyse WiFi', en: 'WiFi analysis' },
    skill: { fr: 'Réseaux', en: 'Networks' },
    text: { fr: 'Je mesure la couverture, je repère les canaux qui se gênent et je propose un plan de correction.', en: 'I measure coverage, find the channels that interfere with each other and propose a fix plan.' },
    tags: ['WiFi', 'Analyse', 'Documentation'],
  },
  {
    thumb: 'integratif', cover: '/thumbs/showcase/integratif',
    title: { fr: 'Projet intégratif GNS3', en: 'GNS3 integrated project' },
    skill: { fr: 'Virtualisation', en: 'Virtualization' },
    text: { fr: 'Un siège et sa succursale montés en machines virtuelles, pour tester sans rien casser.', en: 'A head office and its branch built in virtual machines, to test without breaking anything.' },
    tags: ['GNS3', 'pfSense', 'VLAN'],
  },
  {
    thumb: 'hygiene', cover: '/thumbs/showcase/hygiene',
    title: { fr: 'Hygiène informatique', en: 'Security awareness' },
    skill: { fr: 'Cyber', en: 'Cyber' },
    text: { fr: 'Les bons réflexes pour protéger son poste et ses données, expliqués sans jargon.', en: 'The right habits to protect your computer and your data, explained without jargon.' },
    tags: ['Sensibilisation', 'Sécurité'],
  },
  {
    thumb: 'supervision', cover: '/thumbs/showcase/supervision',
    title: { fr: 'Supervision réseau', en: 'Network monitoring' },
    skill: { fr: 'Systèmes', en: 'Systems' },
    text: { fr: 'Un réseau informatique sous surveillance, pour voir la panne avant l’utilisateur.', en: 'A computer network under monitoring, to see the failure before the user does.' },
    tags: ['Zabbix', 'Grafana', 'Nagios', 'SNMP'],
  },
  {
    thumb: 'suivi', cover: '/thumbs/showcase/suivi',
    title: { fr: 'Suivi des commandes', en: 'Order tracking' },
    skill: { fr: 'Développement', en: 'Development' },
    text: { fr: 'Un site de suivi des commandes, de la base de données jusqu’à l’interface.', en: 'An order tracking website, from the database to the interface.' },
    tags: ['React', 'TypeScript', 'SQL'],
  },
  {
    thumb: 'cns', cover: '/thumbs/showcase/cns',
    title: { fr: 'Radio numérique', en: 'Digital radio' },
    skill: { fr: 'Télécoms', en: 'Telecoms' },
    text: { fr: 'Des données envoyées par radio avec une ADALM-Pluto : modulation QPSK, émission, réception.', en: 'Data sent over radio with an ADALM-Pluto: QPSK modulation, transmission, reception.' },
    tags: ['SDR', 'ADALM-Pluto', 'QPSK', 'MATLAB'],
  },
  {
    thumb: 'led', cover: '/thumbs/showcase/led',
    title: { fr: 'LED et Raspberry Pi', en: 'LEDs and Raspberry Pi' },
    skill: { fr: 'Embarqué', en: 'Embedded' },
    text: { fr: 'Des LED pilotées en Python depuis les broches GPIO d’un Raspberry Pi.', en: 'LEDs driven in Python from a Raspberry Pi’s GPIO pins.' },
    tags: ['Raspberry Pi', 'Python', 'GPIO'],
  },
];
