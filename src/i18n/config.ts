
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  fr: {
    translation: {
      // Navigation
      nav: {
        home: 'Accueil',
        projects: 'Projets',
        about: 'À propos',
        contact: 'Contact',
        chatbot: 'Jarvis',
        games: 'Jeux'
      },
      // Interface générale (menu, pied de page, effets)
      ui: {
        menu: 'Menu',
        close: 'Fermer',
        language: 'Langue',
        theme: 'Changer de thème',
        games: 'Mini-jeux',
        scroll: 'Défiler',
        backTop: 'Retour en haut',
        bustHint: 'Maintenez le clic sur le buste et glissez : il tourne et change de style',
        rights: 'Tous droits réservés.',
        legal: 'Mentions légales',
        localTime: 'Heure locale',
        session: 'Session',
        explore: 'Explorer',
        soundOn: 'Activer la musique',
        soundOff: 'Couper la musique',
        read: 'Lire',
        footerTitle: 'Construisons quelque chose',
        footerAccent: 'ensemble',
        homeBeacon: 'La Réunion · point de départ',
        introStart: 'Cliquez pour commencer',
        introSkip: 'Passer',
        mainNav: 'Navigation principale',
        homeLink: 'Florian GIRARDOT LAHOGUE, accueil'
      },
      chatbot: {
        intro: 'Je suis Jarvis. Je connais le parcours, les projets et les compétences de Florian : posez-moi une question.',
        s1: 'Quel stage cherche-t-il ?', s2: 'Quel est son projet le plus abouti ?', s3: 'Pourquoi la cybersécurité ?', s4: 'Qu’a-t-il fait pendant son stage ?',
        you: 'Vous',
        // ligne d'état, après « Jarvis »
        st: { idle: 'l’assistant de Florian', listening: 'vous écoute…', reading: 'vous lit…', thinking: 'réfléchit…', speaking: 'répond…' },
        micShort: 'Micro', voiceShort: 'Voix', transcript: 'Transcription', lastOnly: 'Dernier échange',
        ivEyebrow: 'Jarvis · interview', ivTitle: 'Posez vos questions.', also: 'Aussi',
        seeProject: 'Voir le projet', writeTo: 'Écrire à Florian', seeCv: 'Voir le CV',
        placeholder: 'Tapez votre message...',
        send: 'Envoyer',
        tooMany: 'Trop de requêtes, réessayez dans un instant.',
        noCredits: 'Crédits IA épuisés.',
        voice: 'Réponses à voix haute',
        mic: 'Parler à Jarvis',
        micStop: 'Terminer et envoyer',
        voiceHint: 'Touchez le buste pour lui parler',
        listening: 'Je vous écoute…',
        micDenied: 'Micro refusé : autorisez-le dans votre navigateur pour parler à Jarvis.',
        micError: 'La reconnaissance vocale ne répond pas. Réessayez ou écrivez votre question.'
      },
      // Home page
      home: {
        manifesto: 'Comprendre comment tout *fonctionne*, pour savoir le *protéger*.',
        manifestoLabel: 'BUT R&T · Cyber · depuis {{year}}',
        role: 'Étudiant en 3e année de BUT Réseaux & Télécommunications',
        bio: 'Étudiant passionné par l\'informatique, le développement et la cyber.',
        location: 'La Réunion, France',
        cta: 'Découvrir mes projets',
        works: {
          title: 'Mes projets', all: 'Tous les projets', lede: '{{count}} projets, du réseau au jeu vidéo.', see: 'Voir le projet',
          more: 'et {{count}} autres projets', allCount: 'Les {{count}} projets, en détail', scroll: 'Défilez',
        },
        skillsHeading: 'Mes compétences',
        skillsProject: 'Projet',
        skillsTitle: 'Compétences techniques',
        softSkillsTitle: 'Savoir-être',
        skillsLede: 'De la plus solide à la plus récente. Survolez ou touchez une compétence pour voir ce que j’en fais.',
        expertise: {
          label: 'Expertise',
          names: { network: 'Réseaux', systems: 'Systèmes', security: 'Cybersécurité', virtualization: 'Virtualisation', dev: 'Développement' },
          tags: {
            network: 'Routage · Switching · VLAN · OSPF · GNS3',
            systems: 'Linux · Debian · Windows Server · Administration système · DNS · DHCP',
            security: 'Sécurité réseau · Configuration sécurisée · pfSense · Suricata · Wireshark · Nmap · Wazuh · EBIOS RM',
            virtualization: 'VirtualBox · GNS3 · Environnements virtualisés',
            dev: 'JavaScript · TypeScript · PHP · SQL',
          },
          dev: 'Des sites et des applications : ce portfolio en React et Three.js, des pages dynamiques et leurs bases de données.',
          soft: 'Au quotidien',
        },
        skillDetail: {
          network: 'Concevoir, configurer et dépanner des réseaux (routage, VLAN, services), maquettés sous GNS3 avant d’être montés.',
          systems: 'Installer et administrer des serveurs Linux et Windows : services, comptes, droits, sauvegardes.',
          security: 'Analyse de risques (EBIOS RM), supervision d’un SOC avec Wazuh, pare-feu, et tests d’intrusion en labo.',
          virtualization: 'Monter des labos complets en machines virtuelles et en conteneurs, pour tester sans rien casser.',
          web: 'Des sites et des applications : ce portfolio (React, Three.js), des applications de bureau.',
          backend: 'Les bases du web côté serveur : pages dynamiques et bases de données relationnelles.',
          leadership: 'Prendre la main sur un projet de groupe quand il le faut : répartir le travail, tenir le cap.',
          communication: 'Présenter un projet, rédiger une documentation claire, expliquer une solution technique simplement.',
          teamwork: 'Les projets de groupe de l’IUT : s’organiser, se répartir les tâches et livrer ensemble.',
          discipline: 'Tenir les délais et la qualité, y compris sur des projets longs.',
          critical: 'Remettre en question une solution, vérifier ses sources, chercher la faille.',
          adaptability: 'Passer d’un sujet à l’autre : réseau, sécurité, développement, jeu vidéo.',
        },
        creation: {
          label: 'Mon parcours, puis mes projets',
        },
        toolsTitle: 'Mes outils',
        toolsHint: 'Cliquez sur un outil pour voir à quoi il me sert.',
        allTools: 'Tous',
        station: {
          title: 'Mes outils',
          subtitle: '{{count}} outils. Une station.',
          scroll: 'Défilez pour explorer',
          label: 'Station spatiale en 3D : chaque module regroupe une famille d\'outils',
          approach: 'Approche orbitale',
          overview: 'Vue d\'ensemble',
          final: 'Vue finale',
          summary: '{{count}} outils',
          prev: 'Étape précédente',
          next: 'Étape suivante',
          pause: 'Mettre les animations en pause',
          play: 'Relancer les animations',
          skip: 'Passer la visite',
          loading: 'Mise en orbite…',
          tools_one: '{{count}} outil',
          tools_other: '{{count}} outils',
          progress: 'Progression de la visite',
          open: 'Voir la fiche',
          modules: {
            security: 'Laboratoire de sécurité', network: 'Centre réseau', telecom: 'Antennes télécom',
            datacenter: 'Centre de données', archive: 'Archives techniques', virtualization: 'Module de virtualisation',
            development: 'Laboratoire de développement', gamedev: 'Hangar jeu vidéo', engineering: 'Module d\'ingénierie'
          },
          // les mêmes modules en un mot (récapitulatif de fin de visite)
          short: {
            security: 'Sécurité', network: 'Réseau', telecom: 'Télécom', datacenter: 'Données', archive: 'Archives',
            virtualization: 'Virtualisation', development: 'Développement', gamedev: 'Jeu vidéo', engineering: 'Ingénierie'
          }
        },
        levels: { maitrise: 'Maîtrisé', avance: 'Avancé', base: 'Base', fragile: 'Fragile' },
        categories: {
          security: 'Cybersécurité', network: 'Réseau', gamedev: 'Jeu vidéo', virtualization: 'Virtualisation',
          development: 'Développement', server: 'Serveurs', telecom: 'Télécom', hardware: 'Matériel', os: 'Systèmes', tools: 'Outils'
        }
      },
      // Projects page
      projects: {
        title: 'Mes projets',
        completed: 'Terminés',
        inProgress: 'En cours',
        viewProject: 'Voir le projet',
        count: 'projets',
        adminMode: 'Mode admin',
        addProject: 'Ajouter un projet',
        logout: 'Déconnexion',
        viewSlides: 'Voir la présentation',
        deleteTitle: 'Supprimer ce projet ?',
        deleteText: 'Cette action est irréversible.',
        cancel: 'Annuler',
        delete: 'Supprimer',
        // Titres de projets traduits
        projectTitles: {
          'the-forgotten-survival-horror': 'The Forgotten - Survival Horror',
          'hygiene-cybersecurite': 'Hygiène et cybersécurité',
          'pilotage-led-raspberry': 'Pilotage de LED avec Raspberry Pi',
          'analyse-transmission-wifi': 'Analyse de transmission WiFi',
          'mesure-signal': 'Mesure et caractérisation d\'un signal',
          'projet-integratif-gns3': 'Projet intégratif : Topologie centralisée + succursale (GNS3)',
          'site-suivi-commande': 'Création d\'un site web de suivi de commande'
        },
        // Descriptions de projets traduites
        projectDescriptions: {
          'the-forgotten-survival-horror': 'Développement d\'un jeu survival horror en Unreal Engine 5 - exploration, survie et ambiance oppressante dans une forêt brumeuse',
          'hygiene-cybersecurite': 'Apprentissage des bonnes pratiques de sécurité (mots de passe, antivirus, pare-feu, etc.)',
          'pilotage-led-raspberry': 'Contrôle de LED à distance via un serveur web sur Raspberry Pi',
          'analyse-transmission-wifi': 'Étude de la puissance des signaux WiFi avec WiFi Analyzer et documentation des résultats',
          'mesure-signal': 'Analyse de signaux physiques à l\'oscilloscope, calcul de fréquence et d\'amplitude',
          'projet-integratif-gns3': 'Réseau GNS3 simulant un site principal et une succursale interconnectée',
          'site-suivi-commande': 'Développement d\'une web app permettant la gestion et le suivi de commandes, triées par statut, type et fournisseur'
        }
      },
      // Page détail d'un projet
      legal: {
        title: 'Mentions légales',
        updated: 'Dernière mise à jour : {{date}}.',
        reset: 'Réinitialiser mes choix de présentations',
        resetDone: 'Choix réinitialisés ✓'
      },
      gallery: {
        back: 'Retour aux projets',
        admin: 'Admin',
        edit: 'Modifier le contenu',
        cancel: 'Annuler',
        logout: 'Déco',
        details: 'Détails du projet',
        reflection: 'Ce que j\'en retiens',
        plan: 'Plan d\'action du projet',
        images: 'Images du projet',
        files: 'Fichiers du projet',
        slides: 'Ouvrir la présentation',
        soon: 'Image à venir',
        about: 'À propos',
        presentation: 'Présentation',
        video: 'Vidéo',
        status: 'Statut',
        done: 'Terminé',
        ongoing: 'En cours',
        field: 'Domaine',
        format: 'Support',
        sections_one: '{{count}} rubrique',
        sections_other: '{{count}} rubriques',
        shots_one: '{{count}} image',
        shots_other: '{{count}} images',
        next: 'Projet suivant',
        prev: 'Projet précédent',
        download: 'Télécharger',
        embedFrom: 'Présentation {{host}}',
        embedLoad: 'Charger la présentation',
        embedNote: 'Elle est hébergée par {{host}}, qui peut déposer ses propres cookies une fois chargée.',
        embedMore: 'En savoir plus',
        empty: 'Aucun contenu disponible pour ce projet.',
        notFound: 'Projet non trouvé'
      },
      // About page
      cv: {
        print: 'Imprimer / enregistrer en PDF',
        pdf: 'PDF original'
      },
      about: {
        title: 'À propos',
        intro: 'En troisième année de BUT Réseaux & Télécoms à La Réunion, parcours cybersécurité.',
        cvTitle: 'Mon CV',
        downloadCV: 'Télécharger le PDF',
        viewCV: 'Le lire en ligne',
        educationTitle: 'Formation',
        educationDegree: 'BUT Réseaux & Télécommunications',
        educationDescription: 'IUT de La Réunion, de 2024 à 2027. En 3e année : parcours cybersécurité et administration réseau.',
        experienceTitle: 'Expérience',
        internshipTitle: 'Stage en informatique, ESIROI',
        internshipDescription: 'Stage de 2e année de BUT - Infrastructure informatique de l\'école d\'ingénieurs de l\'Université de La Réunion',
        expertiseTitle: 'Ce que je fais',
        networkTitle: 'Réseaux',
        networkDescription: 'Configuration et administration de réseaux d\'entreprise, VLAN, routage dynamique et statique',
        systemsTitle: 'Systèmes',
        systemsDescription: 'Administration Linux/Windows Server, virtualisation, conteneurisation',
        cybersecurityTitle: 'Cybersécurité',
        cybersecurityDescription: 'Analyse de vulnérabilités, hardening système, sensibilisation aux bonnes pratiques'
      },
      // Contact page
      contact: {
        title: 'Contact',
        subtitle: 'Un stage, un projet, une question ?',
        email: 'Email',
        github: 'GitHub',
        linkedin: 'LinkedIn',
        location: 'Localisation',
        collabTitle: 'Écrivez-moi',
        collabText: 'Je cherche mon stage de fin d’études en cybersécurité ou en réseaux, à La Réunion, dès avril 2027.',
        collabButton: 'Envoyer un message',
        copy: 'Copier l\'adresse',
        copied: 'Adresse copiée',
        stackEmail: 'E-mail',
        cvValue: 'version web imprimable + PDF',
        orDirect: 'Ou écrivez-moi directement',
        form: {
          name: 'Nom',
          email: 'E-mail',
          message: 'Message',
          namePh: 'Votre nom',
          emailPh: 'vous@email.com',
          messagePh: "Parlez-moi de votre projet, d'un stage, d'une question…",
          send: 'Envoyer le message',
          sending: 'Envoi…',
          sentTitle: 'Message envoyé',
          sentText: 'Merci ! Je vous réponds dès que possible.',
          again: 'Envoyer un autre message',
          error: "Le message n'a pas pu être envoyé.",
          errorText: "L'envoi a échoué. Vous pouvez m'écrire directement :",
          privacy: 'Votre message est transmis par FormSubmit et arrive directement dans ma boîte mail.'
        }
      },
      // Games page
      games: {
        title: 'Mini-jeux',
        subtitle: 'Quelques mini-jeux faits pour ce portfolio, à lancer depuis cette page.',
        play: 'Jouer',
        list: {
          dino: { name: 'Dino Runner', text: 'Évitez les obstacles et battez votre record.' },
          flappy: { name: 'Flappy Bird', text: 'Passez entre les tuyaux : un clic, un battement d\'ailes.' },
          snake: { name: 'Snake', text: 'Mangez, grandissez, sans vous mordre la queue.' },
          'guess-building': { name: 'Quel est ce bâtiment ?', text: 'Reconnaissez 39 bâtiments célèbres du monde entier.' },
          'tower-crane': { name: 'Défi de la grue', text: 'Montez la tour la plus haute possible, étage par étage, sans en faire tomber trois.' },
          'event-horizon': { name: 'Event Horizon', text: 'Exploration spatiale en 3D. Seul à bord d\'AETHER-01, remontez un signal de détresse jusqu\'au trou noir NEMESIS-01.' }
        },
        soon: 'Bientôt',
        back: 'Retour aux jeux'
      },
      notFound: {
        title: 'Page introuvable',
        text: 'Ce signal ne mène nulle part. La page demandée n\'existe pas.',
        back: 'Retour à l\'accueil'
      }
    }
  },
  en: {
    translation: {
      // Navigation
      nav: {
        home: 'Home',
        projects: 'Projects',
        about: 'About',
        contact: 'Contact',
        chatbot: 'Jarvis',
        games: 'Games'
      },
      ui: {
        menu: 'Menu',
        close: 'Close',
        language: 'Language',
        theme: 'Toggle theme',
        games: 'Mini games',
        scroll: 'Scroll',
        backTop: 'Back to top',
        bustHint: 'Hold and drag the bust: it turns and changes style',
        rights: 'All rights reserved.',
        legal: 'Legal notice',
        localTime: 'Local time',
        session: 'Session',
        explore: 'Explore',
        soundOn: 'Turn music on',
        soundOff: 'Mute music',
        read: 'Read',
        footerTitle: 'Let\'s build something',
        footerAccent: 'together',
        homeBeacon: 'La Réunion · home base',
        introStart: 'Click to begin',
        introSkip: 'Skip',
        mainNav: 'Main navigation',
        homeLink: 'Florian GIRARDOT LAHOGUE, home'
      },
      chatbot: {
        intro: 'I am Jarvis. I know Florian’s journey, projects and skills: ask me a question.',
        s1: 'What internship is he looking for?', s2: 'What is his most accomplished project?', s3: 'Why cybersecurity?', s4: 'What did he do during his internship?',
        you: 'You',
        st: { idle: 'Florian’s assistant', listening: 'is listening…', reading: 'is reading you…', thinking: 'is thinking…', speaking: 'is answering…' },
        micShort: 'Mic', voiceShort: 'Voice', transcript: 'Transcript', lastOnly: 'Last exchange',
        ivEyebrow: 'Jarvis · interview', ivTitle: 'Ask your questions.', also: 'Also',
        seeProject: 'See the project', writeTo: 'Write to Florian', seeCv: 'See the CV',
        placeholder: 'Type your message...',
        send: 'Send',
        tooMany: 'Too many requests, please try again shortly.',
        noCredits: 'AI credits exhausted.',
        voice: 'Spoken replies',
        mic: 'Talk to Jarvis',
        micStop: 'Finish and send',
        voiceHint: 'Touch the bust to talk to him',
        listening: 'Listening…',
        micDenied: 'Microphone blocked: allow it in your browser to talk to Jarvis.',
        micError: 'Speech recognition is not responding. Try again or type your question.'
      },
      // Home page
      home: {
        manifesto: 'Understanding how everything *works*, so I know how to *protect* it.',
        manifestoLabel: 'BUT R&T · Cyber · since {{year}}',
        role: 'Third-year student in Networks & Telecommunications',
        bio: 'Computer science, development and cybersecurity enthusiast.',
        location: 'La Réunion, France',
        cta: 'Discover my projects',
        works: {
          title: 'My projects', all: 'All projects', lede: '{{count}} projects, from networks to video games.', see: 'View project',
          more: 'and {{count}} more projects', allCount: 'All {{count}} projects, in detail', scroll: 'Scroll',
        },
        skillsHeading: 'My skills',
        skillsProject: 'Project',
        skillsTitle: 'Technical Skills',
        softSkillsTitle: 'Soft Skills',
        skillsLede: 'From the strongest to the newest. Hover or tap a skill to see what I do with it.',
        expertise: {
          label: 'Expertise',
          names: { network: 'Networks', systems: 'Systems', security: 'Cybersecurity', virtualization: 'Virtualization', dev: 'Development' },
          tags: {
            network: 'Routing · Switching · VLAN · OSPF · GNS3',
            systems: 'Linux · Debian · Windows Server · System administration · DNS · DHCP',
            security: 'Network security · Hardened configuration · pfSense · Suricata · Wireshark · Nmap · Wazuh · EBIOS RM',
            virtualization: 'VirtualBox · GNS3 · Virtualized environments',
            dev: 'JavaScript · TypeScript · PHP · SQL',
          },
          dev: 'Websites and apps: this portfolio in React and Three.js, dynamic pages and their databases.',
          soft: 'Day to day',
        },
        skillDetail: {
          network: 'Designing, configuring and troubleshooting networks (routing, VLANs, services), prototyped in GNS3 before building them.',
          systems: 'Installing and running Linux and Windows servers: services, accounts, permissions, backups.',
          security: 'Risk analysis (EBIOS RM), running a SOC with Wazuh, firewalls, and penetration testing in the lab.',
          virtualization: 'Building complete labs with virtual machines and containers, to test without breaking anything.',
          web: 'Websites and apps: this portfolio (React, Three.js), desktop applications.',
          backend: 'Server-side web basics: dynamic pages and relational databases.',
          leadership: 'Taking the lead on a group project when needed: splitting the work, keeping the course.',
          communication: 'Presenting a project, writing clear documentation, explaining a technical solution simply.',
          teamwork: 'Group projects at university: getting organised, sharing tasks and delivering together.',
          discipline: 'Meeting deadlines and keeping quality up, even on long projects.',
          critical: 'Questioning a solution, checking sources, looking for the flaw.',
          adaptability: 'Moving from one field to another: networks, security, development, video games.',
        },
        creation: {
          label: 'My journey, then my projects',
        },
        toolsTitle: 'My tools',
        toolsHint: 'Click a tool to see what I use it for.',
        allTools: 'All',
        station: {
          title: 'My tools',
          subtitle: '{{count}} tools. One station.',
          scroll: 'Scroll to explore',
          label: '3D space station: each module holds one family of tools',
          approach: 'Orbital approach',
          overview: 'Station overview',
          final: 'Final view',
          summary: '{{count}} tools',
          prev: 'Previous stop',
          next: 'Next stop',
          pause: 'Pause the animations',
          play: 'Resume the animations',
          skip: 'Skip the tour',
          loading: 'Reaching orbit…',
          tools_one: '{{count}} tool',
          tools_other: '{{count}} tools',
          progress: 'Tour progress',
          open: 'Open the card',
          modules: {
            security: 'Security Lab', network: 'Network Hub', telecom: 'Telecommunications Array',
            datacenter: 'Data Center', archive: 'Technical Archive', virtualization: 'Virtualization Module',
            development: 'Development Lab', gamedev: 'Game Dev Hangar', engineering: 'Engineering Module'
          },
          short: {
            security: 'Security', network: 'Network', telecom: 'Telecom', datacenter: 'Data', archive: 'Archive',
            virtualization: 'Virtualization', development: 'Development', gamedev: 'Game dev', engineering: 'Engineering'
          }
        },
        levels: { maitrise: 'Mastered', avance: 'Advanced', base: 'Basic', fragile: 'Fragile' },
        categories: {
          security: 'Cybersecurity', network: 'Network', gamedev: 'Game Dev', virtualization: 'Virtualization',
          development: 'Development', server: 'Servers', telecom: 'Telecom', hardware: 'Hardware', os: 'OS', tools: 'Tools'
        }
      },
      // Projects page
      projects: {
        title: 'My Projects',
        completed: 'Completed',
        inProgress: 'In Progress',
        viewProject: 'View project',
        count: 'projects',
        adminMode: 'Admin mode',
        addProject: 'Add a project',
        logout: 'Log out',
        viewSlides: 'View presentation',
        deleteTitle: 'Delete this project?',
        deleteText: 'This action cannot be undone.',
        cancel: 'Cancel',
        delete: 'Delete',
        // Titres de projets traduits
        projectTitles: {
          'the-forgotten-survival-horror': 'The Forgotten - Survival Horror',
          'hygiene-cybersecurite': 'IT Hygiene and Cybersecurity',
          'pilotage-led-raspberry': 'LED Control with Raspberry Pi',
          'analyse-transmission-wifi': 'WiFi Transmission Analysis',
          'mesure-signal': 'Signal Measurement and Characterization',
          'projet-integratif-gns3': 'Integrative Project: Centralized Topology + Branch (GNS3)',
          'site-suivi-commande': 'Order Tracking Website Creation'
        },
        // Descriptions de projets traduites
        projectDescriptions: {
          'the-forgotten-survival-horror': 'Survival horror game development in Unreal Engine 5 - Exploration, survival and oppressive atmosphere in a foggy forest',
          'hygiene-cybersecurite': 'Learning security best practices (passwords, antivirus, firewall, etc.)',
          'pilotage-led-raspberry': 'Remote LED control via web server on Raspberry Pi',
          'analyse-transmission-wifi': 'WiFi signal strength study with WiFi Analyzer and results documentation',
          'mesure-signal': 'Physical signal analysis with oscilloscope, frequency and amplitude calculation',
          'projet-integratif-gns3': 'GNS3 network simulating a main site and an interconnected branch',
          'site-suivi-commande': 'Web app development for order management and tracking, sorted by status, type and supplier'
        }
      },
      legal: {
        title: 'Legal notice',
        updated: 'Last updated: {{date}}.',
        reset: 'Reset my presentation choices',
        resetDone: 'Choices reset ✓'
      },
      gallery: {
        back: 'Back to projects',
        admin: 'Admin',
        edit: 'Edit content',
        cancel: 'Cancel',
        logout: 'Log out',
        details: 'Project details',
        reflection: 'Looking back',
        plan: 'Project action plan',
        images: 'Project images',
        files: 'Project files',
        slides: 'Open the presentation',
        soon: 'Image coming soon',
        about: 'About',
        presentation: 'Presentation',
        video: 'Video',
        status: 'Status',
        done: 'Completed',
        ongoing: 'In progress',
        field: 'Field',
        format: 'Format',
        sections_one: '{{count}} section',
        sections_other: '{{count}} sections',
        shots_one: '{{count}} image',
        shots_other: '{{count}} images',
        next: 'Next project',
        prev: 'Previous project',
        download: 'Download',
        embedFrom: '{{host}} presentation',
        embedLoad: 'Load the presentation',
        embedNote: 'It is hosted by {{host}}, which may set its own cookies once loaded.',
        embedMore: 'Learn more',
        empty: 'No content available for this project.',
        notFound: 'Project not found'
      },
      // About page
      cv: {
        print: 'Print / save as PDF',
        pdf: 'Original PDF'
      },
      about: {
        title: 'About',
        intro: 'Third-year Networks & Telecoms student in La Réunion, on the cybersecurity track.',
        cvTitle: 'My Resume',
        downloadCV: 'Download the PDF',
        viewCV: 'Read it online',
        educationTitle: 'Education',
        educationDegree: 'B.Tech Networks & Telecommunications',
        educationDescription: 'IUT de La Réunion, 2024 to 2027. Year 3: cybersecurity and network administration track.',
        experienceTitle: 'Experience',
        internshipTitle: 'IT internship, ESIROI',
        internshipDescription: 'Second-year B.Tech internship - IT infrastructure of the engineering school of the University of La Réunion',
        expertiseTitle: 'What I do',
        networkTitle: 'Networks',
        networkDescription: 'Enterprise network configuration and administration, VLAN, dynamic and static routing',
        systemsTitle: 'Systems',
        systemsDescription: 'Linux/Windows Server administration, virtualization, containerization',
        cybersecurityTitle: 'Cybersecurity',
        cybersecurityDescription: 'Vulnerability analysis, system hardening, best practices awareness'
      },
      // Contact page
      contact: {
        title: 'Contact',
        subtitle: 'An internship, a project, a question?',
        email: 'Email',
        github: 'GitHub',
        linkedin: 'LinkedIn',
        location: 'Location',
        collabTitle: 'Write to me',
        collabText: 'I am looking for my final internship in cybersecurity or networking, in La Réunion, from April 2027.',
        collabButton: 'Send a message',
        copy: 'Copy address',
        copied: 'Address copied',
        stackEmail: 'Email',
        cvValue: 'printable web version + PDF',
        orDirect: 'Or write to me directly',
        form: {
          name: 'Name',
          email: 'Email',
          message: 'Message',
          namePh: 'Your name',
          emailPh: 'you@email.com',
          messagePh: 'Tell me about your project, an internship, a question…',
          send: 'Send message',
          sending: 'Sending…',
          sentTitle: 'Message sent',
          sentText: 'Thanks! I will get back to you as soon as possible.',
          again: 'Send another message',
          error: 'The message could not be sent.',
          errorText: 'Sending failed. You can email me directly:',
          privacy: 'Your message is delivered by FormSubmit straight to my inbox.'
        }
      },
      games: {
        title: 'Mini Games',
        subtitle: 'A few mini games made for this portfolio, ready to play from this page.',
        play: 'Play',
        list: {
          dino: { name: 'Dino Runner', text: 'Dodge the obstacles and beat your high score.' },
          flappy: { name: 'Flappy Bird', text: 'Fly between the pipes: one click, one flap.' },
          snake: { name: 'Snake', text: 'Eat, grow, and don\'t bite your own tail.' },
          'guess-building': { name: 'Guess the Building', text: 'Recognise 39 famous buildings from around the world.' },
          'tower-crane': { name: 'Tower Crane Challenge', text: 'Build the tallest tower you can, floor by floor, without dropping three.' },
          'event-horizon': { name: 'Event Horizon', text: '3D space exploration. Alone aboard AETHER-01, track a distress signal to the NEMESIS-01 black hole.' }
        },
        soon: 'Soon',
        back: 'Back to games'
      },
      notFound: {
        title: 'Page not found',
        text: 'This signal leads nowhere. The page you asked for does not exist.',
        back: 'Back to home'
      }
    }
  }
};

// Langue choisie par le visiteur (localStorage), sinon le français
function savedLanguage() {
  try {
    const lng = localStorage.getItem('florian-lang');
    if (lng === 'fr' || lng === 'en') return lng;
  } catch { /* stockage indisponible */ }
  return 'fr';
}

i18n.on('languageChanged', (lng) => {
  try { localStorage.setItem('florian-lang', lng); } catch { /* stockage indisponible */ }
  document.documentElement.lang = lng;
  // Titre de l'onglet dans la langue du site (la page CV pose le sien)
  if (!window.location.pathname.startsWith('/cv')) {
    document.title = lng === 'en'
      ? 'Florian GIRARDOT LAHOGUE · Networks, cybersecurity and video games portfolio'
      : 'Florian GIRARDOT LAHOGUE · Portfolio réseaux, cybersécurité et jeux vidéo';
  }
});

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: savedLanguage(),
    fallbackLng: 'fr',
    interpolation: {
      escapeValue: false
    }
  });

export default i18n;
