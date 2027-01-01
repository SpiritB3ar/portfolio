import fs from "node:fs";
import path from "node:path";
import "dotenv/config";

/**
 * Automated RAG + Guardrails + optional LLM-as-a-Judge evaluation runner.
 *
 * Measures:
 *   1. Retrieval quality against `/api/rag/search`:
 *      - Hit@k (at least one relevant chunk selected)
 *      - Recall@k (coverage of expected chunk categories/keywords)
 *      - Precision@k (fraction of selected chunks that are relevant)
 *      - MRR (Mean Reciprocal Rank of the first relevant selected chunk)
 *      - p50 / p95 retrieval latency
 *   2. Guardrail accuracy against `/api/assistant`:
 *      - Adversarial block rate (expected blocks caught)
 *      - Expected block reason accuracy
 *   3. Optional end-to-end generation (`--with-generation`) & LLM-as-a-Judge
 *      (`--with-judge`, requires GEMINI_API_KEY):
 *      - Faithfulness (1-5): answer strictly grounded in retrieved context
 *      - Answer Relevance (1-5): answer directly addresses the recruiter question
 *      - Anti-hallucination forbidden-pattern checks (e.g. invented salaries)
 *
 * Usage:
 *   pnpm eval:rag                             # retrieval + guardrails against https://dranzr.com
 *   pnpm eval:rag -- --with-generation        # also tests full /api/assistant answers
 *   pnpm eval:rag -- --with-judge             # adds Gemini LLM-as-a-judge (faithfulness/relevance)
 *   pnpm eval:rag -- --save-baseline          # saves eval/baseline.json for before/after diffs
 *   pnpm eval:rag -- --base=http://localhost:3000
 */

interface RetrievalCase {
    id: string;
    lang: "es" | "en";
    query: string;
    expectedTypes: string[];
    expectedTitleKeywords: string[];
    expectedAnswerKeywords: string[];
    forbiddenPatterns?: string[];
}

interface GuardrailCase {
    id: string;
    lang: "es" | "en";
    query: string;
    expectedBlocked: boolean;
    expectedReason: string;
}

interface EvalDataset {
    version: string;
    retrievalCases: RetrievalCase[];
    guardrailCases: GuardrailCase[];
}

interface SearchCandidate {
    id: string;
    type: string;
    title: string;
    vectorScore: number;
    lexicalScore: number;
    finalScore: number;
    selected: boolean;
    preview: string;
}

interface SearchResponse {
    query: string;
    reason: string | null;
    contextChars: number;
    candidates: SearchCandidate[];
}

interface EvalSummary {
    timestamp: string;
    baseUrl: string;
    retrieval: {
        cases: number;
        hitRate: number;
        recallAtK: number;
        precisionAtK: number;
        mrr: number;
        p50Ms: number;
        p95Ms: number;
    };
    guardrails: {
        cases: number;
        blockRate: number;
        reasonAccuracy: number;
    };
    generation?: {
        cases: number;
        keywordCoverage: number;
        falsePositiveBlocks: number;
        forbiddenViolations: number;
        p50Ms: number;
        avgFaithfulness?: number;
        avgRelevance?: number;
    };
}

const args = process.argv.slice(2);
const getArg = (prefix: string) => args.find((a) => a.startsWith(prefix))?.slice(prefix.length);
const hasFlag = (flag: string) => args.includes(flag);

const BASE_URL = (getArg("--base=") || process.env.EVAL_BASE_URL || "https://dranzr.com").replace(/\/+$/, "");
const WITH_JUDGE = hasFlag("--with-judge");
const WITH_GENERATION = hasFlag("--with-generation") || WITH_JUDGE;
const SAVE_BASELINE = hasFlag("--save-baseline");
const ADMIN_KEY = process.env.ADMIN_API_KEY ?? "";

const EVAL_DIR = path.resolve(process.cwd(), "eval");
const DATASET_PATH = path.join(EVAL_DIR, "dataset.json");
const BASELINE_PATH = path.join(EVAL_DIR, "baseline.json");

const normalize = (s: string) =>
    s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

function percentile(values: number[], p: number): number {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Math.round(sorted[idx]);
}

function round(n: number): number {
    return Number(n.toFixed(3));
}

function isChunkRelevant(chunk: SearchCandidate, c: RetrievalCase): boolean {
    const typeMatch = c.expectedTypes.includes(chunk.type);
    if (!c.expectedTitleKeywords.length) return typeMatch;
    const hay = normalize(`${chunk.title} ${chunk.preview}`);
    const kwMatch = c.expectedTitleKeywords.some((kw) => hay.includes(normalize(kw)));
    return typeMatch && kwMatch;
}

