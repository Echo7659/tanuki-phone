import assert from 'node:assert/strict'
import test from 'node:test'
import { crc32 } from 'node:zlib'
import { decodeCard, publicPhoneConfig } from '../card-file.mjs'
import { configure } from '../src/model.ts'

const settings = {
  contacts: [{ id: 'f', name: '阿禾', avatar: 'private-avatar', voice: '惜字如金' }],
  extras: [{ id: 'q', name: '阿七' }],
  groups: [{ id: 'g', name: '夜行', members: ['q', 'f'] }],
  credentials: 'private-provider-setting',
  voiceClips: [{ title: '坏链接', url: 'file:///private-file' }],
}

function cardChunk(key, card) {
  const name = Buffer.from('tEXt')
  const data = Buffer.from(key + '\0' + Buffer.from(JSON.stringify(card)).toString('base64'), 'latin1')
  const chunk = Buffer.alloc(data.length + 12)
  chunk.writeUInt32BE(data.length)
  name.copy(chunk, 4)
  data.copy(chunk, 8)
  chunk.writeUInt32BE(crc32(chunk.subarray(4, chunk.length - 4)), chunk.length - 4)
  return chunk
}

test('从标准 PNG 优先提取 ccv3 配置，过滤脚本与服务设置，群内人物仍可发言', () => {
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFeMAAAAASUVORK5CYII=',
    'base64',
  )
  const old = cardChunk('chara', { tanuki_phone_card: { contacts: [] } })
  const current = cardChunk('ccv3', {
    data: {
      extensions: {
        tavern_helper: {
          scripts: [{ content: 'private-script' }],
          variables: { tanuki_phone_card: settings },
        },
      },
    },
  })
  const png = Buffer.concat([image.subarray(0, -12), old, current, image.subarray(-12)])
  const extracted = publicPhoneConfig(decodeCard(png))
  assert.doesNotMatch(JSON.stringify(extracted), /private-|file:\/\//)
  const cfg = configure(extracted, '林澈')
  assert.equal(cfg.people.find((x) => x.id === 'p.q').groupOnly, true)
  assert.deepEqual(cfg.groups[0].members, ['p.q', 'p.f'])
})

test('兼容旧角色变量、键值对形式与直接 JSON；空白卡与不完整 PNG 给出明确错误', () => {
  for (const extensions of [
    { TavernHelper_characterScriptVariables: { tanuki_phone_card: settings } },
    { tavern_helper: [['variables', { tanuki_phone_card: settings }]] },
  ])
    assert.equal(publicPhoneConfig({ data: { extensions } }).contacts[0].name, '阿禾')
  assert.equal(
    publicPhoneConfig(decodeCard(Buffer.from(JSON.stringify(settings)))).groups[0].name,
    '夜行',
  )
  assert.throws(() => publicPhoneConfig({ data: { name: '普通角色' } }), /没有 tanuki_phone_card/)
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  assert.throws(() => decodeCard(Buffer.concat([sig, Buffer.alloc(14, 255)])), /不完整/)
})
