"use client";
import React from "react";
import { AboutType, SkillCategoryType } from "@/types/portfolio";
import SkillBar from "./SkillBar";
import { Mail, ArrowUpRight } from "lucide-react";
import { useLanguage } from "@/providers/LanguageProvider";
import { PageHeader } from "@/components/layout/PageHeader";

interface ContentType {
    paragraphs: AboutType[];
    skillCategories: SkillCategoryType[];
}

const AboutBody = ({ paragraphs, skillCategories }: ContentType) => {
    const { t } = useLanguage();

    const quickFacts = [
        { label: t.about.factLocationLabel, value: t.about.factLocationValue },
        { label: t.about.factExperienceLabel, value: t.about.factExperienceValue },
        { label: t.about.factProjectsLabel, value: t.about.factProjectsValue },
        { label: t.about.factAvailabilityLabel, value: t.about.factAvailabilityValue },
    ];

    return (
        <div className="space-y-12 sm:space-y-16">
            <PageHeader title={t.about.title} subtitle={t.about.subtitle} />

            {/* Editorial key-value facts strip (no decorative icon clutter) */}
            <dl className="grid grid-cols-2 gap-6 border-b border-border pb-10 md:grid-cols-4 md:gap-8">
                {quickFacts.map((fact) => (
                    <div key={fact.label} className="space-y-1">
                        <dt className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                            {fact.label}
                        </dt>
                        <dd className="font-display text-lg font-bold tracking-tight text-foreground sm:text-xl">
                            {fact.value}
                        </dd>
                    </div>
                ))}
            </dl>

            {/* Main Content Grid */}
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                {/* Left: Bio prose + Contact CTA */}
                <div className="space-y-8 lg:col-span-7">
                    <div className="space-y-6">
                        {paragraphs.map((item, index) => (
                            <p
                                key={index}
                                className={
                                    index === 0
                                        ? "font-display text-xl font-semibold leading-relaxed tracking-[-0.015em] text-foreground sm:text-2xl"
                                        : "max-w-[68ch] text-base leading-relaxed text-muted-foreground"
                                }
                            >
                                {item.paragraph}
                            </p>
                        ))}
                    </div>

                    <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
                        <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
                            <div>
                                <h2 className="font-display text-xl font-bold tracking-tight text-foreground">
                                    {t.about.ctaTitle}
                                </h2>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    {t.about.ctaSubtitle}
                                </p>
                            </div>
                            <a
                                href="mailto:cardenascode7@outlook.com"
                                className="focus-ring pressable group inline-flex shrink-0 items-center gap-2 rounded-xl bg-brand-green px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-medium dark:text-background active:scale-[0.98]"
                            >
                                <Mail className="h-4 w-4" />
                                <span>{t.about.sendEmail}</span>
                                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                            </a>
                        </div>
                    </div>
                </div>

                {/* Right: Capability Matrix */}
                <div className="lg:col-span-5">
                    <div className="sticky top-24 overflow-hidden rounded-2xl border border-border bg-card">
                        <SkillBar skillCategories={skillCategories} />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AboutBody;
