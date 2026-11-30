import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  // Relative base so the same build works at a domain root (Cloudflare)
  // and under a sub-path (GitHub Pages: /finance_tracker/).
  base: './',
  plugins: [react(), tailwindcss()],
})
