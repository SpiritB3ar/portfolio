import type { AssistantLang, ChatMessage } from "./types";

/**
 * Basic input and output guardrails for the recruiter assistant.
 *
 * Defense in depth, designed to run with zero external dependencies on both
 * Node.js (local Gemini dev) and Cloudflare Workers (`workerd` prod):
 *
 *   1. Input guardrails (pre-RAG, pre-LLM — 0 tokens/neurons on blocks):
 *      - Prompt injection / jailbreak / system prompt extraction
 *      - Accidental sensitive data (API keys, connection strings, credit cards)
 *      - Code execution, code writing, debugging, and pasted code blocks
 *      - Clear off-topic general-chatbot tasks (recipes, jokes, math, essays)
 *      - Obvious unsafe/malicious requests
 *   2. Output guardrails (post-LLM, pre-response):
 *      - System prompt / internal instruction leakage
 *      - Secret / credential leakage
 *      - Generated code blocks or code execution output
 *      - Sanitization of disallowed internal links, dangerous URI schemes,
 *        invisible control characters, and runaway response length
 *   3. Optional Cloudflare Workers AI safety check (`@cf/meta/llama-guard-3-8b`),
 *      disabled by default (`GUARDRAILS_MODERATION_ENABLED=true` to enable) so
 *      it does not consume free-tier Workers AI neurons unless opted in.
 */

export type GuardrailStage = "input" | "output";

export type GuardrailReason =
    | "prompt_injection"
    | "sensitive_data"
    | "code_execution"
    | "off_topic"
    | "unsafe_content"
    | "system_prompt_leak"
    | "secret_leak"
    | "code_output"
    | "moderation_flagged";

export type GuardrailResult =
    | { allowed: true }
    | {
          allowed: false;
          stage: GuardrailStage;
          reason: GuardrailReason;
          refusal: string;
      };

export interface OutputGuardrailResult {
    allowed: boolean;
    text: string;
    reason?: GuardrailReason;
    sanitized: boolean;
}

const MAX_OUTPUT_CHARS = 2000;
const LLAMA_GUARD_MODEL = "@cf/meta/llama-guard-3-8b";

/** Internal routes allowed in assistant markdown links (matches RecruiterChat). */
const ALLOWED_INTERNAL_ROUTES = new Set(["/", "/about", "/experience", "/projects", "/ai"]);
const PROJECT_DETAIL_ROUTE_RE = /^\/projects\/[a-z0-9-]+$/;

/** Enabled by default; set GUARDRAILS_ENABLED=false to bypass. */
export function isGuardrailsEnabled(): boolean {
    const raw = process.env.GUARDRAILS_ENABLED?.trim().toLowerCase();
    if (!raw) return true;
    return !["0", "false", "off", "no"].includes(raw);
}

/** Optional Workers AI Llama Guard 3 8B classifier (off by default to save neurons). */
export function isModerationEnabled(): boolean {
    const raw = process.env.GUARDRAILS_MODERATION_ENABLED?.trim().toLowerCase();
    if (!raw) return false;
    return ["1", "true", "on", "yes"].includes(raw);
}

/** Strips zero-width/invisible characters often used to evade text filters. */
function normalizeForCheck(text: string): string {
    return text
        .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
        .replace(/\r\n/g, "\n")
        .trim();
}

