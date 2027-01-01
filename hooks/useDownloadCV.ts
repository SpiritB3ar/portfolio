"use client";

import { useCallback, useState } from "react";
import { saveAs } from "file-saver";
import { toast } from "sonner";
import { useLanguage } from "@/providers/LanguageProvider";

/**
 * Shared CV download hook (fetch → Blob → file-saver + localized toast)
 * used by the hero and project detail pages so the file saves directly
 * instead of opening a blank browser tab.
 */
export function useDownloadCV(cvFile?: string | null) {
    const { t } = useLanguage();
    const [isDownloading, setIsDownloading] = useState(false);

    const downloadCV = useCallback(async () => {
        if (!cvFile) return;
        setIsDownloading(true);
        try {
            const response = await fetch(cvFile);
            if (!response.ok) throw new Error("Failed to fetch CV");
            const blob = await response.blob();
            const fileName = cvFile.split("/").pop() || "CV.pdf";
            saveAs(blob, fileName);
            toast.success(t.common.downloadCV, { description: t.common.cvDownloadedDesc });
        } catch (error) {
            console.error("Error downloading CV:", error);
            toast.error(t.common.cvDownloadFailed, { description: t.common.cvDownloadErrorDesc });
        } finally {
            setIsDownloading(false);
        }
    }, [cvFile, t]);

    return { isDownloading, downloadCV };
}
