import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const RDML_BUILD_KEY = 'rdml_dist_build_time'

/**
 * FastAPI가 dist/build-meta.json 을 서빙할 때(예: http://localhost:8000),
 * 서버 빌드 타임스탬프와 localStorage 의 이전 값이 다르면 캐시된 번들을 버리도록 한 번 새로고침.
 */
async function syncDistBuildVersion() {
  try {
    const r = await fetch('/build-meta.json', { cache: 'no-store' })
    if (!r.ok) return
    const meta = await r.json()
    const serverT = meta?.buildTime != null ? String(meta.buildTime) : ''
    if (!serverT) return
    const prev = localStorage.getItem(RDML_BUILD_KEY)
    if (prev && prev !== serverT) {
      localStorage.setItem(RDML_BUILD_KEY, serverT)
      window.location.reload(true)
      return
    }
    if (!prev) localStorage.setItem(RDML_BUILD_KEY, serverT)
  } catch {
    /* 오프라인·Vite 단독(dev) 등 */
  }
}

syncDistBuildVersion().then(() => {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