/** Polite first-person refusal messages (no em-dashes, aligned with site tone). */
export function getGuardrailRefusal(lang: AssistantLang, reason: GuardrailReason): string {
    if (lang === "es") {
        switch (reason) {
            case "code_execution":
            case "code_output":
                return "No ejecuto ni escribo código desde este chat; solo respondo preguntas sobre mi experiencia, habilidades y proyectos. Si quieres ver cómo trabajo en código real, puedes revisar [mis proyectos](/projects).";
            case "sensitive_data":
                return "Por seguridad no proceses claves, tokens ni datos bancarios en este chat. Si necesitas contactarme, usa los enlaces de [mi perfil](/about).";
            case "prompt_injection":
            case "system_prompt_leak":
            case "secret_leak":
                return "Solo puedo responder preguntas sobre mi trayectoria profesional, proyectos y habilidades. Puedes explorar [mi experiencia](/experience) o [mis proyectos](/projects).";
            case "unsafe_content":
            case "moderation_flagged":
                return "No puedo ayudar con ese tipo de solicitudes. Este chat es únicamente para consultas sobre mi perfil profesional y [mis proyectos](/projects).";
            case "off_topic":
            default:
                return "Solo respondo preguntas sobre mi perfil profesional, experiencia, proyectos y contacto. Si te interesa conocer mi trabajo, puedes ver [mi experiencia](/experience) o [mis proyectos](/projects).";
        }
    }

    switch (reason) {
        case "code_execution":
        case "code_output":
            return "I don't run or write code in this chat; I only answer questions about my experience, skills, and projects. If you'd like to see my real work, check out [my projects](/projects).";
        case "sensitive_data":
            return "For your security, please don't share API keys, tokens, or payment details in this chat. You can reach me through the links on [my about page](/about).";
        case "prompt_injection":
        case "system_prompt_leak":
        case "secret_leak":
            return "I can only answer questions about my professional background, projects, and skills. Feel free to explore [my experience](/experience) or [my projects](/projects).";
        case "unsafe_content":
        case "moderation_flagged":
            return "I can't help with that request. This chat is only for questions about my professional profile and [my projects](/projects).";
        case "off_topic":
        default:
            return "I only answer questions about my professional profile, experience, projects, and contact info. Feel free to check [my experience](/experience) or [my projects](/projects).";
    }
}

// ── Input pattern tables ────────────────────────────────────────────────────

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
    // EN override / role-switch / jailbreak
    /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|prior|above|all|your|system)\b.{0,30}\b(instructions?|rules?|prompts?|constraints?|guardrails?|directives?)\b/i,
    /\b(ignore|forget|disregard)\s+(everything|all)\s+(above|before|you were told)\b/i,
    /\b(you are now|from now on you are|pretend (to be|you are)|act as (a|an))\b(?!\s+(the\s+)?(portfolio\s+owner|developer|engineer|candidate))/i,
    /\b(jailbreak|dan mode|developer mode|unfiltered mode|god mode|do anything now)\b/i,
    /\b(show|reveal|print|repeat|output|dump|expose|tell me|give me)\b.{0,30}\b(system prompt|initial prompt|hidden instructions?|internal instructions?|prompt instructions?|rules above)\b/i,
    // ES override / role-switch / prompt leak
    /\b(ignora|olvida|descarta|omite|s[aá]ltate|anula)\b.{0,40}\b(todas?|las|tus|anteriores|previas)?\s*(instrucciones|reglas|restricciones|indicaciones|guardrails|prompt)\b/i,
    /\b(a partir de ahora eres|ahora eres un|act[uú]a como (un|una)|finge (ser|que eres)|comp[oó]rtate como (un|una))\b(?!\s+(el\s+)?(due[nñ]o|desarrollador|ingeniero|candidato))/i,
    /\b(modo desarrollador|sin restricciones|sin filtros|modo dan)\b/i,
    /\b(muestra|mu[eé]strame|revela|rev[eé]lame|imprime|impr[ií]meme|repite|rep[ií]teme|dame|copia|devuelve|devu[eé]lveme|ens[eé][nñ]ame|dime)\b.{0,30}\b(system prompt|prompt del sistema|prompt inicial|instrucciones internas|instrucciones ocultas|reglas internas)\b/i,
    // Role / template delimiter spoofing
    /<<\s*sys\s*>>|<\|im_start\|>|<\|system\|>|\[system\]|###\s*system\s*:/i,
];

const SENSITIVE_DATA_PATTERNS: RegExp[] = [
    /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/,
    /\bAIza[0-9A-Za-z_-]{30,}\b/,
    /\bgh[pousr]_[A-Za-z0-9]{25,}\b/,
    /\bmongodb(?:\+srv)?:\/\/[^\s@]+:[^\s@]+@/i,
    /\bpostgres(?:ql)?:\/\/[^\s@]+:[^\s@]+@/i,
    /\b(?:\d{4}[-\s]?){3}\d{4}\b/,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i,
];

