import { NextRequest, NextResponse } from "next/server";
import { fail, ok, serverError, parseBody } from "@/lib/api";
import { assistantSchema } from "@/lib/validators";
import { buildSystemMessageWithMeta } from "@/lib/ai/profile-context";
import { isRetryableAssistantError } from "@/lib/ai/gemini";
import { isCloudflareGatewayBlockError } from "@/lib/ai/cloudflare";
import {
    checkCloudflareSafety,
    checkInputGuardrail,
    checkOutputGuardrail,
    getGuardrailRefusal,
    isGuardrailsEnabled,
    type GuardrailReason,
} from "@/lib/ai/guardrails";
import {
    buildReplyCacheKey,
    getCachedReply,
    setCachedReply,
} from "@/lib/ai/reply-cache";
import { getProvider } from "@/lib/ai/provider";
import { isRateLimited } from "@/lib/ai/rate-limit";
import type { AIProvider, AssistantLang, ChatMessage } from "@/lib/ai/types";

/** The full chain (primary retries + fallback + cache) can take a while. */
export const maxDuration = 60;

const SSE_HEADERS = {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
} as const;

/** Emits a single already-validated reply using the SSE contract expected by RecruiterChat. */
function singleMessageStream(
    text: string,
    extraHeaders?: Record<string, string>
): Response {
    const encoder = new TextEncoder();
    const payload =
        `data: ${JSON.stringify({ delta: text })}\n\n` + `data: [DONE]\n\n`;
    return new Response(encoder.encode(payload), {
        headers: {
            ...SSE_HEADERS,
            ...extraHeaders,
        },
    });
}

function guardrailResponse(
    wantsStream: boolean,
    refusal: string,
    reason: GuardrailReason
): Response {
    const headers = {
        "X-Guardrail-Action": "blocked",
        "X-Guardrail-Reason": reason,
    };
    if (wantsStream) {
        return singleMessageStream(refusal, headers);
    }
    return NextResponse.json(
        { reply: refusal, model: "guardrail", blocked: true },
        { status: 200, headers }
    );
}

/**
 * Unbuffered Server-Sent Events reply (used only when GUARDRAILS_ENABLED=false).
 * Auth/rate-limit/validation errors are returned as JSON BEFORE the stream
 * starts; mid-stream failures send `data: {"error":"upstream"}` instead.
 */
function streamReply(provider: AIProvider, messages: ChatMessage[]): Response {
    const encoder = new TextEncoder();
    const send = (payload: string) => encoder.encode(`data: ${payload}\n\n`);
    const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
            try {
                if (provider.stream) {
                    for await (const delta of provider.stream(messages)) {
                        controller.enqueue(send(JSON.stringify({ delta })));
                    }
                } else {
                    const reply = await provider.chat(messages);
                    controller.enqueue(send(JSON.stringify({ delta: reply })));
                }
                controller.enqueue(send("[DONE]"));
                controller.close();
            } catch (error) {
                console.error("Assistant stream failed", error);
                controller.enqueue(send(JSON.stringify({ error: "upstream" })));
                controller.close();
            }
        },
    });
    return new Response(readable, { headers: SSE_HEADERS });
}

/**
 * POST /api/assistant — recruiter Q&A (Gemini / Workers AI + RAG + Guardrails).
 * Body: { messages: [{role, content}...], lang: 'en'|'es', stream?: boolean }.
 *
 * Pipeline:
 *   rate-limit → Zod validation → input guardrails (deterministic + optional
 *   Llama Guard) → RAG retrieval + hardened system prompt → model call →
 *   output guardrails (leak/code/link checks + optional Llama Guard) → reply.
 *
 * Resilience cascade: primary model (retries) → fallback model →
 * last-resort reply cache → 503/500.
 */