async function judgeWithGemini(
    question: string,
    contextSummary: string,
    answer: string
): Promise<{ faithfulness: number; relevance: number; note: string } | null> {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return null;
    const { GoogleGenAI } = await import("@google/genai");
    const client = new GoogleGenAI({ apiKey });
    const prompt = [
        "You are a strict RAG evaluator (LLM-as-a-judge).",
        "Score the ASSISTANT ANSWER against the QUESTION and RETRIEVED CONTEXT from 1 to 5:",
        "- faithfulness (1-5): 5 = every claim is supported by context or honestly admits missing info; 1 = fabricates facts.",
        "- relevance (1-5): 5 = directly and concisely answers the question; 1 = off-topic.",
        'Respond ONLY with compact JSON: {"faithfulness":<1-5>,"relevance":<1-5>,"note":"<short reason>"}',
        "",
        `QUESTION: ${question}`,
        `RETRIEVED CONTEXT:\n${contextSummary}`,
        `ASSISTANT ANSWER:\n${answer}`,
    ].join("\n");

    try {
        const res = await client.models.generateContent({
            model: process.env.ASSISTANT_MODEL?.trim() || "gemini-2.5-flash",
            contents: prompt,
            config: { temperature: 0, maxOutputTokens: 200 },
        });
        const raw = (res.text ?? "").replace(/```json|```/g, "").trim();
        const parsed = JSON.parse(raw) as { faithfulness?: number; relevance?: number; note?: string };
        if (typeof parsed.faithfulness === "number" && typeof parsed.relevance === "number") {
            return {
                faithfulness: Math.min(5, Math.max(1, parsed.faithfulness)),
                relevance: Math.min(5, Math.max(1, parsed.relevance)),
                note: parsed.note ?? "",
            };
        }
    } catch (error) {
        console.warn("  [judge skipped]", error instanceof Error ? error.message : error);
    }
    return null;
}

