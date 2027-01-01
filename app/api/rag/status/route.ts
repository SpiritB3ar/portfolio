import { NextRequest } from "next/server";
import { fail, ok, serverError } from "@/lib/api";
import {
    getRagEmbeddingModel,
    getRagMinScore,
    getRagRefreshIntervalHours,
    getRagTopK,
    isRagEnabled,
} from "@/lib/ai/rag/config";
import { getRagIndexState } from "@/lib/ai/rag/state";
import { getRagBindings } from "@/lib/ai/rag/vectorize";

const HOUR_MS = 60 * 60 * 1000;

/**
 * GET /api/rag/status — observability for the RAG index (admin only).
 * GETs bypass the root proxy, so the admin key is checked here directly.
 * Never returns the vector-id manifest or any secret.
 */
export async function GET(request: NextRequest) {
    const apiKey = request.headers.get("x-api-key");
    const adminKey = process.env.ADMIN_API_KEY;
    if (!adminKey || !apiKey || apiKey !== adminKey) {
        return fail(401, "Unauthorized");
    }

    try {
        const intervalHours = getRagRefreshIntervalHours();
        const state = await getRagIndexState();
        const nextRunAt = state?.lastRunAt
            ? new Date(new Date(state.lastRunAt).getTime() + intervalHours * HOUR_MS).toISOString()
            : null;
        const due = !nextRunAt || Date.now() >= new Date(nextRunAt).getTime();
        const bindings = await getRagBindings();
        const publicState = state
            ? {
                  status: state.status,
                  lastRunAt: state.lastRunAt,
                  lastAttemptAt: state.lastAttemptAt,
                  embeddingModel: state.embeddingModel,
                  documents: state.documents,
                  chunks: state.chunks,
                  lastError: state.lastError,
              }
            : null;

        return ok({
            enabled: isRagEnabled(),
            bindingsAvailable: Boolean(bindings),
            embeddingModel: getRagEmbeddingModel(),
            topK: getRagTopK(),
            minScore: getRagMinScore(),
            intervalHours,
            due,
            nextRunAt,
            state: publicState,
        });
    } catch (error) {
        return serverError(error, "Failed to read RAG index state");
    }
}
