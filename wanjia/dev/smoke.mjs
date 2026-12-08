import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { chromium } from 'playwright-core'

const server = spawn(process.execPath, [new URL('./server.mjs', import.meta.url).pathname], {
  env: { ...process.env, PORT: '0' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const exited = once(server, 'exit')
const lines = createInterface({ input: server.stdout })
let browser
try {
  let url
  for await (const line of lines) {
    const match = line.match(/http:\/\/127\.0\.0\.1:\d+/)
    if (match) {
      url = match[0]
      break
    }
  }
  assert.ok(url, '演示宿主启动失败')
  browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  )
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })
  await page.goto(url)
  const phone = page.frameLocator('#panel')
  const btn = (name) => phone.getByRole('button', { name, exact: true })
  const tile = (name) => phone.locator('.tile').filter({ hasText: name })
  const home = () => btn('‹ 返回').click()
  await page.locator('#draft').fill('已有草稿')
  await tile('查岗').click()
  await btn('生成一条线索').first().click()
  await btn('带回主聊草稿').click()
  await phone.getByRole('status').filter({ hasText: '已放入主聊草稿' }).waitFor()
  assert.match(await page.locator('#draft').inputValue(), /^已有草稿\n.*消费小票/u)
  await btn('写进动态').click()
  await btn('发表动态').click()
  await phone.getByText('来自查岗 · 消费小票').waitFor()
  await btn('赞').click()
  await btn('取消赞').waitFor()
  await btn('评论').click()
  await phone.getByLabel('评论这条动态').fill('下次一起去。')
  await btn('发布评论').click()
  await phone.locator('.comment').getByText('下次一起去。', { exact: false }).waitFor()
  await btn('生成新动态').click()
  await phone.getByText(/把那段出发前的日子/).waitFor()
  await home()
  await tile('微聊').click()
  await phone.getByRole('button', { name: /出行小群/ }).click()
  await phone.getByLabel('发给出行小群').fill('几点见？')
  await btn('发送并生成回复').click()
  await phone.getByText(/东西都带齐了/).waitFor()
  await home()
  await phone.getByRole('button', { name: /阿禾.*好友/ }).click()
  await phone.getByLabel('发给阿禾').fill('票在吗？')
  await btn('发送并生成回复').click()
  await phone.getByText(/第二张还在我这儿/).waitFor()
  await home()
  await home()
  assert.ok(
    await phone.locator('html').evaluate((el) => el.scrollWidth <= el.clientWidth),
    '手机端产生横向溢出',
  )
  await tile('语音').click()
  const duration = await phone.locator('audio').evaluate(async (audio) => {
    audio.muted = true
    const ended = new Promise((resolve, reject) => {
      audio.addEventListener('ended', resolve, { once: true })
      audio.addEventListener('error', () => reject(Error('无法解码测试录音')), { once: true })
      AbortSignal.timeout(5000).addEventListener('abort', () => reject(Error('播放超时')), {
        once: true,
      })
    })
    await audio.play()
    await ended
    return audio.duration
  })
  assert.equal(duration, 1)
  await page.locator('#refresh').click()
  await tile('朋友圈').click()
  await phone.getByText('下次一起去。', { exact: false }).waitFor()
  await btn('取消赞').waitFor()
  await page.locator('#scope').selectOption('2')
  await phone.getByRole('heading', { name: '许岚的小手机' }).waitFor()
  await tile('朋友圈').click()
  await phone.getByText(/在这里留下第一条动态/).waitFor()
  assert.equal(await phone.locator('.comment').count(), 0)
  console.log('通过 390px 手机视口的私聊、群聊、查岗、草稿、朋友圈、音频解码播放和会话切换验收。')
} finally {
  await browser?.close()
  lines.close()
  server.kill()
  await exited
}
