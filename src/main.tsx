import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './app/App'
import { SubjectProvider } from './core/SubjectContext'
import { LanguageProvider } from './core/LanguageContext'
import { ThemeProvider } from './core/ThemeContext'
import './styles/global.css'
import './styles/study.css'
import './styles/reader-chrome.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <LanguageProvider><ThemeProvider><SubjectProvider><App /></SubjectProvider></ThemeProvider></LanguageProvider>
    </HashRouter>
  </React.StrictMode>,
)
