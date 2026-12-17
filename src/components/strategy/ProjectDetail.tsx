"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type { OkrOption, Project, ProjectOwner } from "@/lib/projects";
import { ProjectModal } from "@/components/projects/ProjectModal";
import { useProjectHandlers } from "@/components/projects/useProjectHandlers";

/**
 * Ficha de un proyecto abierta desde /estrategia sin salir de la página (Carlos 2026-12-17: antes
 * llevaba a /proyectos). Es la misma ficha y las mismas escrituras que en /proyectos. Al cerrarla se
 * refresca la página para que los OKR reflejen lo que se haya cambiado (estado, tareas, KR enlazados).
 */
export function ProjectDetail({
  projectId,
  projects: initialProjects,
  members,
  okrOptions,
  onClose,
}: {
  projectId: string;
  projects: Project[];
  members: ProjectOwner[];
  okrOptions: OkrOption[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState(initialProjects);
  // Tras un `router.refresh()` llegan proyectos nuevos del servidor: se resincroniza durante el render.
  const [seen, setSeen] = useState(initialProjects);
  if (seen !== initialProjects) {
    setSeen(initialProjects);
    setProjects(initialProjects);
  }

  const close = useCallback(() => {
    onClose();
    router.refresh();
  }, [onClose, router]);

  const { modalHandlers } = useProjectHandlers({ setProjects, members, onRemoved: close });

  const project = projects.find((p) => p.id === projectId);
  if (!project) return null;
  return (
    <ProjectModal
      key={project.id}
      project={project}
      members={members}
      okrOptions={okrOptions}
      handlers={modalHandlers}
      onClose={close}
    />
  );
}
