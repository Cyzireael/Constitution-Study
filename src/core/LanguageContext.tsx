import { createContext, useContext, useCallback, useEffect, useState, type ReactNode } from 'react'
import { languageStorageKey, readLanguage, translate, type Language, type Translate } from './ui-language'

const Context = createContext<{ language: Language; setLanguage: (value: Language) => void; t: Translate } | null>(null)

export function LanguageProvider({children}: {children: ReactNode}) {
  const [language,setLanguage] = useState<Language>(readLanguage)
  useEffect(() => {
    document.documentElement.lang = language
    try { localStorage.setItem(languageStorageKey, language) } catch { /* The current session still uses the selected language. */ }
  },[language])
  const t = useCallback<Translate>((text, ...values) => translate(language, text, ...values), [language])
  return <Context.Provider value={{language,setLanguage,t}}>{children}</Context.Provider>
}

export function useLanguage() {
  const value = useContext(Context)
  if (!value) throw new Error('LanguageProvider is required')
  return value
}
