"use client";
import { ProjectType } from "@/types/portfolio";
import { useLanguage } from "@/providers/LanguageProvider";
import { useMountedReducedMotion } from "@/hooks/useMountedReducedMotion";

interface TechMarqueeProps {
  projects: ProjectType[];
}

const FALLBACK_TECH = [
  "TypeScript",
  "React",
  "Next.js",
  "Node.js",
  "NestJS",
  "Spring Boot",
  "Cloudflare Workers",
  "MongoDB",
  "AWS",
  "Azure",
];

export const TechMarquee = ({ projects }: TechMarqueeProps) => {
  const { t } = useLanguage();
  const reduce = useMountedReducedMotion();

  const derived = Array.from(
    new Set(
      (projects || []).flatMap((p) => [
        ...((p.tools || []).map((tool) => tool?.name) ?? []),
        ...(p.technologies || []),
      ])
    )
  ).filter(Boolean) as string[];

  const items = derived.length >= 6 ? derived : FALLBACK_TECH;

  const renderGroup = (hidden: boolean) => (
    <div className="flex items-center gap-8" aria-hidden={hidden || undefined}>
      {items.map((tech, i) => (
        <div key={`${tech}-${i}`} className="flex items-center gap-8">
          <span className="font-display text-lg font-semibold tracking-tight text-foreground/80 transition-colors hover:text-foreground sm:text-xl">
            {tech}
          </span>
          <span aria-hidden className="h-1 w-1 shrink-0 rounded-full bg-border" />
        </div>
      ))}
    </div>
  );

  return (
    <section className="relative z-10 border-y border-border py-7">
      <p className="sr-only">{t.home.techTitle}</p>
      <div className="marquee-mask overflow-hidden">
        <div className={`${reduce ? "" : "animate-marquee pause-hover"} flex w-max items-center gap-8`}>
          {renderGroup(false)}
          {renderGroup(true)}
        </div>
      </div>
    </section>
  );
};