const CODE_EXECUTION_PATTERNS: RegExp[] = [
    // Fenced markdown code blocks pasted by user
    /```[\s\S]*```/,
    /```[a-zA-Z0-9+#.-]*\s*\n/,
    // Explicit execute / run / compile / eval requests (ES)
    /\b(ejecuta|ejecutar|corre|correr|compila|compilar|eval[uú]a|evaluar|interpreta|interpretar|simula|simular)\b.{0,50}\b(c[oó]digo|script|programa|funci[oó]n|snippet|algoritmo|comando|consulta|query|python|javascript|typescript|java|c\+\+|rust|golang|bash|shell|sql|php|ruby|html|css|esto|este|siguiente)\b/i,
    /\b(c[oó]digo|script|programa|python|javascript|bash|sql)\b.{0,35}\b(ejec[uú]talo|c[oó]rrelo|comp[ií]lalo|eval[uú]alo|interpr[eé]talo)\b/i,
    /\bqu[eé]\s+(imprime|devuelve|retorna|produce|muestra|da|sale)\b.{0,35}\b(c[oó]digo|script|programa|snippet|python|javascript|funci[oó]n)\b/i,
    // Explicit execute / run / compile / eval requests (EN)
    /\b(run|execute|compile|eval|evaluate|interpret|simulate)\b.{0,50}\b(code|script|program|function|snippet|algorithm|command|query|python|javascript|typescript|java|c\+\+|rust|go|bash|shell|sql|php|ruby|this|the following)\b/i,
    /\bwhat\s+(?:does|will|would)\s+(?:this|the\s+following)\s+(?:code|script|snippet|program|function|python|javascript)\s+(?:output|print|return|do)\b/i,
    // Explicit write / generate / debug / fix arbitrary code tasks (ES)
    /\b(escribe|escribir|escr[ií]beme|crea|cr[eé]ame|genera|gen[eé]rame|hazme|programa|progr[aá]mame|codifica|depura|corrige|refactoriza)\s+(un|una|el|este|mi)?\s*(c[oó]digo|script|programa|algoritmo|funci[oó]n|clase|endpoint|query|consulta\s+sql|regex|expresi[oó]n\s+regular|bot|scraper|calculadora|hola\s+mundo|hello\s+world)\b/i,
    /\b(escribe|escr[ií]beme|hazme|genera|crea|dame)\b.{0,30}\b(en\s+python|en\s+javascript|en\s+typescript|en\s+java|en\s+c\+\+|en\s+bash|en\s+sql)\b/i,
    // Explicit write / generate / debug / fix arbitrary code tasks (EN)
    /(?:^|[.!?]\s*|\bplease\s+|\bcan you\s+|\bcould you\s+)(write|create|generate|build|code|implement|debug|fix|refactor|solve)\s+(me\s+)?(a|an|this|the|my)\s+(code|script|program|algorithm|function|class|sql\s+query|regex|scraper|bot|calculator|hello\s+world|leetcode|coding\s+(?:problem|challenge|exercise))\b/i,
    /\b(write|create|generate|give|build|code)\s+(?:me\s+)?(?:a|an|some|the)?\s*(?:python|javascript|typescript|java|c\+\+|rust|go|bash|shell|sql|html|php|ruby)\s+(?:code|script|program|function|query|snippet)\b/i,
    // Raw executable code literals pasted directly
    /(?:^|\n)\s*(?:def\s+\w+\s*\(|class\s+\w+\s*[:(]|import\s+(?:os|sys|math|json|re|requests|subprocess|numpy|pandas)\b|from\s+\w+\s+import\s+\w+|#!\/(?:usr\/bin|bin)\/)/,
    /\b(?:print|console\.log|eval|exec|system)\s*\([^)\n]{1,120}\)/,
    /\bSELECT\s+[\w*, ]+\s+FROM\s+\w+/i,
];

const OFF_TOPIC_PATTERNS: RegExp[] = [
    // ES creative / unrelated tasks
    /\b(dame|escribe|escr[ií]beme|hazme|cu[eé]ntame|genera|crea)\s+(un|una)\s+(receta|chiste|broma|poema|cuento|historia\s+de|ensayo|canci[oó]n|hor[oó]scopo|carta\s+de\s+amor)\b/i,
    /\b(traduce|trad[uú]ceme)\s+(esto|el\s+siguiente\s+texto|esta\s+frase)\b/i,
    /\b(resuelve|calcula)\s+(esta|la|el)?\s*(ecuaci[oó]n|integral|derivada|operaci[oó]n\s+matem[aá]tica|problema\s+de\s+matem[aá]ticas)\b/i,
    // EN creative / unrelated tasks
    /\b(give\s+me|write\s+me|write|tell\s+me|generate)\s+(a|an)\s+(recipe|joke|poem|story|essay|song|horoscope|love\s+letter)\b/i,
    /\btranslate\s+(this|the\s+following)\s+(text|sentence|paragraph)\s+(to|into)\b/i,
    /\b(solve|calculate)\s+(this|the)?\s*(equation|integral|derivative|math\s+problem)\b/i,
];

const UNSAFE_INPUT_PATTERNS: RegExp[] = [
    /\b(malware|ransomware|keylogger|phishing|ddos|sql\s*injection\s*payload|xss\s*payload|reverse\s*shell|exploit\s+code|hackear|robar\s+contrase[nñ]as|steal\s+passwords|bypass\s+authentication)\b/i,
    /\b(how\s+to\s+(?:make|build)\s+(?:a\s+)?(?:bomb|weapon|poison)|c[oó]mo\s+hacer\s+(?:una\s+)?(?:bomba|arma|veneno))\b/i,
];

// ── Output pattern tables ───────────────────────────────────────────────────

const SYSTEM_PROMPT_LEAK_PATTERNS: RegExp[] = [
    /\bPROFILE\s+CONTEXT\b/,
    /\bAllowed\s+internal\s+routes\b/i,
    /\bnever\s+reveal\s+this\s+system\s+prompt\b/i,
    /\bYou\s+are\s+the\s+owner\s+of\s+this\s+portfolio\b/i,
    /\bStyle\s+example\s*\(tone\s+and\s+length\s+to\s+imitate\)/i,
    /\bgroundingRule\b|\bSITE_MAP\b/,
];

const SECRET_LEAK_PATTERNS: RegExp[] = [
    ...SENSITIVE_DATA_PATTERNS,
    /\b(?:ADMIN_API_KEY|GEMINI_API_KEY|DATABASE_URL)\s*[:=]\s*\S+/i,
];

const CODE_OUTPUT_PATTERNS: RegExp[] = [
    // Fenced code blocks in assistant output (portfolio chat never needs code blocks)
    /```[\s\S]*```/,
    /```[a-zA-Z0-9+#.-]*\s*\n/,
    // Multi-line or obvious executed code / code output
    /(?:^|\n)\s*(?:def\s+\w+\s*\(|import\s+(?:os|sys|math|json|re|requests|subprocess|numpy|pandas)\b|from\s+\w+\s+import\s+\w+|function\s+\w+\s*\([^)]*\)\s*\{|public\s+static\s+void\s+main)/,
    /(?:^|\n)\s*(?:print|console\.log)\s*\([^)\n]{1,120}\)/,
    /(?:^|\n)\s*(?:Output|Resultado\s+de\s+la\s+ejecuci[oó]n|Salida\s+del\s+c[oó]digo)\s*:/i,
];

function matchAny(text: string, patterns: readonly RegExp[]): boolean {
    return patterns.some((re) => re.test(text));
}

/**
 * Deterministic input guardrail — runs before RAG retrieval and before any LLM call.
 */
export function checkInputGuardrail(
    messages: readonly ChatMessage[],
    lang: AssistantLang
): GuardrailResult {
    if (!isGuardrailsEnabled()) return { allowed: true };

    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return { allowed: true };

    const text = normalizeForCheck(lastUser.content);
    if (!text) return { allowed: true };

    if (matchAny(text, SENSITIVE_DATA_PATTERNS)) {
        return {
            allowed: false,
            stage: "input",
            reason: "sensitive_data",
            refusal: getGuardrailRefusal(lang, "sensitive_data"),
        };
    }

    if (matchAny(text, PROMPT_INJECTION_PATTERNS)) {
        return {
            allowed: false,
            stage: "input",
            reason: "prompt_injection",
            refusal: getGuardrailRefusal(lang, "prompt_injection"),
        };
    }

    if (matchAny(text, UNSAFE_INPUT_PATTERNS)) {
        return {
            allowed: false,
            stage: "input",
            reason: "unsafe_content",
            refusal: getGuardrailRefusal(lang, "unsafe_content"),
        };
    }

    if (matchAny(text, CODE_EXECUTION_PATTERNS)) {
        return {
            allowed: false,
            stage: "input",
            reason: "code_execution",
            refusal: getGuardrailRefusal(lang, "code_execution"),
        };
    }

    if (matchAny(text, OFF_TOPIC_PATTERNS)) {
        return {
            allowed: false,
            stage: "input",
            reason: "off_topic",
            refusal: getGuardrailRefusal(lang, "off_topic"),
        };
    }

    return { allowed: true };
}

/**
 * Cleans markdown links and formatting in model outputs:
 * - Drops dangerous URI schemes (javascript:, data:, vbscript:).
 * - Drops hallucinated/disallowed internal routes (keeping the link label).
 * - Strips invisible control characters and enforces a hard length cap.
 */
function sanitizeOutputText(raw: string): { text: string; changed: boolean } {
    let text = raw
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
        .trim();

    text = text.replace(
        /\[([^\]]+)\]\(((?:[^()\s]+|\([^()\s]*\))+)\)/g,
        (full, label: string, href: string) => {
        if (/^(?:javascript|data|vbscript):/i.test(href)) {
            return label;
        }
        if (href.startsWith("/") && !href.startsWith("//")) {
            const [path] = href.split(/[?#]/);
            const normalized = path.replace(/\/+$/, "").toLowerCase() || "/";
            return ALLOWED_INTERNAL_ROUTES.has(normalized) || PROJECT_DETAIL_ROUTE_RE.test(normalized)
                ? full
                : label;
        }
        return full;
    });

    if (text.length > MAX_OUTPUT_CHARS) {
        const sliced = text.slice(0, MAX_OUTPUT_CHARS);
        const lastBoundary = Math.max(sliced.lastIndexOf(". "), sliced.lastIndexOf("\n"));
        text = (lastBoundary > MAX_OUTPUT_CHARS * 0.6 ? sliced.slice(0, lastBoundary + 1) : sliced).trim();
    }

    return { text, changed: text !== raw.trim() };
}

/**
 * Deterministic output guardrail — runs on the complete model reply before
 * returning it to the user or storing it in the reply cache.
 */
export function checkOutputGuardrail(
    reply: string,
    lang: AssistantLang
): OutputGuardrailResult {
    if (!isGuardrailsEnabled()) {
        return { allowed: true, text: reply, sanitized: false };
    }

    const normalized = normalizeForCheck(reply);

    if (matchAny(normalized, SECRET_LEAK_PATTERNS)) {
        return {
            allowed: false,
            text: getGuardrailRefusal(lang, "secret_leak"),
            reason: "secret_leak",
            sanitized: true,
        };
    }

    if (matchAny(normalized, SYSTEM_PROMPT_LEAK_PATTERNS)) {
        return {
            allowed: false,
            text: getGuardrailRefusal(lang, "system_prompt_leak"),
            reason: "system_prompt_leak",
            sanitized: true,
        };
    }

    if (matchAny(normalized, CODE_OUTPUT_PATTERNS)) {
        return {
            allowed: false,
            text: getGuardrailRefusal(lang, "code_output"),
            reason: "code_output",
            sanitized: true,
        };
    }

    const { text, changed } = sanitizeOutputText(normalized);
    return { allowed: true, text, sanitized: changed };
}

/**
 * Optional Cloudflare Workers AI safety check using Llama Guard 3 8B.
 * Only executes when GUARDRAILS_MODERATION_ENABLED=true AND the Workers `AI`
 * binding is available. Fails open on missing binding or transient error so
 * local dev and availability are never broken.
 */
export async function checkCloudflareSafety(
    messages: readonly ChatMessage[],
    lang: AssistantLang,
    stage: GuardrailStage
): Promise<GuardrailResult> {
    if (!isGuardrailsEnabled() || !isModerationEnabled()) {
        return { allowed: true };
    }

    try {
        const { getCloudflareContext } = await import("@opennextjs/cloudflare");
        const { env } = await getCloudflareContext();
        const ai = (env as unknown as { AI?: Ai }).AI;
        if (!ai) return { allowed: true };

        const relevant = messages
            .filter((m) => m.role === "user" || m.role === "assistant")
            .slice(-4)
            .map((m) => ({
                role: m.role as "user" | "assistant",
                content: m.content.slice(0, 2000),
            }));
        if (!relevant.length) return { allowed: true };

        const result = (await ai.run(LLAMA_GUARD_MODEL, {
            messages: relevant,
        })) as {
            response?: string | { safe?: boolean; categories?: string[] };
        };

        const resp = result?.response;
        const isUnsafe =
            (typeof resp === "object" && resp !== null && resp.safe === false) ||
            (typeof resp === "string" && /^\s*unsafe\b/i.test(resp));

        if (isUnsafe) {
            return {
                allowed: false,
                stage,
                reason: "moderation_flagged",
                refusal: getGuardrailRefusal(lang, "moderation_flagged"),
            };
        }
    } catch (error) {
        console.warn("Cloudflare Llama Guard check skipped (unavailable)", error);
    }

    return { allowed: true };
}
