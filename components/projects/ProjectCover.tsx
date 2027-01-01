"use client";

import { useState } from "react";
import Image from "next/image";

interface ProjectCoverProps {
    src?: string | null;
    title: string;
    category?: string | null;
    tags?: readonly string[];
    sizes?: string;
    preload?: boolean;
    className?: string;
    imageClassName?: string;
}

/**
 * Renders a project's real cover image when available, and falls back to an
 * authored architectural typographic cover when no image exists or fails to
 * load — eliminating empty grey/navy boxes on project cards and detail pages.
 */
export function ProjectCover({
    src,
    title,
    category,
    tags = [],
    sizes = "(max-width: 768px) 100vw, 50vw",
    preload = false,
    className = "",
    imageClassName = "",
}: ProjectCoverProps) {
    const [failed, setFailed] = useState(false);
    const hasImage = Boolean(src?.trim()) && !failed;

    if (hasImage && src) {
        return (
            <div className={`relative h-full w-full overflow-hidden bg-muted ${className}`}>
                <Image
                    src={src}
                    alt={title}
                    fill
                    preload={preload}
                    sizes={sizes}
                    onError={() => setFailed(true)}
                    className={`object-cover ${imageClassName}`}
                />
            </div>
        );
    }

    const monogram = title
        .split(/\s+/)
        .filter((w) => /^[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/.test(w))
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? "")
        .join("");

    const previewTags = tags.slice(0, 3);

    return (
        <div
            className={`relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-dark/95 via-card to-background p-6 sm:p-8 ${className}`}
        >
            {/* Subtle architectural corner geometry */}
            <div
                aria-hidden
                className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full border border-brand-green/20"
            />
            <div
                aria-hidden
                className="pointer-events-none absolute -right-4 -top-4 h-32 w-32 rounded-full border border-brand-green/15"
            />
            <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-brand-green/40 via-border to-transparent"
            />

            <div className="relative z-10 flex items-center justify-between gap-3">
                <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-brand-green">
                    {category || "Case Study"}
                </span>
                {monogram && (
                    <span
                        aria-hidden
                        className="font-display text-xs font-bold tracking-widest text-foreground/40"
                    >
                        {monogram}
                    </span>
                )}
            </div>

            <div className="relative z-10 my-auto py-4">
                <p className="max-w-[18ch] font-display text-2xl font-bold leading-[1.08] tracking-[-0.025em] text-foreground sm:text-3xl">
                    {title}
                </p>
            </div>

            {previewTags.length > 0 && (
                <div className="relative z-10 flex flex-wrap gap-1.5">
                    {previewTags.map((tag) => (
                        <span
                            key={tag}
                            className="rounded-md border border-border/80 bg-background/50 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                        >
                            {tag}
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}
