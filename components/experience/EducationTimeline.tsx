"use client";
import React from "react";
import { useLanguage } from "@/providers/LanguageProvider";
import { formatMonthYear } from "@/lib/date-util";
import { EducationType } from "@/types/portfolio";

interface EducationTimelineProps {
    educations: EducationType[];
}

const EducationTimeline = ({ educations }: EducationTimelineProps) => {
    const { lang, t } = useLanguage();

    if (!educations || educations.length === 0) return null;

    return (
        <div className="divide-y divide-border border-y border-border">
            {educations.map((item) => {
                const start = formatMonthYear(item.startDate, lang, "MMM yyyy", true);
                const end = item.endDate
                    ? formatMonthYear(item.endDate, lang, "MMM yyyy", true)
                    : t.common.present;
                return (
                    <div
                        key={item.id}
                        className="flex flex-col gap-1 py-5 sm:flex-row sm:items-baseline sm:gap-6"
                    >
                        <div className="min-w-0 flex-1">
                            <h3 className="text-base font-bold text-foreground">{item.institution}</h3>
                            <p className="mt-0.5 text-sm text-muted-foreground">
                                {item.degree}
                                {item.field && (
                                    <>
                                        {" "}
                                        {t.experience.inField} {item.field}
                                    </>
                                )}
                            </p>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.15em] text-brand-medium dark:text-brand-green">
                            {start} · {end}
                        </span>
                    </div>
                );
            })}
        </div>
    );
};

export default EducationTimeline;
