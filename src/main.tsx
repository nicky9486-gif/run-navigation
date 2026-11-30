import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { loadKakaoMaps } from './lib/kakaoMaps'
import './index.css'

// 홈의 지도 SDK는 화면 그리기와 동시에 받기 시작한다 (지도가 홈 LCP, docs/perf.md)
if (window.location.pathname === '/') loadKakaoMaps().catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
