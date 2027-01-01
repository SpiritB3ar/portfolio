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
/** Two-stage retrieval: Vectorize recalls a wider pool, then a cross-encoder
 *  reranker re-scores (query, chunk) pairs before keeping the final top-K. */
export const RAG_DEFAULT_RERANK_ENABLED = true;
export const RAG_DEFAULT_RERANK_MODEL = "@cf/baai/bge-reranker-base";
export const RAG_DEFAULT_RECALL_K = 15;
/**
 * Rerank cutoff. Workers AI returns sigmoid-normalized relevance in (0,1) and
 * relevant pairs often land well below 0.1, so the absolute floor is tiny and
 * the real filter is relative to the best chunk: keep chunks whose relevance
 * is at least `topRelevance * cutoff`.
 */
export const RAG_DEFAULT_RERANK_MIN_SCORE = 0.0005;
export const RAG_DEFAULT_RERANK_RELATIVE_CUTOFF = 0.1;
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

export function isRagRerankEnabled(): boolean {
    const raw = process.env.RAG_RERANK_ENABLED?.trim().toLowerCase();
    if (!raw) return RAG_DEFAULT_RERANK_ENABLED;
    return !["0", "false", "off", "no"].includes(raw);
}

export function getRagRerankModel(): string {
    return process.env.RAG_RERANK_MODEL?.trim() || RAG_DEFAULT_RERANK_MODEL;
}

/** Candidate pool pulled from Vectorize before reranking (topK..50). */
export function getRagRecallK(): number {
    const value = parseNumber(process.env.RAG_RECALL_K);
    const base = value === null ? RAG_DEFAULT_RECALL_K : Math.floor(value);
    return Math.min(50, Math.max(getRagTopK(), base));
}

export function getRagRerankMinScore(): number {
    const value = parseNumber(process.env.RAG_RERANK_MIN_SCORE);
    if (value === null) return RAG_DEFAULT_RERANK_MIN_SCORE;
    return Math.min(1, Math.max(0, value));
}

export function getRagRerankRelativeCutoff(): number {
    const value = parseNumber(process.env.RAG_RERANK_RELATIVE_CUTOFF);
    if (value === null) return RAG_DEFAULT_RERANK_RELATIVE_CUTOFF;
    return Math.min(1, Math.max(0, value));
}

export function getRagRefreshIntervalHours(): number {
    const value = parseNumber(process.env.RAG_REFRESH_INTERVAL_HOURS);
    if (value === null) return RAG_DEFAULT_REFRESH_INTERVAL_HOURS;
    return Math.max(0, value);
}
