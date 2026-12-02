import { defineConfig } from 'vite'
import solid from '@solidjs/vite-plugin'

export default defineConfig({
  plugins: [solid()],
  resolve: { dedupe: ['solid-js'] },
  server: { host: '0.0.0.0', port: 5103, strictPort: true },
  build: { target: 'es2022' },
})
