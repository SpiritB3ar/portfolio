"use client";

import { Code2, ExternalLink, Download, Loader2 } from "lucide-react";
import { useLanguage } from "@/providers/LanguageProvider";
import { useDownloadCV } from "@/hooks/useDownloadCV";

interface ProjectActionsProps {
  githubUrl?: string | null;
  liveUrl?: string | null;
  cvFile?: string | null;
}

/**
 * Action bar for the project detail page: repository, live demo and CV.
 */
export function ProjectActions({ githubUrl, liveUrl, cvFile }: ProjectActionsProps) {
  const { t } = useLanguage();
  const { isDownloading, downloadCV: handleDownloadCV } = useDownloadCV(cvFile);

  if (!githubUrl && !liveUrl && !cvFile) return null;

  const linkClass =
    "focus-ring inline-flex items-center gap-2 rounded-full border border-border bg-card px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:border-brand-green hover:text-brand-medium dark:hover:border-brand-green dark:hover:text-brand-green pressable active:scale-[0.98]";

  return (
    <div className="flex flex-wrap items-center gap-3">
      {githubUrl && (
        <a href={githubUrl} target="_blank" rel="noreferrer" className={linkClass}>
          <Code2 className="h-4 w-4" />
          <span>{t.projects.viewCode}</span>
        </a>
      )}
      {liveUrl && (
        <a href={liveUrl} target="_blank" rel="noreferrer" className={linkClass}>
          <ExternalLink className="h-4 w-4" />
          <span>{t.projects.viewDemo}</span>
        </a>
      )}
      {cvFile && (
        <button
          type="button"
          onClick={handleDownloadCV}
          disabled={isDownloading}
          aria-label={t.common.downloadCV}
          className="focus-ring inline-flex items-center gap-2 rounded-full bg-brand-green px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-medium disabled:cursor-not-allowed disabled:opacity-70 dark:text-background pressable active:scale-[0.98]"
        >
          {isDownloading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          <span>{isDownloading ? t.common.cvDownloading : t.common.downloadCV}</span>
        </button>
      )}
    </div>
  );
}
