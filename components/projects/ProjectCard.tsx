"use client";
import { useState } from "react";
import { Code2, X, Calendar, Folder } from "lucide-react";
import { GithubIcon } from "@/components/layout/BrandIcons";
import { ProjectType } from "@/types/portfolio";
import { motion, AnimatePresence } from "framer-motion";
import { useMountedReducedMotion } from "@/hooks/useMountedReducedMotion";
import Link from "next/link";
import { useLanguage } from "@/providers/LanguageProvider";
import { format } from "date-fns";
import { es, enUS } from "date-fns/locale";
import { ProjectCover } from "./ProjectCover";

const ProjectCard = ({
    project,
    isNew = false,
    featured = false,
}: {
    project: ProjectType;
    index?: number;
    isNew?: boolean;
    featured?: boolean;
}) => {
    const [showTool, setShowTool] = useState(false);
    const { lang, t } = useLanguage();
    const reduce = useMountedReducedMotion();

    const cover = project.cover || project.coverImage || "";
    const description = project.about || project.description || "";
    const detailHref = `/projects/${project.slug}`;
    const allTechs = Array.from(
        new Set(
            [
                ...((project.tools || []).map((tool) => tool?.name) ?? []),
                ...(project.technologies || []),
            ].filter(Boolean) as string[]
        )
    );

    const publishDate = project.publishedAt
        ? format(new Date(project.publishedAt), "MMM yyyy", {
              locale: lang === "es" ? es : enUS,
          })
        : null;

    return (
        <article
            className={`group relative overflow-hidden rounded-2xl border border-border bg-card transition-colors duration-200 hover:border-brand-green/50 ${
                featured ? "md:grid md:grid-cols-12" : "flex flex-col"
            }`}
        >
            {/* Cover */}
            <div
                className={`relative overflow-hidden bg-muted ${
                    featured
                        ? "aspect-[16/10] md:col-span-7 md:aspect-auto md:min-h-[320px]"
                        : "aspect-[16/10]"
                }`}
            >
                <ProjectCover
                    src={cover}
                    title={project.title}
                    category={project.category}
                    tags={allTechs}
                    preload={featured}
                    sizes="(max-width: 768px) 100vw, 50vw"
                    imageClassName="transition-transform duration-500 group-hover:scale-[1.03]"
                />

                {/* Clickable cover → detail page (decorative duplicate of title link) */}
                <Link
                    href={detailHref}
                    tabIndex={-1}
                    aria-hidden="true"
                    className="absolute inset-0 z-10"
                />

                {/* Top badges */}
                <div className="pointer-events-none absolute left-4 top-4 z-10 flex flex-wrap items-center gap-1.5">
                    {isNew && (
                        <span className="inline-flex items-center rounded-md bg-brand-green px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white dark:text-background">
                            {t.projects.newBadge}
                        </span>
                    )}
                    {cover && project.category && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-black/65 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                            <Folder className="h-3 w-3" />
                            {project.category}
                        </span>
                    )}
                    {publishDate && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-black/65 px-2.5 py-0.5 font-mono text-[10px] text-white/90">
                            <Calendar className="h-3 w-3" />
                            {publishDate}
                        </span>
                    )}
                </div>

                {/* Tech overlay toggle */}
                {allTechs.length > 0 && (
                    <button
                        type="button"
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setShowTool((prev) => !prev);
                        }}
                        aria-expanded={showTool}
                        aria-label={t.projects.technologies}
                        className="focus-ring pressable absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 bg-black/60 text-white transition-colors hover:border-brand-green hover:bg-brand-green hover:text-white dark:hover:text-background active:scale-90"
                    >
                        <Code2 className="h-4 w-4" />
                    </button>
                )}
            </div>

            {/* Body */}
            <div
                className={
                    featured
                        ? "flex flex-col justify-center p-6 sm:p-8 md:col-span-5"
                        : "flex flex-1 flex-col justify-between p-5 sm:p-6"
                }
            >
                <div>
                    <div className="mb-2.5 flex items-start justify-between gap-3">
                        <h3
                            className={`font-display font-bold leading-snug tracking-[-0.02em] text-foreground transition-colors group-hover:text-brand-medium dark:group-hover:text-brand-green ${
                                featured ? "text-2xl sm:text-3xl" : "text-xl"
                            }`}
                        >
                            <Link href={detailHref} className="focus-ring rounded">
                                {project.title}
                            </Link>
                        </h3>
                        {project.githubUrl && (
                            <a
                                href={project.githubUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="focus-ring pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-brand-green hover:text-brand-medium dark:hover:text-brand-green active:scale-90"
                                aria-label="GitHub"
                            >
                                <GithubIcon className="h-4 w-4" />
                            </a>
                        )}
                    </div>

                    {description && (
                        <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
                            {description}
                        </p>
                    )}
                </div>

                {allTechs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                        {allTechs.slice(0, 5).map((tech) => (
                            <span
                                key={tech}
                                className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                            >
                                {tech}
                            </span>
                        ))}
                        {allTechs.length > 5 && (
                            <span className="rounded-md bg-brand-green/12 px-2 py-0.5 font-mono text-[10px] font-semibold text-brand-medium dark:text-brand-green">
                                +{allTechs.length - 5}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* Tech overlay */}
            <AnimatePresence>
                {showTool && (
                    <motion.div
                        initial={{ opacity: 0, y: "100%" }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: "100%" }}
                        transition={{ duration: reduce ? 0 : 0.25, ease: [0.21, 0.6, 0.35, 1] }}
                        className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-brand-dark p-6 text-white"
                    >
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setShowTool(false);
                            }}
                            aria-label={t.assistant.close}
                            className="focus-ring absolute right-4 top-4 rounded-lg p-2 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                        >
                            <X className="h-5 w-5" />
                        </button>

                        <h4 className="mb-5 font-display text-xl font-bold tracking-tight text-white">
                            {t.projects.technologies}
                        </h4>

                        <div className="flex max-w-md flex-wrap justify-center gap-2">
                            {allTechs.map((tech) => (
                                <span
                                    key={tech}
                                    className="rounded-md border border-white/25 bg-white/10 px-3 py-1.5 font-mono text-xs text-white"
                                >
                                    {tech}
                                </span>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </article>
    );
};

export default ProjectCard;
