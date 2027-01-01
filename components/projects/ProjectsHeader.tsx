"use client";
import { useLanguage } from '@/providers/LanguageProvider';
import { PageHeader } from '@/components/layout/PageHeader';

export const ProjectsHeader = () => {
    const { t } = useLanguage();

    return (
        <PageHeader
            title={t.projects.title}
            subtitle={t.projects.description}
        />
    );
};
