import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

// Static site for Cloudflare Pages. /api/* is served by the Worker (same hostname in production).
export default defineConfig({
  site: 'https://costwarden.com',
  output: 'static',
  devToolbar: { enabled: false },
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
    server: {
      proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false } },
    },
  },
});
