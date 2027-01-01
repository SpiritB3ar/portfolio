import { format } from "date-fns";
import { es, enUS } from "date-fns/locale";
import type { Locale } from "@/lib/i18n/dictionary";

/**
 * Formats an ISO date / Date into a month-year label deterministically across
 * server (UTC on Cloudflare Workers) and client (any local timezone, e.g. UTC-5).
 *
 * Dates stored at midnight UTC (e.g. `2026-01-01T00:00:00.000Z`) shift to the
 * previous month/year in negative UTC offsets when formatted directly, causing
 * React hydration error #418. Anchoring to the UTC year/month on day 15 avoids
 * timezone boundary shifts across UTC-12..UTC+14.
 */
export function formatMonthYear(
    value: string | Date | null | undefined,
    lang: Locale,
    pattern: "MMM yyyy" | "MMMM yyyy" = "MMM yyyy",
    capitalize = false
): string {
    if (!value) return "";
    const parsed = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        return typeof value === "string" ? value : "";
    }
    const utcAnchored = new Date(parsed.getUTCFullYear(), parsed.getUTCMonth(), 15);
    const formatted = format(utcAnchored, pattern, {
        locale: lang === "es" ? es : enUS,
    });
    return capitalize ? formatted.charAt(0).toUpperCase() + formatted.slice(1) : formatted;
}
