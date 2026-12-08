import { readFile, stat } from 'node:fs/promises'
import { findConfig, obj, recordingUrl, text } from './src/model.ts'

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const maxCardBytes = 64 * 1024 * 1024
const maxMetadataBytes = 8 * 1024 * 1024

// Standard SillyTavern V2/V3 PNGs encode card JSON as base64 in chara/ccv3 tEXt chunks.
export function decodeCard(bytes) {
  const parseJson = (value) => JSON.parse(value.toString('utf8').replace(/^\uFEFF/, ''))
  if (!bytes.subarray(0, 8).equals(pngSignature)) return parseJson(bytes)
  const candidates = new Map()
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset),
      end = offset + 8 + length
    if (end + 4 > bytes.length) throw Error('角色卡 PNG 的数据块不完整。')
    const type = bytes.toString('ascii', offset + 4, offset + 8)
    if (type === 'tEXt' && length <= maxMetadataBytes) {
      const data = bytes.subarray(offset + 8, end),
        separator = data.indexOf(0)
      const key = separator > 0 ? data.toString('ascii', 0, separator) : ''
      if (key === 'ccv3' || key === 'chara') candidates.set(key, data.subarray(separator + 1))
    }
    if (type === 'IEND') break
    offset = end + 4
  }
  for (const key of ['ccv3', 'chara']) {
    const encoded = candidates.get(key)
    if (encoded) {
      try {
        return parseJson(Buffer.from(encoded.toString('ascii'), 'base64'))
      } catch {
        /* Try the older card entry. */
      }
    }
  }
  throw Error('PNG 中没有可读取的 SillyTavern chara 或 ccv3 角色卡数据。')
}

export function publicPhoneConfig(input) {
  const config = findConfig(input)
  if (!config)
    throw Error('角色卡没有 tanuki_phone_card。请先在狸猫机作者向导中写进卡里，或提供手机配置 JSON。')
  const strings = (value, cap = 200) =>
    Array.isArray(value)
      ? value
          .slice(0, cap)
          .map((x) => text(x, 72))
          .filter(Boolean)
      : undefined
  const records = (value, cap) => (Array.isArray(value) ? value.slice(0, cap).map(obj) : [])
  const people = (value) =>
    records(value, 200)
      .filter((x) => text(x.name, 72))
      .map((x) => ({
        id: text(x.id, 68),
        name: text(x.name, 72),
        relation: text(x.relation, 80),
        voice: text(x.voice, 600),
      }))
  return {
    name: text(config.name, 40),
    apps: strings(config.apps),
    appsOff: strings(config.appsOff),
    contacts: people(config.contacts),
    extras: people(config.extras),
    groups: records(config.groups, 60)
      .filter((x) => text(x.name, 72))
      .map((x) => ({
        id: text(x.id, 68),
        name: text(x.name, 72),
        members: strings(x.members) ?? [],
      })),
    voiceClips: records(config.voiceClips, 80)
      .filter((x) => recordingUrl(x.url) && text(x.title, 120))
      .map((x) => ({
        contactId: text(x.contactId, 68),
        title: text(x.title, 120),
        url: recordingUrl(x.url),
      })),
  }
}

export async function readCard(path) {
  if ((await stat(path)).size > maxCardBytes) throw Error('角色卡超过 64 MiB，请导出手机配置 JSON。')
  return publicPhoneConfig(decodeCard(await readFile(path)))
}