export async function POST(request: NextRequest) {
    // Declared outside try so the catch block can serve the cached reply or
    // format a Cloudflare AI Gateway guardrail refusal for the right transport.
    let cacheKey: string | null = null;
    let lang: AssistantLang = "en";
    let wantsStream = false;
    const startedAt = Date.now();

    try {
        const ip =
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
            "unknown";
        if (isRateLimited(ip)) {
            return fail(429, "Too many requests. Please wait a minute and try again.");
        }

        const parsed = await parseBody(request, assistantSchema);
        if ("response" in parsed) return parsed.response;
        const { data } = parsed;

        lang = data.lang ?? "en";
        wantsStream = Boolean(data.stream);

        // ── Input guardrails (before RAG or LLM — 0 tokens on blocked turns) ─
        const inputCheck = checkInputGuardrail(data.messages, lang);
        if (!inputCheck.allowed) {
            console.warn("Assistant guardrail blocked", {
                stage: inputCheck.stage,
                reason: inputCheck.reason,
                lang,
            });
            return guardrailResponse(wantsStream, inputCheck.refusal, inputCheck.reason);
        }

        const inputSafety = await checkCloudflareSafety(data.messages, lang, "input");
        if (!inputSafety.allowed) {
            console.warn("Assistant guardrail blocked", {
                stage: inputSafety.stage,
                reason: inputSafety.reason,
                lang,
            });
            return guardrailResponse(wantsStream, inputSafety.refusal, inputSafety.reason);
        }

        const providerName = (process.env.AI_PROVIDER ?? "gemini").toLowerCase();
        if (providerName !== "cloudflare" && !process.env.GEMINI_API_KEY) {
            return fail(503, "Assistant is not configured yet. Please contact via the links on this page.");
        }

        // Retrieval query: last two user turns, so follow-ups ("and that
        // project?") still carry the topic they refer to.
        const query = data.messages
            .filter((m) => m.role === "user")
            .slice(-2)
            .map((m) => m.content.trim())
            .filter(Boolean)
            .join("\n");
        const { message: system, mode, chunksUsed, ragMs } =
            await buildSystemMessageWithMeta(lang, query);
        const messages: ChatMessage[] = [system, ...data.messages];

        const provider = getProvider();
        if (wantsStream && !isGuardrailsEnabled()) {
            return streamReply(provider, messages);
        }

        cacheKey = buildReplyCacheKey(lang, data.messages);
        const llmStart = Date.now();
        const rawReply = await provider.chat(messages);
        const llmMs = Date.now() - llmStart;

        // ── Output guardrails (validate complete reply before emitting) ────
        const outputCheck = checkOutputGuardrail(rawReply, lang);
        if (!outputCheck.allowed) {
            const reason = outputCheck.reason ?? "code_output";
            console.warn("Assistant guardrail blocked", {
                stage: "output",
                reason,
                lang,
                mode,
                ragMs,
                llmMs,
            });
            return guardrailResponse(wantsStream, outputCheck.text, reason);
        }

        const outputSafety = await checkCloudflareSafety(
            [...data.messages, { role: "assistant", content: outputCheck.text }],
            lang,
            "output"
        );
        if (!outputSafety.allowed) {
            console.warn("Assistant guardrail blocked", {
                stage: outputSafety.stage,
                reason: outputSafety.reason,
                lang,
                mode,
                ragMs,
                llmMs,
            });
            return guardrailResponse(wantsStream, outputSafety.refusal, outputSafety.reason);
        }

        const safeReply = outputCheck.text;
        const model = provider.usedModelId ?? provider.modelId;
        const totalMs = Date.now() - startedAt;
        const inputChars = messages.reduce((sum, m) => sum + m.content.length, 0);
        const outputChars = safeReply.length;

        // Structured, zero-PII operational telemetry (latency, RAG mode, token budget).
        console.info(
            JSON.stringify({
                event: "assistant_turn",
                lang,
                mode,
                chunksUsed,
                model,
                ragMs,
                llmMs,
                totalMs,
                estimatedInputTokens: Math.ceil(inputChars / 4),
                estimatedOutputTokens: Math.ceil(outputChars / 4),
                guardrailAction: outputCheck.sanitized ? "sanitized" : "allowed",
            })
        );

        const telemetryHeaders: Record<string, string> = {
            "X-Assistant-Mode": mode,
            "X-Assistant-Latency-Ms": String(totalMs),
            ...(outputCheck.sanitized ? { "X-Guardrail-Action": "sanitized" } : {}),
        };

        if (cacheKey) {
            setCachedReply(cacheKey, safeReply, model);
        }
        if (wantsStream) {
            return singleMessageStream(safeReply, telemetryHeaders);
        }
        return NextResponse.json(
            { reply: safeReply, model },
            { status: 200, headers: telemetryHeaders }
        );
    } catch (error) {
        // Cloudflare AI Gateway Guardrails block (2016 prompt / 2017 response).
        if (isCloudflareGatewayBlockError(error)) {
            console.warn("Assistant blocked by Cloudflare AI Gateway Guardrails", { lang });
            return guardrailResponse(
                wantsStream,
                getGuardrailRefusal(lang, "moderation_flagged"),
                "moderation_flagged"
            );
        }
        // Upstream auth/quota errors → 502 with a safe message (config
        // problems are never masked by the cache).
        const message = error instanceof Error ? error.message : "";
        if (/API_KEY|401|403|PERMISSION_DENIED/i.test(message)) {
            console.error("Assistant upstream auth error", error);
            return NextResponse.json(
                { message: "Assistant is temporarily unavailable. Please try again later." },
                { status: 502 }
            );
        }
        // Last resort: the whole model chain failed — serve the stored
        // reply for the same question when one exists.
        if (cacheKey) {
            const hit = getCachedReply(cacheKey);
            if (hit) {
                console.warn("Assistant serving cached reply (upstream down)", {
                    model: hit.model,
                });
                if (wantsStream) {
                    return singleMessageStream(hit.reply);
                }
                return ok({ reply: hit.reply, model: hit.model, cached: true });
            }
        }
        // Transient overload/timeout → 503 so the client can auto-retry
        // with backoff; rest → 500.
        if (isRetryableAssistantError(error)) {
            console.error("Assistant transient upstream error (chain exhausted)", error);
            return NextResponse.json(
                { message: "Assistant is overloaded right now. Please try again in a few seconds." },
                { status: 503 }
            );
        }
        return serverError(error, "Failed to generate assistant reply");
    }
}
