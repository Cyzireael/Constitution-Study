import english from './ui-en.json'

export type Language = 'zh-CN' | 'en'
export const languageStorageKey = 'lgmm.ui.language'

export function readLanguage(): Language {
  try {
    return localStorage.getItem(languageStorageKey) === 'en' ? 'en' : 'zh-CN'
  } catch {
    return 'zh-CN'
  }
}

export type Translate = (text?: string, ...values: unknown[]) => string
const dictionary: Readonly<Record<string,string>> = english

export function translate(language: Language, text = '', ...values: unknown[]) {
  const template = language === 'en' && Object.hasOwn(dictionary, text) ? dictionary[text] : text
  return template.replace(/\{(\d+)\}/g, (placeholder, index) =>
    Number(index) < values.length ? String(values[Number(index)] ?? '') : placeholder)
}
