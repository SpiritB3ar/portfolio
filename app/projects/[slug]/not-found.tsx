import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { serverT } from "@/lib/i18n/server-i18n";

export default async function ProjectNotFound() {
    const t = await serverT();

    return (
        <section className="relative z-10 flex min-h-[60dvh] flex-col items-start justify-center gap-5 py-24">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-brand-medium dark:text-brand-green">
                404
            </p>
            <h1 className="font-poiret text-4xl font-bold tracking-tight text-foreground md:text-5xl">
                {t.projects.notFound}
            </h1>
            <p className="max-w-md text-base leading-relaxed text-muted-foreground">
                {t.projects.notFoundHint}
            </p>
            <Link
                href="/projects"
                className="focus-ring mt-2 inline-flex items-center gap-2 rounded-full border border-border bg-card px-6 py-3 text-sm font-medium text-foreground transition-colors hover:border-brand-green hover:text-brand-medium dark:hover:border-brand-green dark:hover:text-brand-green"
            >
                <ArrowLeft className="h-4 w-4" />
                {t.projects.backToProjects}
            </Link>
        </section>
    );
}
