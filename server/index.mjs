import express from 'express'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { installApi } from './services.mjs'
const app = express()
const server = createServer(app)
const root = fileURLToPath(new URL('..', import.meta.url))
const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 3000)
app.disable('x-powered-by')
installApi(app, dev)
if (dev) {
  const { createServer: createVite } = await import('vite')
  const vite = await createVite({
    server: {
      middlewareMode: true,
      hmr: { server },
      allowedHosts: process.env.CODEX_PREVIEW_HOST ? [process.env.CODEX_PREVIEW_HOST] : [],
    },
    appType: 'spa',
  })
  app.use(vite.middlewares)
} else {
  app.use(express.static(join(root, 'dist')))
  app.get('/{*splat}', (_, res) => res.sendFile(join(root, 'dist/index.html')))
}
server.listen(port, '0.0.0.0', () => console.log('GardenPlanner running on port ' + port))
