"use client";

import { useState } from "react";
import { Code2, ExternalLink, Download, Loader2 } from "lucide-react";
import { saveAs } from "file-saver";
import { toast } from "sonner";
import { useLanguage } from "@/app/providers/LanguageProvider";

interface ProjectActionsProps {
  githubUrl?: string | null;
  liveUrl?: string | null;
  cvFile?: string | null;
}

/**
 * Action bar for the project detail page: repository, live demo and CV.
 * The CV button mirrors the hero's fetch + file-saver download so the file is
 * saved instead of opened in a new tab.
 */
export function ProjectActions({ githubUrl, liveUrl, cvFile }: ProjectActionsProps) {
  const { t } = useLanguage();
  const [isDownloading, setIsDownloading] = useState(false);

  const handleDownloadCV = async () => {
    if (!cvFile) return;
    setIsDownloading(true);
    try {
      const response = await fetch(cvFile);
      if (!response.ok) throw new Error("Failed to fetch CV");
      const blob = await response.blob();
      saveAs(blob, cvFile.split("/").pop() || "CV.pdf");
      toast.success(t.common.downloadCV, { description: t.common.cvDownloadedDesc });
    } catch (error) {
      console.error("Error downloading CV:", error);
      toast.error(t.common.cvDownloadFailed, { description: t.common.cvDownloadErrorDesc });
    } finally {
      setIsDownloading(false);
    }
  };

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