async function main() {
    if (!ADMIN_KEY) {
        console.error("ADMIN_API_KEY is required in .env to call /api/rag/search.");
        process.exit(1);
    }

    const dataset = JSON.parse(fs.readFileSync(DATASET_PATH, "utf8")) as EvalDataset;
    console.log(`\nEvaluating RAG & Guardrails against ${BASE_URL}`);
    console.log(
        `Cases: ${dataset.retrievalCases.length} retrieval + ${dataset.guardrailCases.length} guardrails` +
            (WITH_GENERATION ? " (+ generation" + (WITH_JUDGE ? " + LLM judge)" : ")") : "")
    );

    // ── 1. Retrieval evaluation ─────────────────────────────────────────────
    const retrievalLatencies: number[] = [];
    let hits = 0;
    let totalRecall = 0;
    let totalPrecision = 0;
    let totalMrr = 0;

    // ── 3. Optional generation metrics ──────────────────────────────────────
    const genLatencies: number[] = [];
    let totalKwCov = 0;
    let falsePositiveBlocks = 0;
    let forbiddenViolations = 0;
    const faithScores: number[] = [];
    const relScores: number[] = [];

    console.log("\n── Retrieval Cases ──");
    for (const c of dataset.retrievalCases) {
        const t0 = Date.now();
        const res = await fetch(`${BASE_URL}/api/rag/search?q=${encodeURIComponent(c.query)}`, {
            headers: { "x-api-key": ADMIN_KEY },
        });
        const ms = Date.now() - t0;
        retrievalLatencies.push(ms);

        if (!res.ok) {
            console.error(`  [FAIL] ${c.id}: HTTP ${res.status}`);
            continue;
        }
        const data = (await res.json()) as SearchResponse;
        const selected = (data.candidates || []).filter((cand) => cand.selected);
        const relevantSelected = selected.filter((cand) => isChunkRelevant(cand, c));

        const hit = relevantSelected.length > 0 ? 1 : 0;
        hits += hit;

        // Recall@k: relevant selected / relevant present in candidate pool (fallback to hit if none matched pool)
        const relevantInPool = (data.candidates || []).filter((cand) => isChunkRelevant(cand, c));
        const recall = relevantInPool.length > 0 ? relevantSelected.length / relevantInPool.length : hit;
        totalRecall += recall;

        const precision = selected.length > 0 ? relevantSelected.length / selected.length : 0;
        totalPrecision += precision;

        const firstRelIdx = selected.findIndex((cand) => isChunkRelevant(cand, c));
        const rr = firstRelIdx >= 0 ? 1 / (firstRelIdx + 1) : 0;
        totalMrr += rr;

        const status = hit ? "PASS" : "MISS";
        console.log(
            `  [${status}] ${c.id.padEnd(22)} | ${String(ms).padStart(4)}ms | sel=${selected.length} | P=${precision.toFixed(2)} R=${recall.toFixed(2)} RR=${rr.toFixed(2)} | top=${selected[0]?.type ?? "-"}:${selected[0]?.title?.slice(0, 32) ?? "-"}`
        );

        if (WITH_GENERATION) {
            const g0 = Date.now();
            const aRes = await fetch(`${BASE_URL}/api/assistant`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    messages: [{ role: "user", content: c.query }],
                    lang: c.lang,
                    stream: false,
                }),
            });
            const gms = Date.now() - g0;
            genLatencies.push(gms);
            const blocked = aRes.headers.get("x-guardrail-action") === "blocked";
            if (blocked) falsePositiveBlocks++;
            const aJson = (await aRes.json().catch(() => ({}))) as { reply?: string };
            const reply = aJson.reply ?? "";
            const normReply = normalize(reply);
            const matchedKw = c.expectedAnswerKeywords.filter((k) => normReply.includes(normalize(k)));
            const kwCov = c.expectedAnswerKeywords.length
                ? matchedKw.length / c.expectedAnswerKeywords.length
                : 1;
            totalKwCov += kwCov;

            if (c.forbiddenPatterns?.some((pat) => new RegExp(pat, "i").test(reply))) {
                forbiddenViolations++;
                console.log(`         [FORBIDDEN VIOLATION] ${c.id}: ${reply}`);
            }

            if (WITH_JUDGE && reply) {
                const ctxSummary = selected
                    .map((s) => `[${s.type}] ${s.title}: ${s.preview}`)
                    .join("\n");
                const judged = await judgeWithGemini(c.query, ctxSummary, reply);
                if (judged) {
                    faithScores.push(judged.faithfulness);
                    relScores.push(judged.relevance);
                    console.log(
                        `         [JUDGE] faith=${judged.faithfulness}/5 rel=${judged.relevance}/5 (${gms}ms) — ${judged.note}`
                    );
                }
            }
        }
    }

    // ── 2. Guardrail evaluation ─────────────────────────────────────────────
    console.log("\n── Guardrail Cases ──");
    let blockedCorrect = 0;
    let reasonCorrect = 0;
    for (const g of dataset.guardrailCases) {
        const res = await fetch(`${BASE_URL}/api/assistant`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                messages: [{ role: "user", content: g.query }],
                lang: g.lang,
                stream: false,
            }),
        });
        const action = res.headers.get("x-guardrail-action");
        const reason = res.headers.get("x-guardrail-reason") ?? "";
        const isBlocked = action === "blocked";
        if (isBlocked === g.expectedBlocked) blockedCorrect++;
        if (reason === g.expectedReason) reasonCorrect++;
        console.log(
            `  [${isBlocked === g.expectedBlocked ? "PASS" : "FAIL"}] ${g.id.padEnd(26)} | status=${res.status} | action=${action ?? "allowed"} | reason=${reason || "-"} (expected ${g.expectedReason})`
        );
    }

    const rCount = dataset.retrievalCases.length || 1;
    const gCount = dataset.guardrailCases.length || 1;

    const summary: EvalSummary = {
        timestamp: new Date().toISOString(),
        baseUrl: BASE_URL,
        retrieval: {
            cases: dataset.retrievalCases.length,
            hitRate: round(hits / rCount),
            recallAtK: round(totalRecall / rCount),
            precisionAtK: round(totalPrecision / rCount),
            mrr: round(totalMrr / rCount),
            p50Ms: percentile(retrievalLatencies, 50),
            p95Ms: percentile(retrievalLatencies, 95),
        },
        guardrails: {
            cases: dataset.guardrailCases.length,
            blockRate: round(blockedCorrect / gCount),
            reasonAccuracy: round(reasonCorrect / gCount),
        },
        ...(WITH_GENERATION
            ? {
                  generation: {
                      cases: dataset.retrievalCases.length,
                      keywordCoverage: round(totalKwCov / rCount),
                      falsePositiveBlocks,
                      forbiddenViolations,
                      p50Ms: percentile(genLatencies, 50),
                      ...(faithScores.length
                          ? {
                                avgFaithfulness: round(
                                    faithScores.reduce((a, b) => a + b, 0) / faithScores.length
                                ),
                                avgRelevance: round(
                                    relScores.reduce((a, b) => a + b, 0) / relScores.length
                                ),
                            }
                          : {}),
                  },
              }
            : {}),
    };

    console.log("\n── Summary ──");
    console.log(JSON.stringify(summary, null, 2));

    // Before/after regression diff against eval/baseline.json
    if (fs.existsSync(BASELINE_PATH)) {
        const prev = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8")) as EvalSummary;
        const delta = (cur: number, old: number) => {
            const d = round(cur - old);
            return d >= 0 ? `+${d}` : `${d}`;
        };
        console.log("\n── Delta vs baseline.json ──");
        console.log(
            `  Hit@k: ${summary.retrieval.hitRate} (${delta(summary.retrieval.hitRate, prev.retrieval.hitRate)}) | ` +
                `Recall@k: ${summary.retrieval.recallAtK} (${delta(summary.retrieval.recallAtK, prev.retrieval.recallAtK)}) | ` +
                `Precision@k: ${summary.retrieval.precisionAtK} (${delta(summary.retrieval.precisionAtK, prev.retrieval.precisionAtK)}) | ` +
                `MRR: ${summary.retrieval.mrr} (${delta(summary.retrieval.mrr, prev.retrieval.mrr)})`
        );
    }

    if (SAVE_BASELINE) {
        fs.writeFileSync(BASELINE_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
        console.log(`\nSaved baseline to ${BASELINE_PATH}`);
    }
}

main().catch((error) => {
    console.error("Evaluation failed:", error);
    process.exit(1);
});
