import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
const dir = fileURLToPath(new URL('../', import.meta.url))
const build = spawnSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' })
if (build.status !== 0) process.exit(build.status ?? 1)
const accounts = new Map()
const tone = Buffer.alloc(44 + 16000)
tone.write('RIFF', 0)
tone.writeUInt32LE(tone.length - 8, 4)
tone.write('WAVEfmt ', 8)
tone.writeUInt32LE(16, 16)
tone.writeUInt16LE(1, 20)
tone.writeUInt16LE(1, 22)
tone.writeUInt32LE(8000, 24)
tone.writeUInt32LE(16000, 28)
tone.writeUInt16LE(2, 32)
tone.writeUInt16LE(16, 34)
tone.write('data', 36)
tone.writeUInt32LE(16000, 40)
for (let i = 0; i < 8000; i++)
  tone.writeInt16LE(
    Math.round(1000 * Math.sin((i * 2 * Math.PI * 440) / 8000) * (1 - i / 8000)),
    44 + 2 * i,
  )
const files = new Map([
  ['/', ['dev/host.html', 'text/html']],
  ['/host.js', ['dev/host.js', 'text/javascript']],
  ['/panel', ['build/index.html', 'text/html']],
])
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (files.has(url.pathname) && req.method === 'GET') {
      const [file, type] = files.get(url.pathname)
      res.setHeader('Content-Type', type + '; charset=utf-8')
      res.end(await readFile(resolve(dir, file)))
      return
    }
    if (url.pathname === '/preview-tone.wav') {
      res.setHeader('Content-Type', 'audio/wav')
      res.end(tone)
      return
    }
    if (url.pathname === '/state' && ['1', '2'].includes(url.searchParams.get('session'))) {
      const id = url.searchParams.get('session'),
        key = url.searchParams.get('key')
      if (!accounts.has(id)) accounts.set(id, new Map())
      const state = accounts.get(id)
      res.setHeader('Content-Type', 'application/json')
      if (req.method === 'GET') {
        res.end(JSON.stringify(key ? (state.get(key) ?? null) : [...state.keys()]))
        return
      }
      if (
        req.method === 'PUT' &&
        key?.startsWith('wanjia.tanuki.1.') &&
        req.headers.origin === 'http://' + req.headers.host
      ) {
        let body = ''
        for await (const chunk of req) {
          body += chunk
          if (body.length > 24000) throw Error('Too large')
        }
        state.set(key, JSON.parse(body))
        res.end('true')
        return
      }
    }
    res.writeHead(404)
    res.end()
  } catch {
    res.writeHead(400)
    res.end()
  }
})
server.listen(Number(process.env.PORT ?? 4173), '127.0.0.1', () =>
  console.log('本地演示 http://127.0.0.1:' + server.address().port),
)
