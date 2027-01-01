"use client";

import React, { useState } from "react";
import { useLanguage } from "@/providers/LanguageProvider";
import { SkillCategoryType } from "@/types/portfolio";
import { ChevronDown } from "lucide-react";

type SkillBarsProps = {
    skillCategories: SkillCategoryType[];
};

/**
 * Clean, high-contrast capability accordion grouped by domain.
 * Replaces arbitrary percentage progress bars with scannable technology chips
 * ordered by core proficiency.
 */
const SkillBar: React.FC<SkillBarsProps> = ({ skillCategories }) => {
    const { t } = useLanguage();
    const sortedCategories = [...skillCategories].sort((a, b) => a.order - b.order);
    const [expandedIds, setExpandedIds] = useState<Set<string>>(
        () => new Set(sortedCategories.slice(0, 2).map((c) => c.id))
    );

    const toggleCategory = (id: string) => {
        setExpandedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const totalSkills = skillCategories.reduce((acc, cat) => acc + (cat.skills?.length || 0), 0);

    return (
        <div className="w-full">
            <div className="border-b border-border px-6 py-5">
                <h2 className="font-display text-lg font-bold tracking-tight text-foreground">
                    {t.about.skills}
                </h2>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                    {t.about.skillsMeta
                        .replace("{skills}", `${totalSkills}`)
                        .replace("{categories}", `${skillCategories.length}`)}
                </p>
            </div>

            <div className="divide-y divide-border">
                {sortedCategories.length === 0 ? (
                    <div className="px-6 py-10 text-center">
                        <p className="text-sm text-muted-foreground">{t.about.noSkills}</p>
                    </div>
                ) : (
                    sortedCategories.map((category) => {
                        const isExpanded = expandedIds.has(category.id);
                        const skills = [...(category.skills || [])].sort(
                            (a, b) => b.proficiency - a.proficiency || a.order - b.order
                        );

                        return (
                            <div key={category.id}>
                                <button
                                    type="button"
                                    onClick={() => toggleCategory(category.id)}
                                    aria-expanded={isExpanded}
                                    className="focus-ring flex w-full items-center justify-between gap-3 px-6 py-4 text-left transition-colors hover:bg-muted/50"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-foreground">
                                            {category.name}
                                        </p>
                                        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                                            {t.about.categoryMeta.replace("{n}", `${skills.length}`)}
                                        </p>
                                    </div>
                                    <ChevronDown
                                        className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${
                                            isExpanded ? "rotate-180" : ""
                                        }`}
                                    />
                                </button>

                                {isExpanded && (
                                    <div className="flex flex-wrap gap-2 px-6 pb-5 pt-1">
                                        {skills.map((skill) => {
                                            const isCore = skill.proficiency >= 85;
                                            return (
                                                <span
                                                    key={skill.id}
                                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                                                        isCore
                                                            ? "border-brand-green/35 bg-brand-green/10 text-foreground"
                                                            : "border-border bg-muted/70 text-foreground/85"
                                                    }`}
                                                >
                                                    {isCore && (
                                                        <span
                                                            aria-hidden
                                                            className="h-1.5 w-1.5 rounded-full bg-brand-green"
                                                        />
                                                    )}
                                                    <span>{skill.name}</span>
                                                </span>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default SkillBar;
