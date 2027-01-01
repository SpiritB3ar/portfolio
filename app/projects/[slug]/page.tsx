import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, Calendar, Folder } from "lucide-react";
import { format } from "date-fns";
import { es, enUS } from "date-fns/locale";
import { getHomeData, getProjectBySlug, getProjectNav } from "@/lib/data";
import { serverLang, serverT } from "@/lib/i18n/server-i18n";
import { ProjectActions } from "@/components/projects/ProjectActions";

const SITE_URL = "https://dranzr.com";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = await getProjectBySlug(slug).catch(() => null);
  if (!project) return { title: "dranzr" };

  const cover = project.cover || project.coverImage || undefined;
  const description = project.description ?? undefined;

  return {
    title: project.title,
    description,
    alternates: { canonical: `/projects/${project.slug}` },
    openGraph: {
      type: "article",
      title: project.title,
      description,
      url: `${SITE_URL}/projects/${project.slug}`,
      images: cover ? [{ url: cover, width: 1200, height: 630, alt: project.title }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: project.title,
      description,
      images: cover ? [cover] : undefined,
    },
  };
}

/** Prose written in the admin UI: paragraphs split by a blank line. */
const toParagraphs = (content: string) =>
  content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

export default async function ProjectDetail({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [project, nav, home, t, lang] = await Promise.all([
    getProjectBySlug(slug),
    getProjectNav(slug),
    getHomeData().catch(() => null),
    serverT(),
    serverLang(),
  ]);
  if (!project) notFound();

  const cover = project.cover || project.coverImage || "";
  const publishDate = project.publishedAt
    ? format(new Date(project.publishedAt), "MMMM yyyy", {
        locale: lang === "es" ? es : enUS,
      })
    : null;

  const techs = Array.from(
    new Set(
      [
        ...(project.tools || []).map((tool) => tool?.name),
        ...(project.technologies || []),
      ].filter(Boolean) as string[]
    )
  );

  const paragraphs = toParagraphs(project.content ?? "");
  const metrics = (project.metrics ?? []).slice(0, 4);
  const metricsGridClass =
    metrics.length === 1
      ? "grid-cols-1"
      : metrics.length === 2
        ? "grid-cols-2"
        : metrics.length === 3
          ? "grid-cols-1 sm:grid-cols-3"
          : "grid-cols-2 md:grid-cols-4";

  return (
    <article className="relative z-10 space-y-12 pb-20 pt-10 md:space-y-16 md:pt-14">
      {/* ── Breadcrumb ── */}
      <nav aria-label={t.projects.detailBack} className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/projects"
          className="focus-ring group inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[0.15em] text-brand-medium transition-colors hover:text-brand-dark dark:text-brand-green dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
          <span>{t.projects.detailBack}</span>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {project.category && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <Folder className="h-3 w-3" />
              {project.category}
            </span>
          )}
          {publishDate && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-[10px] font-medium text-muted-foreground">
              <Calendar className="h-3 w-3" />
              {publishDate}
            </span>
          )}
        </div>
      </nav>

      {/* ── Header ── */}
      <header className="space-y-5">
        <h1 className="font-poiret text-4xl font-bold leading-[0.95] tracking-tight text-foreground md:text-6xl">
          {project.title}
        </h1>
        {project.description && (
          <p className="max-w-3xl text-lg leading-relaxed text-muted-foreground md:text-xl">
            {project.description}
          </p>
        )}
      </header>

      {/* ── Cover ── */}
      {cover && (
        <div className="relative aspect-[16/9] overflow-hidden rounded-2xl border border-border bg-muted">
          <Image
            src={cover}
            alt={project.title}
            fill
            sizes="(max-width: 768px) 100vw, 1100px"
            className="object-cover"
            preload
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#03100E]/60 via-transparent to-transparent" />
        </div>
      )}

      {/* ── Key metrics ── */}
      {metrics.length > 0 && (
        <section aria-label={t.projects.metricsTitle}>
          <div className={`grid gap-y-8 md:divide-x md:divide-border ${metricsGridClass}`}>
            {metrics.map((metric) => (
              <div key={metric.id} className="px-2 text-center md:px-6">
                <p className="text-2xl font-bold text-foreground sm:text-3xl">{metric.value}</p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  {metric.label}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Write-up ── */}
      <section className="max-w-3xl space-y-5">
        {paragraphs.length > 0 ? (
          paragraphs.map((paragraph, i) => (
            <p key={i} className="whitespace-pre-line text-base leading-relaxed text-foreground/90 md:text-lg">
              {paragraph}
            </p>
          ))
        ) : (
          <p className="text-base italic leading-relaxed text-muted-foreground">
            {t.projects.emptyContent}
          </p>
        )}
      </section>

      {/* ── Stack ── */}
      {techs.length > 0 && (
        <section className="max-w-3xl space-y-3">
          <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {t.projects.technologies}
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {techs.map((tech, i) => (
              <span
                key={`${tech}-${i}`}
                className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground"
              >
                {tech}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* ── Actions ── */}
      <ProjectActions githubUrl={project.githubUrl} liveUrl={project.liveUrl} cvFile={home?.cvFile} />

      {/* ── Prev / next ── */}
      {(nav.prev || nav.next) && (
        <nav aria-label="Project navigation" className="flex items-center justify-between gap-4 border-t border-border pt-8">
          {nav.prev ? (
            <Link
              href={`/projects/${nav.prev.slug}`}
              className="focus-ring group flex max-w-[48%] min-w-0 items-center gap-3"
            >
              <ArrowLeft className="h-4 w-4 shrink-0 text-brand-medium transition-transform group-hover:-translate-x-1 dark:text-brand-green" />
              <span className="min-w-0">
                <span className="block font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  {t.projects.prev}
                </span>
                <span className="block truncate text-sm font-semibold text-foreground">{nav.prev.title}</span>
              </span>
            </Link>
          ) : (
            <span />
          )}
          {nav.next && (
            <Link
              href={`/projects/${nav.next.slug}`}
              className="focus-ring group flex max-w-[48%] min-w-0 items-center gap-3 text-right"
            >
              <span className="min-w-0">
                <span className="block font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                  {t.projects.next}
                </span>
                <span className="block truncate text-sm font-semibold text-foreground">{nav.next.title}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-brand-medium transition-transform group-hover:translate-x-1 dark:text-brand-green" />
            </Link>
          )}
        </nav>
      )}
    </article>
  );
}
