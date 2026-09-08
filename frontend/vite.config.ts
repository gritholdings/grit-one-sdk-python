import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import fs from "fs"

const DOCS_ENTRY_NAME = 'docs'
const DOCS_ENTRY_PATH = path.resolve(
  __dirname,
  'src/components/docs-platform/main.tsx',
)
const hasDocsEntry = fs.existsSync(DOCS_ENTRY_PATH)

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/',
  plugins: [
    react({
      include: '**/*.tsx',
    }),
    tailwindcss(),
    {
      name: 'optional-css-import',
      resolveId(source, importer) {
        if (source.endsWith('.css') && importer?.endsWith('input.css')) {
          const resolvedPath = path.resolve(path.dirname(importer), source)
          if (!fs.existsSync(resolvedPath)) {
            return { id: 'virtual:empty.css', external: false }
          }
        }
      },
      load(id) {
        if (id === 'virtual:empty.css') {
          return ''
        }
      }
    }
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@frontend": path.resolve(__dirname, "./src"),
      "@app_frontend": path.resolve(__dirname, "./app_frontend/src"),
    },
  },
  server: {
    port: 5173,
    host: 'localhost',
    cors: true,
    hmr: {
      overlay: true,
      port: 5173,
    },
  },
  build: {
    outDir: '../home/static/home/dist',
    manifest: 'manifest.json',
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'src/main.tsx'),
        ...(hasDocsEntry ? { [DOCS_ENTRY_NAME]: DOCS_ENTRY_PATH } : {}),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === DOCS_ENTRY_NAME
            ? `assets/${DOCS_ENTRY_NAME}.js`
            : 'assets/[name].[hash].js',
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: (asset) =>
          hasDocsEntry && asset.names?.[0] === `${DOCS_ENTRY_NAME}.css`
            ? `assets/${DOCS_ENTRY_NAME}.css`
            : 'assets/[name].[hash].[ext]',
      },
    },
    cssCodeSplit: true,
    sourcemap: false,
    minify: true,
  },
}))