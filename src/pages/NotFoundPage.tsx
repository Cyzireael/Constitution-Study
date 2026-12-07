import { useLanguage } from '../core/LanguageContext'
import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'

export function NotFoundPage() {
  const {t} = useLanguage()
  return <><PageHeading english="PAGE NOT FOUND" title={t("这个页面还不存在")} description={t("可以通过左侧导航继续浏览，或返回学习主页。")} /><Link className="button button-primary" to="/">{t("返回学习主页")}</Link></>
}
