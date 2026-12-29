import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function pruneLegacyKatexFonts(): Plugin {
  return {
    name: 'prune-legacy-katex-fonts',
    closeBundle() {
      const assetsDir = path.resolve(process.cwd(), 'dist', 'assets');
      if (!fs.existsSync(assetsDir)) return;
      for (const file of fs.readdirSync(assetsDir)) {
        if (file.startsWith('KaTeX_') && (file.endsWith('.ttf') || file.endsWith('.woff'))) {
          try {
            fs.unlinkSync(path.join(assetsDir, file));
          } catch {
            // ignore
          }
        }
      }
    },
  };
}

function stripCrossOriginForElectron(): Plugin {
  return {
    name: 'strip-crossorigin-for-electron',
    transformIndexHtml(html) {
      return html.replace(/ crossorigin(?:="[^"]*")?/g, '');
    },
  };
}

export default defineConfig({
  plugins: [react(), pruneLegacyKatexFonts(), stripCrossOriginForElectron()],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/zustand/')
          ) {
            return 'vendor-react';
          }
          if (
            id.includes('@tiptap') ||
            id.includes('prosemirror') ||
            id.includes('katex') ||
            id.includes('lowlight') ||
            id.includes('highlight.js') ||
            id.includes('node_modules/marked') ||
            id.includes('turndown')
          ) {
            return 'vendor-notes';
          }
          if (
            id.includes('@xyflow') ||
            id.includes('@dagrejs') ||
            id.includes('html-to-image')
          ) {
            return 'vendor-flow';
          }
          if (
            id.includes('recharts') ||
            id.includes('node_modules/d3-') ||
            id.includes('victory-vendor')
          ) {
            return 'vendor-charts';
          }
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
