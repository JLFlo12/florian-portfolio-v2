
import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, Lock, LogOut, Pencil } from 'lucide-react';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { useDynamicProjects, useCreateProject, useUpdateProject, useDeleteProject, DynamicProject } from '@/hooks/useDynamicProjects';
import AdminLoginDialog from '@/components/admin/AdminLoginDialog';
import ProjectFormDialog from '@/components/admin/ProjectFormDialog';
import SectionHeading from '@/components/SectionHeading';
import { useReveal } from '@/lib/motion';
import { thumbSmall, thumbSrcSet } from '@/data/thumbnails';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const Projects = () => {
  const { t, i18n } = useTranslation();
  const { isAdmin, adminPassword, entry, login, logout } = useAdminAuth();
  const { data: dynamicProjects = [], isLoading } = useDynamicProjects();
  const createProject = useCreateProject(adminPassword);
  const updateProject = useUpdateProject(adminPassword);
  const deleteProject = useDeleteProject(adminPassword);

  const [showLoginDialog, setShowLoginDialog] = useState(false);
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [editingProject, setEditingProject] = useState<DynamicProject | null>(null);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);

  const page = useRef<HTMLDivElement>(null);
  useReveal(page, [dynamicProjects.length, isAdmin]);

  const inProgressProjects = dynamicProjects.filter(p => p.status === 'inProgress');
  const completedProjects = dynamicProjects.filter(p => p.status === 'completed');
  const description = (p: DynamicProject) => (i18n.language === 'en' && p.description_en ? p.description_en : p.description_fr);
  const cover = (p: DynamicProject) => p.tags[0] ?? p.title.split(' ')[0];

  /* ——— Carte projet : éditoriale, sans boîte ni pastilles (le statut est donné par le groupe) ———
     L'image, puis le titre, une phrase, les outils en texte, et la présentation s'il y en a une. Au survol : l'image
     s'approche lentement, le titre se souligne de gauche à droite. Toute la carte mène au projet. */
  const ProjectCard = ({ project, number }: { project: DynamicProject; number: number }) => (
    <article className="pcard group">
      <div className="pcard__media">
        {project.thumbnail_url ? (
          <img
            src={thumbSmall(project.thumbnail_url) ?? undefined}
            srcSet={thumbSrcSet(project.thumbnail_url)}
            sizes="(min-width: 768px) 50vw, 100vw"
            alt=""
            // Les deux premières cartes sont visibles tout de suite : chargées en priorité
            loading={number <= 2 ? 'eager' : 'lazy'}
            {...{ fetchpriority: number <= 2 ? 'high' : 'auto' } as Record<string, string>}
            decoding="async"
          />
        ) : (
          // sans image : le premier outil en grandes lettres, taillé sur la largeur de la carte
          <div className="pcard__type [container-type:inline-size]">
            <span style={{ fontSize: `min(3.6rem, calc((100cqw - 3rem) / ${(cover(project).length * 0.95).toFixed(2)}))` }}>{cover(project)}</span>
          </div>
        )}
      </div>

      <h3 className="pcard__title">
        {/* Lien étendu : toute la carte est cliquable */}
        <Link to={`/projects/dynamic-${project.id}`} className="pcard__link">
          <span>{project.title}</span>
        </Link>
      </h3>
      <p className="pcard__text">{description(project)}</p>
      <p className="pcard__tags">{project.tags.join(' / ')}</p>
      {project.slideshow_url && (
        <a href={project.slideshow_url} target="_blank" rel="noopener noreferrer" className="pcard__slides">
          {t('projects.viewSlides')} ↗
        </a>
      )}

      {isAdmin && (
        <div className="absolute right-3 top-3 z-[3] flex gap-1">
          <Button size="icon" variant="secondary" className="h-8 w-8" aria-label="Modifier" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditingProject(project); setShowFormDialog(true); }}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button size="icon" variant="destructive" className="h-8 w-8" aria-label="Supprimer" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDeletingProjectId(project.id); }}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      )}
    </article>
  );

  const handleCreateOrUpdate = async (data: Partial<DynamicProject>) => {
    if (editingProject) {
      await updateProject.mutateAsync({ ...data, id: editingProject.id } as any);
    } else {
      await createProject.mutateAsync(data);
    }
    setShowFormDialog(false);
    setEditingProject(null);
  };

  const handleDelete = async () => {
    if (deletingProjectId) {
      await deleteProject.mutateAsync(deletingProjectId);
      setDeletingProjectId(null);
    }
  };

  const Group = ({ title, list, offset }: { title: string; list: DynamicProject[]; offset: number }) => (
    <section className="container-x pt-16 lg:pt-24">
      <div className="mb-10 flex flex-wrap items-baseline justify-between gap-4 border-b border-border pb-5" data-reveal>
        <h2 className="font-display text-[clamp(1.8rem,4vw,3.2rem)] font-extrabold uppercase leading-none tracking-tight [font-stretch:118%]">{title}</h2>
        <span className="label-mono">{list.length} {t('projects.count')}</span>
      </div>
      <div className="grid gap-x-8 gap-y-16 md:grid-cols-2" data-stagger>
        {list.map((project, i) => <ProjectCard key={project.id} project={project} number={offset + i + 1} />)}
      </div>
    </section>
  );

  return (
    <div ref={page} className="pb-24 pt-[calc(var(--nav-h)+56px)]">
      <div className="container-x">
        <SectionHeading
          as="h1"
          index="//"
          label="projects"
          title={t('projects.title')}
        >
          {/* Contrôles administrateur : cachés aux visiteurs (entrée par /projects?admin) */}
          {entry && <div className="mt-5 flex flex-wrap gap-3">
            {!isAdmin ? (
              <Button variant="outline" size="sm" onClick={() => setShowLoginDialog(true)} className="gap-2 rounded-full">
                <Lock className="h-4 w-4" /> {t('projects.adminMode')}
              </Button>
            ) : (
              <>
                <Button size="sm" onClick={() => { setEditingProject(null); setShowFormDialog(true); }} className="gap-2 rounded-full">
                  <Plus className="h-4 w-4" /> {t('projects.addProject')}
                </Button>
                <Button variant="outline" size="sm" onClick={logout} className="gap-2 rounded-full">
                  <LogOut className="h-4 w-4" /> {t('projects.logout')}
                </Button>
              </>
            )}
          </div>}
        </SectionHeading>
      </div>

      {isLoading && (
        <div className="container-x mt-16 grid gap-5 md:grid-cols-2">
          {[0, 1].map((i) => <div key={i} className="aspect-[16/10] animate-pulse rounded-[6px] bg-foreground/[.04]" />)}
        </div>
      )}

      {inProgressProjects.length > 0 && <Group title={t('projects.inProgress')} list={inProgressProjects} offset={0} />}
      {completedProjects.length > 0 && <Group title={t('projects.completed')} list={completedProjects} offset={inProgressProjects.length} />}

      {/* Dialogs */}
      <AdminLoginDialog open={showLoginDialog} onOpenChange={setShowLoginDialog} onLogin={login} />
      <ProjectFormDialog
        open={showFormDialog}
        onOpenChange={(open) => { setShowFormDialog(open); if (!open) setEditingProject(null); }}
        onSubmit={handleCreateOrUpdate}
        project={editingProject}
        loading={createProject.isPending || updateProject.isPending}
      />
      <AlertDialog open={!!deletingProjectId} onOpenChange={(open) => { if (!open) setDeletingProjectId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('projects.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('projects.deleteText')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('projects.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>{t('projects.delete')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Projects;
