import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // OAuth 리다이렉트 허용 주소(Supabase URL Configuration)와 맞춰야 해서 포트를 고정한다
  server: { port: 5180, strictPort: true },
})
