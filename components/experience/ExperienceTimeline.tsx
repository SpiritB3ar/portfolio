"use client";
import React from "react";
import { MapPin } from "lucide-react";
import { format } from "date-fns";
import { es, enUS } from "date-fns/locale";
import { useLanguage } from "@/providers/LanguageProvider";
import { Locale } from "@/lib/i18n/dictionary";

export interface ExperiencePathProps {
    title: string;
    position: string;
    cover: string;
    company?: string;
    clientLogo?: string;
    description?: string;
    location?: string;
    technologies?: string[];
    activities: string[];
    startDate: string;
    endDate: string;
    isLast?: boolean;
}

interface TimelineProps {
    experiences: ExperiencePathProps[];
}

const formatDate = (dateString: string, lang: Locale) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return dateString;
    const locale = lang === "es" ? es : enUS;
    const formatted = format(date, "MMM yyyy", { locale });
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

const ExperienceRow = ({ item }: { item: ExperiencePathProps }) => {
    const { lang, t } = useLanguage();

    const startLabel = formatDate(item.startDate, lang);
    const endLabel = item.endDate ? formatDate(item.endDate, lang) : t.experience.now;

    const descriptionBullets = (item.description ?? "")
        .split(/\r?\n|🔹/)
        .map((s) => s.trim())
        .filter(Boolean);

    const bullets =
        item.activities.length > 0
            ? item.activities
            : descriptionBullets.length > 1
              ? descriptionBullets
              : [];

    const introParagraph =
        descriptionBullets.length === 1 && item.activities.length === 0
            ? descriptionBullets[0]
            : null;

    return (
        <article className="grid grid-cols-1 gap-4 py-8 first:pt-2 md:grid-cols-12 md:gap-8 md:py-10">
            {/* Left column: Dates + cleanly separated company/client marks */}
            <div className="space-y-3 md:col-span-4">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                        {item.endDate ? `${startLabel} · ${endLabel}` : startLabel}
                    </span>
                    {!item.endDate && (
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-green/30 bg-brand-green/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-brand-medium dark:text-brand-green">
                            <span className="h-1.5 w-1.5 rounded-full bg-brand-green" aria-hidden />
                            {t.experience.now}
                        </span>
                    )}
                </div>

                <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">{item.title}</p>
                    {item.location && (
                        <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span>{item.location}</span>
                        </p>
                    )}
                </div>

                {(item.cover || item.clientLogo) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        {item.cover && (
                            <span className="inline-flex h-8 items-center rounded-lg border border-border bg-white/95 px-2.5 py-1">
                                <img
                                    src={item.cover}
                                    alt={item.title}
                                    className="h-5 w-auto max-w-[72px] object-contain"
                                />
                            </span>
                        )}
                        {item.clientLogo && (
                            <span className="inline-flex h-8 items-center rounded-lg border border-border bg-white/95 px-2.5 py-1">
                                <img
                                    src={item.clientLogo}
                                    alt={`${item.title} client`}
                                    className="h-5 w-auto max-w-[72px] object-contain"
                                />
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* Right column: Role, impact bullets, and stack */}
            <div className="space-y-4 md:col-span-8">
                <h3 className="font-display text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl">
                    {item.position}
                </h3>

                {introParagraph && (
                    <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                        {introParagraph}
                    </p>
                )}

                {bullets.length > 0 && (
                    <ul className="max-w-2xl space-y-2.5">
                        {bullets.map((line, i) => (
                            <li
                                key={i}
                                className="flex items-start gap-3 text-sm leading-relaxed text-muted-foreground sm:text-[15px]"
                            >
                                <span
                                    aria-hidden
                                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-green/80"
                                />
                                <span>{line}</span>
                            </li>
                        ))}
                    </ul>
                )}

                {item.technologies && item.technologies.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2">
                        {item.technologies.map((tech, i) => (
                            <span
                                key={`${tech}-${i}`}
                                className="rounded-md border border-border bg-muted px-2.5 py-1 font-mono text-[11px] text-foreground/80"
                            >
                                {tech}
                            </span>
                        ))}
                    </div>
                )}
            </div>
        </article>
    );
};

const ExperienceTimeline = ({ experiences }: TimelineProps) => {
    return (
        <div className="divide-y divide-border">
            {experiences.map((item, index) => (
                <ExperienceRow key={`${item.title}-${item.position}-${index}`} item={item} />
            ))}
        </div>
    );
};

export default ExperienceTimeline;
