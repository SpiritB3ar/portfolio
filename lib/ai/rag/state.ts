import db from "@/lib/db";

/**
 * Persistence for the RAG reindex job state (singleton `RagIndexState`
 * collection). `lastRunAt` only moves on success, so a failed run is retried
 * on the next cron tick instead of waiting a full interval.
 *
 * `chunkIds` is the manifest of vector ids currently (or possibly) present in
 * the index: the last successful run plus any ids a failed attempt may have
 * upserted before dying. The indexer prunes everything outside the current
 * corpus using this list (the Workers binding has no list-vectors API).
 */

export interface RagIndexState {
    lastRunAt: string | null;
    lastAttemptAt: string | null;
    status: string;
    embeddingModel: string | null;
    documents: number;
    chunks: number;
    chunkIds: string[];
    lastError: string | null;
}

const iso = (value: Date | string | null | undefined): string | null => {
    if (!value) return null;
    try {
        return new Date(value).toISOString();
    } catch {
        return null;
    }
};

export async function getRagIndexState(): Promise<RagIndexState | null> {
    const rows = await db.orm.RagIndexState.all();
    const row = rows.at(0);
    if (!row) return null;
    return {
        lastRunAt: iso(row.lastRunAt),
        lastAttemptAt: iso(row.lastAttemptAt),
        status: row.status,
        embeddingModel: row.embeddingModel ?? null,
        documents: row.documents,
        chunks: row.chunks,
        chunkIds: [...row.chunkIds],
        lastError: row.lastError ?? null,
    };
}

export async function recordRagIndexSuccess(input: {
    lastRunAt: Date;
    documents: number;
    chunks: number;
    chunkIds: readonly string[];
    embeddingModel: string;
}): Promise<void> {
    const rows = await db.orm.RagIndexState.all();
    const existing = rows.at(0);
    const fields = {
        lastRunAt: input.lastRunAt,
        lastAttemptAt: input.lastRunAt,
        status: "ok",
        embeddingModel: input.embeddingModel,
        documents: input.documents,
        chunks: input.chunks,
        chunkIds: [...input.chunkIds],
        lastError: null,
    };
    if (existing) {
        await db.orm.RagIndexState.where({ _id: existing._id }).update(fields);
    } else {
        await db.orm.RagIndexState.create(fields);
    }
}

export async function recordRagIndexFailure(
    error: unknown,
    chunkIds: readonly string[]
): Promise<void> {
    const rows = await db.orm.RagIndexState.all();
    const existing = rows.at(0);
    const now = new Date();
    const message = (error instanceof Error ? error.message : String(error ?? "")).slice(0, 500);
    const fields = {
        lastAttemptAt: now,
        status: "error",
        lastError: message || "Unknown error",
        chunkIds: [...chunkIds],
    };
    if (existing) {
        await db.orm.RagIndexState.where({ _id: existing._id }).update(fields);
    } else {
        await db.orm.RagIndexState.create({ ...fields, documents: 0, chunks: 0 });
    }
}
