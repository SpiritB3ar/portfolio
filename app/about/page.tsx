import type { Metadata } from 'next'
import { getAboutParagraphs, getSkillCategories } from '@/lib/data'
import AboutBody from '@/components/about/AboutBody'

export const metadata: Metadata = {
  title: 'About',
  description: 'Background, engineering experience, and technical skills across backend, cloud, frontend, and AI.',
  alternates: { canonical: '/about' },
}

const About = async () => {
  const paragraphs = await getAboutParagraphs()
  const skillCategories = await getSkillCategories()

  return (
    <>
      <AboutBody paragraphs={paragraphs} skillCategories={skillCategories} />
    </>
  )
}

export default About
