import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    // 1. 외부 접속 허용 (가장 중요)
    host: '0.0.0.0', 
    
    // 2. 포트 번호 고정 (원하시는 5173 사용)
    port: 5173, 
    
    // 3. 포트가 이미 사용 중일 때 자동으로 다른 포트로 바꾸지 않도록 고정
    strictPort: true, 
    
    // 4. (선택사항) 백엔드 API 서버 주소 설정
    // 설치 버전에서 백엔드 IP가 다르다면 여기서 프록시 설정을 확인해야 합니다.
    proxy: {
      '/api': {
        target: 'http://localhost:8000', // IP 대신 localhost로 변경
        changeOrigin: true,
      }
    }
  }
})