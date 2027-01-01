/**
 * RAG configuration. Server only.
 *
 * Every value can be overridden with an env var set as a Worker variable or
 * secret in the Cloudflare dashboard (no redeploy needed). Defaults are tuned
 * for a small, slowly-changing profile corpus.
 */

/** Multilingual (es/en) Workers AI embeddings model, 1024 dimensions. */
export const RAG_DEFAULT_EMBEDDING_MODEL = "@cf/baai/bge-m3";
export const RAG_DEFAULT_TOP_K = 6;
export const RAG_DEFAULT_MIN_SCORE = 0.35;
/** Vectorize recall pool before the lexical re-rank and relative cutoff. */
export const RAG_DEFAULT_RECALL_K = 15;
/** Weight of the deterministic lexical boost added to the vector score. */
export const RAG_DEFAULT_LEXICAL_WEIGHT = 0.15;
/**
 * Relative cutoff: keep chunks whose final score is at least
 * `topFinalScore * cutoff` (then cap at RAG_TOP_K). Lowers noise when one
 * chunk clearly dominates (e.g. contact links); set to 0 to keep the plain
 * top-K by final score.
 */
export const RAG_DEFAULT_RELATIVE_CUTOFF = 0.8;
/** Weekly refresh for the daily cron tick. */
export const RAG_DEFAULT_REFRESH_INTERVAL_HOURS = 168;
/** Hard cap on the retrieved context injected into the system prompt. */
export const RAG_MAX_CONTEXT_CHARS = 12_000;

function parseNumber(raw: string | undefined): number | null {
    if (raw === undefined || raw.trim() === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
}

export function isRagEnabled(): boolean {
    const raw = process.env.RAG_ENABLED?.trim().toLowerCase();
    if (!raw) return true;
    return !["0", "false", "off", "no"].includes(raw);
}

export function getRagEmbeddingModel(): string {
    return process.env.RAG_EMBEDDING_MODEL?.trim() || RAG_DEFAULT_EMBEDDING_MODEL;
}

export function getRagTopK(): number {
    const value = parseNumber(process.env.RAG_TOP_K);
    if (value === null) return RAG_DEFAULT_TOP_K;
    return Math.min(50, Math.max(1, Math.floor(value)));
}

export function getRagMinScore(): number {
    const value = parseNumber(process.env.RAG_MIN_SCORE);
    if (value === null) return RAG_DEFAULT_MIN_SCORE;
    return Math.min(1, Math.max(0, value));
}

/** Candidate pool pulled from Vectorize before re-ranking (topK..50). */
export function getRagRecallK(): number {
    const value = parseNumber(process.env.RAG_RECALL_K);
    const base = value === null ? RAG_DEFAULT_RECALL_K : Math.floor(value);
    return Math.min(50, Math.max(getRagTopK(), base));
}

export function getRagLexicalWeight(): number {
    const value = parseNumber(process.env.RAG_LEXICAL_WEIGHT);
    if (value === null) return RAG_DEFAULT_LEXICAL_WEIGHT;
    return Math.min(1, Math.max(0, value));
}

export function getRagRelativeCutoff(): number {
    const value = parseNumber(process.env.RAG_RELATIVE_CUTOFF);
    if (value === null) return RAG_DEFAULT_RELATIVE_CUTOFF;
    return Math.min(1, Math.max(0, value));
}

export function getRagRefreshIntervalHours(): number {
    const value = parseNumber(process.env.RAG_REFRESH_INTERVAL_HOURS);
    if (value === null) return RAG_DEFAULT_REFRESH_INTERVAL_HOURS;
    return Math.max(0, value);
}
