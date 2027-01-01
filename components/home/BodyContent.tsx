"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HomeDataType } from "@/types/portfolio";
import { useLanguage } from "@/providers/LanguageProvider";
import { Download, Loader2, ArrowUpRight, ArrowRight, MessageSquareText } from "lucide-react";
import { motion } from "framer-motion";
import { useMountedReducedMotion } from "@/hooks/useMountedReducedMotion";
import { useDownloadCV } from "@/hooks/useDownloadCV";
import { dispatchOpenChat } from "@/components/assistant/chat-events";

interface ContentType {
  homeData: HomeDataType | null;
}

/**
 * Extracts a clean, self-contained lead sentence when the DB bio is a long
 * multi-sentence paragraph, avoiding mid-word or mid-parenthesis truncation.
 */
function formatHeroLead(raw?: string | null): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  if (text.length <= 165) return text;
  const firstSentence = text.match(/^[^.!?]+[.!?]/);
  if (firstSentence && firstSentence[0].length <= 210) {
    return firstSentence[0].trim();
  }
  const cut = text.slice(0, 165);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 90 ? cut.slice(0, lastSpace) : cut).replace(/[,;:(]+$/, "").trim() + ".";
}

const BodyContent = ({ homeData }: ContentType) => {
  const userImage = homeData?.userImage || "";
  const { t } = useLanguage();
  const reduce = useMountedReducedMotion();
  const { isDownloading, downloadCV: handleDownloadCV } = useDownloadCV(homeData?.cvFile);

  const askOptions =
    t.assistant.suggestions.length > 0 ? t.assistant.suggestions : [t.home.askPlaceholder];
  const [askIndex, setAskIndex] = useState(0);
  useEffect(() => {
    if (askOptions.length < 2) return;
    const id = setInterval(() => setAskIndex((i) => (i + 1) % askOptions.length), 4200);
    return () => clearInterval(id);
  }, [askOptions.length]);

  const headline = (homeData?.welcomeNote || "").trim();
  const parts = headline.split(/\s+/).filter(Boolean);
  const accentWord = parts.length > 1 ? parts.pop() : "";
  const leadWords = parts.join(" ");
  const leadCopy = formatHeroLead(homeData?.welcomeDescription);

  return (
    <section className="relative z-10 grid grid-cols-1 items-center gap-10 py-10 md:py-16 lg:grid-cols-12 lg:gap-12">
      {/* ── Left: Editorial statement + ask-first command bar ── */}
      <div className="space-y-6 lg:col-span-7">
        {/* Quiet availability metadata line */}
        <div className="inline-flex items-center gap-2.5 text-xs font-medium text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-brand-green" aria-hidden />
          <span>{t.home.availableForWork}</span>
          <span aria-hidden className="text-border">·</span>
          <span>{t.about.factLocationValue}</span>
        </div>

        {/* Display headline */}
        <h1 className="font-display text-4xl font-bold leading-[1.03] tracking-[-0.035em] text-foreground sm:text-5xl md:text-6xl lg:text-[4.25rem]">
          {leadWords}
          {accentWord && (
            <>
              {" "}
              <span className="text-brand-medium dark:text-brand-green">
                {accentWord}
              </span>
            </>
          )}
        </h1>

        {/* Clean, untruncated lead */}
        {leadCopy && (
          <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {leadCopy}
          </p>
        )}

        {/* Signature Ask-first prompt bar */}
        <button
          type="button"
          onClick={() => dispatchOpenChat()}
          aria-label={t.home.askPlaceholder}
          className="focus-ring pressable group flex w-full max-w-xl items-center gap-3.5 rounded-xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:border-brand-green/60 active:scale-[0.995]"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-green/12 text-brand-medium dark:bg-brand-green/15 dark:text-brand-green">
            <MessageSquareText size={16} />
          </span>
          <motion.span
            key={askIndex}
            initial={reduce ? false : { opacity: 0.4, y: 2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="min-w-0 flex-1 truncate text-sm text-muted-foreground transition-colors group-hover:text-foreground"
          >
            {askOptions[askIndex % askOptions.length]}
          </motion.span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-muted px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground transition-colors group-hover:border-brand-green/40 group-hover:text-foreground">
            {t.assistant.open}
            <ArrowUpRight size={12} />
          </span>
        </button>

        {/* Action row */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {homeData?.cvFile && (
            <button
              type="button"
              onClick={handleDownloadCV}
              disabled={isDownloading}
              aria-label={t.common.downloadCV}
              className="focus-ring pressable group inline-flex items-center gap-2.5 rounded-xl bg-brand-green px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-medium disabled:cursor-not-allowed disabled:opacity-70 dark:text-background active:scale-[0.98]"
            >
              {isDownloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4 transition-transform group-hover:translate-y-0.5" />
              )}
              <span>{isDownloading ? t.common.cvDownloading : t.common.downloadCV}</span>
            </button>
          )}
          <Link
            href="/projects"
            className="focus-ring pressable group inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-medium text-foreground transition-colors hover:border-brand-green/60 hover:text-brand-medium dark:hover:text-brand-green active:scale-[0.98]"
          >
            <span>{t.home.viewWork}</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>

      {/* ── Right: Framed portrait with integrated editorial caption ── */}
      <div className="lg:col-span-5">
        <figure className="mx-auto w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card">
          <div className="group relative aspect-[4/4.6] w-full overflow-hidden bg-muted">
            {userImage && (
              <Image
                fill
                preload
                quality={90}
                sizes="(max-width: 1024px) 100vw, 24rem"
                className="object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                alt={homeData?.welcomeTitle || "Ronald Cardenas"}
                src={userImage}
              />
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/45 to-transparent" />
          </div>
          <figcaption className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {homeData?.welcomeTitle || "Ronald Cardenas"}
              </p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {t.home.aiBadgeSub}
              </p>
            </div>
            <Link
              href="/ai"
              className="focus-ring shrink-0 rounded-md border border-border bg-muted px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-brand-medium transition-colors hover:border-brand-green/50 dark:text-brand-green"
            >
              {t.home.aiBadgeTitle}
            </Link>
          </figcaption>
        </figure>
      </div>
    </section>
  );
};

export default BodyContent;
