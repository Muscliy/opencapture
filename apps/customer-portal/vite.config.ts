import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  const isExtension = mode === 'extension'
  return {
    base: './',
    envDir: isExtension ? false : undefined,
    plugins: [vue()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: isExtension
      ? {
          outDir: 'dist-extension/portal',
          emptyOutDir: true,
        }
      : {},
    server: {
      host: '127.0.0.1',
      port: 5173,
    },
    preview: {
      host: '127.0.0.1',
      port: 4173,
    },
    test: {
      environment: 'jsdom',
      include: ['tests/unit/**/*.test.ts'],
      css: false,
      server: {
        deps: {
          inline: ['element-plus'],
        },
      },
      env: {
        TZ: 'Asia/Shanghai',
      },
    },
  }
})
