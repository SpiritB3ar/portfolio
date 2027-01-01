/**
 * Lightweight lexical scoring used to build a hybrid retriever on top of
 * Vectorize semantic recall.
 *
 * Why: Workers AI's only reranker (`@cf/baai/bge-reranker-base`) is trained for
 * English/Chinese and degraded ranking on this mostly-Spanish profile (it even
 * dropped the right project/education chunks). A deterministic token-overlap
 * boost using the stored vector metadata (`type`, `title`, `slug`, `text`)
 * costs no extra AI call, works for Spanish and English queries alike, and
 * lifts chunks that literally mention what the recruiter asked for.
 */

const STOPWORDS = new Set([
    // es: function words and filler verbs common in recruiter questions
    "que", "con", "por", "para", "como", "cual", "cuales", "donde", "cuando",
    "cuanto", "cuanta", "cuantos", "cuantas", "quien", "quienes", "tienes", "tiene",
    "tengo", "tienen", "hay", "has", "han", "haber", "sobre", "entre", "desde",
    "hasta", "mas", "muy", "pero", "sin", "este", "esta", "estos", "estas", "ese",
    "esa", "esos", "esas", "sus", "tus", "mis", "nuestros", "los", "las", "del",
    "una", "uno", "unos", "unas", "eres", "soy", "fue", "son", "porque", "tambien",
    "puedo", "puedes", "podria", "podrias", "sabes", "sabe", "conoces", "conoce",
    "hablame", "dime", "cuentame", "muestrame", "explicame", "describeme",
    "usaste", "usas", "usado", "usada", "usados", "usadas", "utilizaste",
    "utilizas", "utilizado", "utilizada",
    // en
    "the", "and", "for", "you", "your", "yours", "what", "which", "with", "have",
    "had", "how", "can", "could", "would", "should", "are", "was", "were", "been",
    "being", "this", "that", "these", "those", "about", "from", "into", "over",
    "under", "more", "most", "some", "any", "all", "not", "but", "use", "used",
    "using", "does", "did", "tell", "give", "please", "know", "like", "want",
    "need", "something", "anything", "where",
]);

/**
 * Query-side expansion to the canonical English tokens used by the corpus
 * metadata (`type`, `title`, and the English labels in the chunk text). Keeps
 * the boost cross-lingual without embedding a model: `proyecto` matches the
 * `project` type, `estudiaste` matches `education`, and so on.
 */
const SYNONYMS: Record<string, readonly string[]> = {
    // education / studies
    estudio: ["education"], estudios: ["education"], estudie: ["education"],
    estudiaste: ["education"], estudiar: ["education"], formacion: ["education"],
    carrera: ["education"], titulo: ["education"], universidad: ["education"],
    education: ["education"], study: ["education"], studies: ["education"],
    studied: ["education"], degree: ["education"], university: ["education"],
    college: ["education"],
    // projects / portfolio
    proyecto: ["project"], proyectos: ["project"], project: ["project"],
    projects: ["project"], portafolio: ["project"], portfolio: ["project"],
    // experience / work
    experiencia: ["experience"], experiencias: ["experience"],
    experience: ["experience"], trabajo: ["experience"], trabajado: ["experience"],
    trabajaste: ["experience"], trabajas: ["experience"], work: ["experience"],
    worked: ["experience"], working: ["experience"], career: ["experience"],
    trayectoria: ["experience"], cargo: ["experience"], puesto: ["experience"],
    // skills / tech / tools
    skill: ["skills"], skills: ["skills"], habilidad: ["skills"],
    habilidades: ["skills"], tecnologia: ["skills"], tecnologias: ["skills"],
    tecnologico: ["skills"], tecnologica: ["skills"], tecnologicos: ["skills"],
    tecnologicas: ["skills"], technology: ["skills"], technologies: ["skills"],
    tech: ["skills"], stack: ["skills"], herramienta: ["skills", "tools"],
    herramientas: ["skills", "tools"], tool: ["skills", "tools"],
    tools: ["skills", "tools"],
    // contact
    contacto: ["contact"], contactar: ["contact"], contactarte: ["contact"],
    contactame: ["contact"], contact: ["contact"], correo: ["contact"],
    email: ["contact"], linkedin: ["contact"], github: ["contact"],
    // profile
    perfil: ["profile"], profile: ["profile"], cv: ["profile"],
    curriculum: ["profile"], resume: ["profile"],
};

const normalize = (text: string): string =>
    text
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");

function rawTokens(text: string): string[] {
    return normalize(text)
        .split(/[^a-z0-9]+/)
        .filter((token) => token.length >= 3);
}

/** Query tokens: stopword-filtered and deduplicated. */
export function queryTokens(query: string): string[] {
    return Array.from(new Set(rawTokens(query).filter((token) => !STOPWORDS.has(token))));
}

/** Exact match = 1; prefix match (plural/inflection) = 0.7. */
function tokenMatch(queryToken: string, docToken: string): number {
    if (queryToken === docToken) return 1;
    if (queryToken.length >= 4 && docToken.length >= 4) {
        if (docToken.startsWith(queryToken) || queryToken.startsWith(docToken)) return 0.7;
    }
    return 0;
}

function bestMatch(variants: readonly string[], tokens: readonly string[]): number {
    let best = 0;
    for (const variant of variants) {
        for (const token of tokens) {
            const match = tokenMatch(variant, token);
            if (match > best) best = match;
            if (best === 1) return 1;
        }
    }
    return best;
}

export interface LexicalFields {
    type?: string | null;
    title?: string | null;
    slug?: string | null;
    text: string;
}

/** Metadata (type/title/slug) matches count more than body matches. */
const TYPE_WEIGHT = 1.2;
const META_WEIGHT = 1.5;
const BODY_WEIGHT = 1;

/**
 * Weighted token coverage in [0, 1.5]: matches in the title/slug count 1.5x,
 * in the type 1.2x and in the body 1x. Query tokens are deduplicated and
 * expanded with bilingual synonyms, so filler wording in the question does not
 * skew the score.
 */
export function lexicalScore(query: string, chunk: LexicalFields): number {
    const tokens = queryTokens(query);
    if (!tokens.length) return 0;

    const typeTokens = rawTokens(chunk.type ?? "");
    const metaTokens = rawTokens(`${chunk.title ?? ""} ${chunk.slug ?? ""}`);
    const bodyTokens = rawTokens(chunk.text);
    if (!typeTokens.length && !metaTokens.length && !bodyTokens.length) return 0;

    let total = 0;
    for (const queryToken of tokens) {
        const variants = [queryToken, ...(SYNONYMS[queryToken] ?? [])];
        const score = Math.max(
            bestMatch(variants, metaTokens) * META_WEIGHT,
            bestMatch(variants, typeTokens) * TYPE_WEIGHT,
            bestMatch(variants, bodyTokens) * BODY_WEIGHT
        );
        total += score;
    }
    return total / tokens.length;
}
