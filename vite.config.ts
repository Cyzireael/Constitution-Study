import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { verifyPublicKnowledge } from './scripts/production-knowledge'
import { appConfig } from './src/config/app'
import { buildThemeBootstrapScript } from './src/core/themeBootstrap'

function appMetadataPlugin(): Plugin {
  return {
    name: 'app-metadata',
    transformIndexHtml(html) {
      const safeName = appConfig.displayName.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
      const safeDescription = appConfig.description.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
      return {
        html: html.replace('__APP_NAME__', safeName).replace('__APP_DESCRIPTION__', safeDescription),
        tags: [{ tag: 'script', children: buildThemeBootstrapScript(), injectTo: 'head-prepend' }],
      }
    },
  }
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/Constitution-Study/' : '/',
  publicDir: 'pages-public',
  plugins: [react(), appMetadataPlugin(), {
    name: 'verified-public-knowledge', apply: 'build',
    async buildStart() { await verifyPublicKnowledge() },
  }],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
}))
