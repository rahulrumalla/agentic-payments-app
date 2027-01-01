import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// `npm run dev` serves the page from Vite, which updates it as you save, and passes
// everything else to the app on another port. The page keeps the address `npm start`
// uses, so sign-in needs nothing new.
const app = 'http://127.0.0.1:8788'

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: { port: 8787, strictPort: true, proxy: { '/api': app, '/config': app, '/agent': app, '/vendors': app, '/health': app } },
  // Found only when the wallet menu first needs it, which would reload the page halfway through.
  optimizeDeps: { include: ['@privy-io/react-auth'] },
})
