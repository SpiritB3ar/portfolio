import { getRagEmbeddingModel } from "./config";
import { buildRagChunks, buildRagDocuments } from "./corpus";
import { getRagIndexState, recordRagIndexFailure, recordRagIndexSuccess } from "./state";
import { deleteVectors, embedTexts, requireRagBindings, upsertVectors } from "./vectorize";

/**
 * Full, idempotent rebuild of the Vectorize index from the live profile.
 *
 * Order matters:
 *   1. embed everything first (a Workers AI failure never touches the index),
 *   2. upsert current chunks (deterministic ids), then
 *   3. delete stale ids that are no longer part of the corpus.
 * Stale ids come from the persisted manifest (`RagIndexState.chunkIds`) — the
 * Vectorize binding has no list-vectors API, so the manifest is the source of
 * truth for pruning. On failure the manifest is widened to the union of old
 * and attempted ids so the next run can clean up any partial upsert.
 */

export interface ReindexResult {
    documents: number;
    chunks: number;
    upserted: number;
    deleted: number;
    embeddingModel: string;
    durationMs: number;
    lastRunAt: string;
}

export async function reindexRag(): Promise<ReindexResult> {
    const startedAt = Date.now();
    const bindings = await requireRagBindings(); // throws RagUnavailableError
    const embeddingModel = getRagEmbeddingModel();

    const docs = await buildRagDocuments();
    const chunks = buildRagChunks(docs);
    const currentIds = chunks.map((c) => c.id);
    const currentSet = new Set(currentIds);

    const previous = await getRagIndexState().catch(() => null);
    const knownIds = Array.from(new Set<string>([...(previous?.chunkIds ?? []), ...currentIds]));

    try {
        const values = await embedTexts(
            bindings.ai,
            chunks.map((c) => c.text),
            embeddingModel
        );

        const vectors: VectorizeVector[] = chunks.map((chunk, index) => ({
            id: chunk.id,
            values: values[index],
            metadata: {
                type: chunk.type,
                title: chunk.title,
                docId: chunk.docId,
                ...(chunk.slug ? { slug: chunk.slug } : {}),
                text: chunk.text,
            },
        }));

        const upserted = await upsertVectors(bindings.vectorize, vectors);

        const stale = knownIds.filter((id) => !currentSet.has(id));
        const deleted = await deleteVectors(bindings.vectorize, stale);

        const lastRunAt = new Date();
        await recordRagIndexSuccess({
            lastRunAt,
            documents: docs.length,
            chunks: chunks.length,
            chunkIds: currentIds,
            embeddingModel,
        });

        return {
            documents: docs.length,
            chunks: chunks.length,
            upserted,
            deleted,
            embeddingModel,
            durationMs: Date.now() - startedAt,
            lastRunAt: lastRunAt.toISOString(),
        };
    } catch (error) {
        await recordRagIndexFailure(error, knownIds).catch((stateError) => {
            console.warn("RAG: failed to persist reindex failure state", stateError);
        });
        throw error;
    }
}
