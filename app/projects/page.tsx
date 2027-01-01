import type { Metadata } from 'next'
import { getProjects } from '@/lib/data'
import { ProjectsHeader } from '@/components/projects/ProjectsHeader'
import { ProjectsCatalog } from '@/components/projects/ProjectsCatalog'
import { serverT } from '@/lib/i18n/server-i18n'

export const metadata: Metadata = {
    title: 'Projects',
    description: 'Selected software engineering projects across backend systems, cloud architecture, frontend, and AI.',
    alternates: { canonical: '/projects' },
}

const Projects = async () => {
    const t = await serverT()
    const projects = await getProjects()

    // Compute dynamic stats
    const totalProjects = projects?.length || 0;
    const allTechs = new Set<string>();
    const allCategories = new Set<string>();
    projects?.forEach(p => {
        (p.technologies || []).forEach(tech => allTechs.add(tech));
        (p.tools || []).forEach(tool => { if (tool?.name) allTechs.add(tool.name); });
        if (p.category) allCategories.add(p.category);
    });

    const stats = [
        { value: `${totalProjects}`, label: t.projects.statProjects },
        { value: `${allTechs.size}+`, label: t.projects.technologies },
        { value: `${allCategories.size}`, label: t.projects.statCategories },
        { value: '5+', label: t.projects.statYears },
    ];

    return (
        <div className="space-y-14 sm:space-y-16">
            {/* Hero */}
            <ProjectsHeader />

            {/* Stats */}
            <div className="grid grid-cols-2 gap-y-8 md:grid-cols-4 md:divide-x md:divide-border">
                {stats.map((stat) => (
                    <div key={stat.label} className="px-2 text-center md:px-6">
                        <p className="text-2xl font-bold text-foreground sm:text-3xl">{stat.value}</p>
                        <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                            {stat.label}
                        </p>
                    </div>
                ))}
            </div>

            {/* Filterable Projects Catalog */}
            <ProjectsCatalog projects={projects || []} />
        </div>
    )
}

export default Projects
