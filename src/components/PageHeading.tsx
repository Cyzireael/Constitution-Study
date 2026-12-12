import { useLanguage } from '../core/LanguageContext'

interface PageHeadingProps {
  english: string
  title: string
  description?: string
}

export function PageHeading({ english, title, description }: PageHeadingProps) {
  const { language } = useLanguage()
  return (
    <div className="page-heading">
      {language === 'en' && english.toLowerCase() !== title.toLowerCase() && <div className="eyebrow">{english}</div>}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
  )
}
