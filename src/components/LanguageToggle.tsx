import { useLanguage } from '../core/LanguageContext'
import './language-toggle.css'

export function LanguageToggle() {
  const {language,setLanguage,t} = useLanguage()
  return <div className="language-toggle" role="group" aria-label={t('界面语言')}>
    <button type="button" title="简体中文" lang="zh-CN" aria-label="简体中文" aria-pressed={language==='zh-CN'} onClick={()=>setLanguage('zh-CN')}>中</button>
    <button type="button" title="English" lang="en" aria-label="English" aria-pressed={language==='en'} onClick={()=>setLanguage('en')}>EN</button>
  </div>
}
