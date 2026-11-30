/* Pages chargées à la demande (App.tsx s'en sert pour ses routes). */
export const pageLoaders = {
  projects: () => import('@/pages/Projects'),
  project: () => import('@/pages/ProjectGallery'),
  about: () => import('@/pages/About'),
  contact: () => import('@/pages/Contact'),
  cv: () => import('@/pages/Cv'),
  chatbot: () => import('@/pages/Chatbot'),
  games: () => import('@/pages/Games'),
  legal: () => import('@/pages/Legal'),
  notFound: () => import('@/pages/NotFound'),
};

