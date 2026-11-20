import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import glsl from 'vite-plugin-glsl'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss(), glsl()],
  server: {
    // No hot reload: swapping modules into a running match left bots frozen. Refresh the page to get new code.
    hmr: false,
  },
  test: {
    // session worktrees and the Hardhat project have their own tests
    exclude: [...configDefaults.exclude, '.claude/**', 'contracts/**', 'assets-raw/**'],
  },
})
