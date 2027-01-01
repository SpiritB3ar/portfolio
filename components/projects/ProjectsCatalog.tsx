"use client";

import { useMemo, useState } from "react";
import { ProjectType } from "@/types/portfolio";
import { useLanguage } from "@/providers/LanguageProvider";
import ProjectCard from "./ProjectCard";

interface ProjectsCatalogProps {
    projects: ProjectType[];
}

export function ProjectsCatalog({ projects }: ProjectsCatalogProps) {
    const { t } = useLanguage();
    const [selectedCategory, setSelectedCategory] = useState<string>("all");

    const categories = useMemo(() => {
        const counts = new Map<string, number>();
        for (const project of projects) {
            const cat = project.category?.trim();
            if (!cat) continue;
            counts.set(cat, (counts.get(cat) ?? 0) + 1);
        }
        return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
    }, [projects]);

    const filtered = useMemo(() => {
        if (selectedCategory === "all") return projects;
        return projects.filter((p) => (p.category?.trim() ?? "") === selectedCategory);
    }, [projects, selectedCategory]);

    const showFeatured = selectedCategory === "all" && filtered.length > 0;
    const gridItems = showFeatured ? filtered.slice(1) : filtered;

    return (
        <div className="space-y-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex items-center gap-4">
                    <span className="h-px w-12 bg-border" />
                    <h2 className="font-poiret text-3xl font-bold text-foreground sm:text-4xl">
                        {t.projects.allTitle}
                    </h2>
                </div>
                <p className="font-mono text-xs text-muted-foreground">
                    {filtered.length} {t.projects.countLabel}
                </p>
            </div>

            {categories.length > 1 && (
                <div
                    role="group"
                    aria-label={t.projects.statCategories}
                    className="flex flex-wrap items-center gap-2"
                >
                    <button
                        type="button"
                        onClick={() => setSelectedCategory("all")}
                        aria-pressed={selectedCategory === "all"}
                        className={`focus-ring rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors ${
                            selectedCategory === "all"
                                ? "border-brand-green bg-brand-green/15 font-semibold text-brand-medium dark:text-brand-green"
                                : "border-border bg-card text-muted-foreground hover:border-brand-green/50 hover:text-foreground"
                        }`}
                    >
                        {t.projects.filterAll} ({projects.length})
                    </button>
                    {categories.map((cat) => {
                        const active = selectedCategory === cat.name;
                        return (
                            <button
                                key={cat.name}
                                type="button"
                                onClick={() => setSelectedCategory(cat.name)}
                                aria-pressed={active}
                                className={`focus-ring rounded-lg border px-3 py-1.5 font-mono text-xs transition-colors ${
                                    active
                                        ? "border-brand-green bg-brand-green/15 font-semibold text-brand-medium dark:text-brand-green"
                                        : "border-border bg-card text-muted-foreground hover:border-brand-green/50 hover:text-foreground"
                                }`}
                            >
                                {cat.name} ({cat.count})
                            </button>
                        );
                    })}
                </div>
            )}

            {showFeatured && (
                <ProjectCard project={filtered[0]} index={0} isNew featured />
            )}

            {gridItems.length > 0 && (
                <div className="grid grid-cols-1 gap-6 sm:gap-8 md:grid-cols-2">
                    {gridItems.map((item, i) => (
                        <ProjectCard
                            key={item.id || item.slug || i}
                            project={item}
                            index={showFeatured ? i + 1 : i}
                        />
                    ))}
                </div>
            )}

            {filtered.length === 0 && (
                <div className="rounded-2xl border border-dashed border-border py-16 text-center">
                    <p className="text-muted-foreground">{t.projects.empty}</p>
                </div>
            )}
        </div>
    );
}
