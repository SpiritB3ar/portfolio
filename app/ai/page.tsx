import type { Metadata } from 'next';
import { getSkillCategories } from '@/lib/data';
import { AiHeader } from '@/components/ai/AiHeader';
import { AiDemo } from '@/components/ai/AiDemo';
import { AiHow } from '@/components/ai/AiHow';
import { AiStack } from '@/components/ai/AiStack';

export const metadata: Metadata = {
    title: 'AI Engineering',
    description: 'Production AI architecture powering this portfolio: RAG with Cloudflare Vectorize, Workers AI, and guardrails.',
    alternates: { canonical: '/ai' },
};

const AI_CATEGORY_SLUG = 'ai-machine-learning';

const AI = async () => {
    const skillCategories = await getSkillCategories();
    const aiCategory = skillCategories?.find(
        (c) => c.slug === AI_CATEGORY_SLUG || c.name.toLowerCase().includes('ai')
    ) ?? null;

    return (
        <div className="flex flex-col">
            <AiHeader />
            <AiDemo />
            <AiHow />
            <AiStack aiCategory={aiCategory} />
        </div>
    );
};

export default AI;
