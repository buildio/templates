import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'

// Keep server-only credentials available for direct Vite execution as well as Bun.
// Node preserves externally injected environment values when loading this file.
if (existsSync('.env')) loadEnvFile('.env')

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    server: { host: '0.0.0.0', port: Number(env.PORT || 5102), strictPort: true },
    plugins: [
      tanstackStart({ spa: { enabled: true } }),
      nitro({ preset: 'node_server' }),
      viteReact(),
    ],
  }
})
