"use client";
import { Download, ArrowUpRight, Loader2 } from "lucide-react";
import { HomeDataType, SocialLinkType } from "@/types/portfolio";
import SocialLink from "@/components/about/SocialLink";
import { useLanguage } from "@/providers/LanguageProvider";
import { useDownloadCV } from "@/hooks/useDownloadCV";

interface ContactCTAProps {
  homeData: HomeDataType | null;
  socialLinks: SocialLinkType[];
}

export const ContactCTA = ({ homeData, socialLinks }: ContactCTAProps) => {
  const { t } = useLanguage();
  const cvFile = homeData?.cvFile;
  const { isDownloading, downloadCV } = useDownloadCV(cvFile);

  return (
    <section className="relative z-10 py-16 md:py-24">
      <div className="rounded-2xl border border-border bg-card p-8 sm:p-12 md:p-14">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-bold leading-[1.06] tracking-[-0.03em] text-foreground sm:text-4xl md:text-5xl">
              {t.home.ctaTitle}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground sm:text-lg">
              {t.home.ctaSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {cvFile && (
              <button
                type="button"
                onClick={downloadCV}
                disabled={isDownloading}
                className="focus-ring pressable group inline-flex items-center gap-2.5 rounded-xl bg-brand-green px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-medium disabled:opacity-70 dark:text-background active:scale-[0.98]"
              >
                {isDownloading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4 transition-transform group-hover:translate-y-0.5" />
                )}
                <span>{isDownloading ? t.common.cvDownloading : t.common.downloadCV}</span>
              </button>
            )}
            <a
              href="mailto:cardenascode7@outlook.com"
              className="focus-ring pressable group inline-flex items-center gap-2 rounded-xl border border-border bg-background px-6 py-3.5 text-sm font-medium text-foreground transition-colors hover:border-brand-green/60 hover:text-brand-medium dark:hover:text-brand-green active:scale-[0.98]"
            >
              <span>{t.about.sendEmail}</span>
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </a>
          </div>
        </div>

        {socialLinks?.length > 0 && (
          <div className="mt-10 flex flex-wrap items-center gap-2.5 border-t border-border pt-8">
            {socialLinks.map((item, index) => (
              <div
                key={index}
                className="pressable flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background transition-colors hover:border-brand-green/50 focus-within:ring-2 focus-within:ring-brand-green active:scale-95"
              >
                <SocialLink item={item} />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
