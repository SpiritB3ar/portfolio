import type { Metadata } from 'next'
import ExperienceTimeline from '@/components/experience/ExperienceTimeline'
import EducationTimeline from '@/components/experience/EducationTimeline'
import { ExperiencePathProps } from '@/components/experience/ExperienceTimeline'
import { getExperiences, getEducations } from '@/lib/data'
import { ExperienceTitle } from '@/components/experience/ExperienceTitle'
import { CollapsibleSection } from '@/components/layout/CollapsibleSection'
import { serverT } from '@/lib/i18n/server-i18n'

export const metadata: Metadata = {
    title: 'Experience',
    description: 'Professional engineering journey, work history, and academic background.',
    alternates: { canonical: '/experience' },
}

const Experience = async () => {
    const t = await serverT()
    const [experiences, educations] = await Promise.all([
        getExperienceData(),
        getEducations(),
    ]);

    return (
        <div className="flex flex-col">
            <ExperienceTitle />

            <div className="border-b border-border">
                <CollapsibleSection
                    title={t.experience.journeyTitle}
                    subtitle={t.experience.journeySubtitle}
                    defaultOpen
                >
                    {experiences.length > 0 ? (
                        <ExperienceTimeline experiences={experiences} />
                    ) : (
                        <div className="rounded-2xl border border-dashed border-border py-16 text-center">
                            <p className="text-muted-foreground">{t.experience.empty}</p>
                        </div>
                    )}
                </CollapsibleSection>

                {educations && educations.length > 0 && (
                    <CollapsibleSection
                        title={t.experience.educationTitle}
                        subtitle={t.experience.educationSubtitle}
                    >
                        <EducationTimeline educations={educations} />
                    </CollapsibleSection>
                )}
            </div>
        </div>
    )
}

export default Experience

const getExperienceData = async () => {
    const results = await getExperiences();
    const experiences: ExperiencePathProps[] = []
    for (let i of results) {
        const activities: string[] = []
        if (i.inputs?.length > 0) {
            for (let j of i.inputs) {
                activities.push(j.content)
            }
        }
        experiences.push({
            title: i.company || i.name || '',
            position: i.title,
            cover: i.image ?? '',
            company: i.company ?? undefined,
            clientLogo: i.clientImage ?? undefined,
            description: i.description ?? undefined,
            location: i.location ?? undefined,
            technologies: i.technologies,
            activities,
            startDate: i.startDate.toISOString(),
            endDate: i.endDate?.toISOString() ?? ''
        })
    }

    return experiences;
}
