"use client";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { AboutType, HomeDataType } from "@/types/portfolio";
import { useLanguage } from "@/providers/LanguageProvider";

interface AboutTeaserProps {
  homeData: HomeDataType | null;
  about?: AboutType[];
}

export const AboutTeaser = ({ homeData, about }: AboutTeaserProps) => {
  const { t } = useLanguage();

  const statement =
    about?.find((p) => p?.paragraph?.trim())?.paragraph ||
    homeData?.welcomeDescription ||
    "";

  if (!statement) return null;

  return (
    <section id="about" className="scroll-anchor relative z-10 border-b border-border py-16 md:py-24">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:gap-8">
        <div className="md:col-span-3">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
            {t.home.aboutIndex}
          </p>
        </div>

        <div className="space-y-6 md:col-span-9">
          <p className="max-w-3xl font-display text-2xl font-semibold leading-[1.3] tracking-[-0.02em] text-foreground sm:text-3xl">
            {statement}
          </p>

          <Link
            href="/about"
            className="focus-ring group inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-brand-medium transition-colors hover:text-brand-dark dark:text-brand-green dark:hover:text-foreground"
          >
            <span>{t.nav.about}</span>
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
        </div>
      </div>
    </section>
  );
};
