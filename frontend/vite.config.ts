import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { build, defineConfig } from "vite"
import fs from "fs"

const DOCS_ENTRY_NAME = 'docs'
const DOCS_ENTRY_PATH = path.resolve(
  __dirname,
  'src/components/docs-platform/main.tsx',
)
const hasDocsEntry = fs.existsSync(DOCS_ENTRY_PATH)

const DOCS_MODE = 'docs'

export default defineConfig(({ command, mode }) => ({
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
    },
    {
      name: 'build-docs-package',
      apply: 'build',
      async writeBundle() {
        if (mode === DOCS_MODE || !hasDocsEntry) return
        await build({ configFile: __filename, mode: DOCS_MODE })
      },
    },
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
    manifest: mode === DOCS_MODE ? 'docs-manifest.json' : 'manifest.json',
    emptyOutDir: mode === DOCS_MODE ? false : undefined,
    rollupOptions: {
      input: {
        ...(mode === DOCS_MODE ? {} : { main: path.resolve(__dirname, 'src/main.tsx') }),
        ...(mode === DOCS_MODE ? { [DOCS_ENTRY_NAME]: DOCS_ENTRY_PATH } : {}),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === DOCS_ENTRY_NAME
            ? `assets/${DOCS_ENTRY_NAME}.js`
            : 'assets/[name].[hash].js',
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: (asset) =>
          mode === DOCS_MODE && asset.names?.[0] === `${DOCS_ENTRY_NAME}.css`
            ? `assets/${DOCS_ENTRY_NAME}.css`
            : 'assets/[name].[hash].[ext]',
      },
    },
    cssCodeSplit: true,
    sourcemap: false,
    minify: true,
  },
}))