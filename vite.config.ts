import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import pkg from './package.json'

export default defineConfig({
  plugins: [
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  // 게임 정보 화면에 표시할 버전 (package.json의 version, 배포할 때마다 올림)
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    rollupOptions: {
      // 게임(index.html)과 운영 대시보드(dashboard/index.html → /dashboard) 두 페이지
      // 게임 입력 이름은 index로 유지 (useVersionCheck가 /assets/index-*.js 이름으로 새 버전을 확인)
      input: {
        index: path.resolve(__dirname, 'index.html'),
        dashboard: path.resolve(__dirname, 'dashboard/index.html'),
      },
      // 두 페이지가 같이 쓰는 코드는 chunk-*.js로 (index-*.js는 게임 입력 파일 하나만 남도록)
      output: { chunkFileNames: 'assets/chunk-[hash].js' },
    },
  },
  resolve: {
    alias: {
      // Alias @ to the src directory
      '@': path.resolve(__dirname, './src'),
    },
  },
})
