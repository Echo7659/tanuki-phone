import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readCard } from './card-file.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const args = process.argv.slice(2)
if (args.length && (args.length !== 2 || args[0] !== '--config')) {
  throw Error('用法：npm run build -- --config 角色卡.png 或 配置.json')
}
const config = args.length ? await readCard(resolve(args[1])) : {}
const bundle = await build({
  absWorkingDir: here,
  entryPoints: ['src/app.ts'],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2022',
  format: 'iife',
  minify: true,
  legalComments: 'inline',
})
const [template, style] = await Promise.all([
  readFile(resolve(here, 'index.html'), 'utf8'),
  readFile(resolve(here, 'src/style.css'), 'utf8'),
])
const payload = JSON.stringify(config).replaceAll('<', '\\u003c')
const html = template
  .replace('/* APP_STYLE */', () => style)
  .replace(
    /(<script id="card-config" type="application\/json">)\s*\{\}\s*(<\/script>)/,
    (_, open, close) => open + payload + close,
  )
  .replace('/* APP_SCRIPT */', () => bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
await mkdir(resolve(here, 'build'), { recursive: true })
await writeFile(resolve(here, 'build/index.html'), html)
if (args.length) {
  await writeFile(resolve(here, 'build/card-config.json'), JSON.stringify(config, null, 2) + '\n')
  console.log('作者版 build/index.html 与会话变量配置 build/card-config.json 已生成。')
} else {
  await mkdir(resolve(here, '../dist'), { recursive: true })
  await writeFile(resolve(here, '../dist/wanjia-phone.html'), html)
  console.log('通用版 build/index.html 和 dist/wanjia-phone.html 已生成。')
}
