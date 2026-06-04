import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { writeFileSync, mkdirSync } from 'fs'
import { resolve } from 'path'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

/** dist 빌드 시 build-meta.json 생성 — localhost:8000 배포 시 캐시 무효화 검사용 */
function distBuildMetaPlugin() {
  return {
    name: 'dist-build-meta',
    closeBundle() {
      const dir = resolve(__dirname, 'dist')
      try {
        mkdirSync(dir, { recursive: true })
        writeFileSync(
          resolve(dir, 'build-meta.json'),
          JSON.stringify({ buildTime: Date.now() }),
          'utf-8'
        )
      } catch (e) {
        console.warn('[dist-build-meta]', e)
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), distBuildMetaPlugin()],
  server: {
    host: '0.0.0.0', 
    port: 5173,
    // FastAPI 백엔드(main.py uvicorn 기본 포트 8000)와 일치해야 함. 미기동 시 ECONNREFUSED.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/build-meta.json': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  }
})