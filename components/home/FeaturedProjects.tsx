"use client";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { ProjectType } from "@/types/portfolio";
import { useLanguage } from "@/providers/LanguageProvider";
import { ProjectCover } from "@/components/projects/ProjectCover";

interface FeaturedProjectsProps {
  projects: ProjectType[];
}

function projectTags(project: ProjectType, limit: number): string[] {
  return Array.from(
    new Set(
      [
        ...((project.tools || []).map((tool) => tool?.name) ?? []),
        ...(project.technologies || []),
      ].filter(Boolean) as string[]
    )
  ).slice(0, limit);
}

export const FeaturedProjects = ({ projects }: FeaturedProjectsProps) => {
  const { t } = useLanguage();
  const featuredProjects = (projects || []).slice(0, 3);

  if (featuredProjects.length === 0) return null;

  const [lead, ...secondary] = featuredProjects;
  const leadCover = lead.cover || lead.coverImage || "";
  const leadDesc = lead.about || lead.description || "";
  const leadTags = projectTags(lead, 5);

  return (
    <section id="featured" className="scroll-anchor relative z-10 py-16 md:py-24">
      {/* Header */}
      <div className="mb-10 flex items-end justify-between gap-6">
        <div>
          <h2 className="font-display text-3xl font-bold tracking-[-0.03em] text-foreground sm:text-4xl md:text-5xl">
            {t.home.selectedWork}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            {t.home.recentProjects}
          </p>
        </div>
        <Link
          href="/projects"
          className="focus-ring group inline-flex shrink-0 items-center gap-2 rounded-lg px-2 py-1 text-sm font-medium text-brand-medium transition-colors hover:text-brand-dark dark:text-brand-green dark:hover:text-foreground"
        >
          <span>{t.home.viewAll}</span>
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>

      {/* Asymmetric Editorial Layout: 1 flagship horizontal + 2 side-by-side */}
      <div className="space-y-6">
        {/* Flagship Lead Project */}
        <article>
          <Link
            href={`/projects/${lead.slug}`}
            className="focus-ring pressable group grid grid-cols-1 overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-brand-green/50 md:grid-cols-12 active:scale-[0.995]"
          >
            <div className="relative aspect-[16/10] md:col-span-7 md:aspect-auto md:min-h-[340px]">
              <ProjectCover
                src={leadCover}
                title={lead.title}
                category={lead.category}
                tags={leadTags}
                sizes="(max-width: 768px) 100vw, 60vw"
                imageClassName="transition-transform duration-500 group-hover:scale-[1.03]"
              />
            </div>

            <div className="flex flex-col justify-between p-6 sm:p-8 md:col-span-5">
              <div>
                {lead.category && (
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-medium dark:text-brand-green">
                    {lead.category}
                  </p>
                )}
                <h3 className="mt-2 font-display text-2xl font-bold leading-tight tracking-[-0.025em] text-foreground transition-colors group-hover:text-brand-medium dark:group-hover:text-brand-green sm:text-3xl">
                  {lead.title}
                </h3>
                {leadDesc && (
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                    {leadDesc}
                  </p>
                )}
              </div>

              <div className="mt-6 space-y-4">
                {leadTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {leadTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md border border-border bg-muted px-2.5 py-1 font-mono text-[11px] text-muted-foreground"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground transition-colors group-hover:text-brand-medium dark:group-hover:text-brand-green">
                  {t.common.viewProject}
                  <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </div>
            </div>
          </Link>
        </article>

        {/* Secondary Projects Pair */}
        {secondary.length > 0 && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {secondary.map((project, index) => {
              const cover = project.cover || project.coverImage || "";
              const description = project.about || project.description || "";
              const tags = projectTags(project, 4);

              return (
                <article key={project.id || index}>
                  <Link
                    href={`/projects/${project.slug}`}
                    className="focus-ring pressable group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-brand-green/50 active:scale-[0.995]"
                  >
                    <div className="relative aspect-[16/10] w-full">
                      <ProjectCover
                        src={cover}
                        title={project.title}
                        category={project.category}
                        tags={tags}
                        sizes="(max-width: 768px) 100vw, 50vw"
                        imageClassName="transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-6">
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-display text-xl font-bold leading-snug tracking-[-0.02em] text-foreground transition-colors group-hover:text-brand-medium dark:group-hover:text-brand-green sm:text-2xl">
                            {project.title}
                          </h3>
                          <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-medium dark:group-hover:text-brand-green" />
                        </div>
                        {description && (
                          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                            {description}
                          </p>
                        )}
                      </div>

                      {tags.length > 0 && (
                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
