export type Contact = { id: string; name: string; relation: string; voice: string; groupOnly: boolean }
export type Group = { id: string; name: string; members: string[] }
export type Clip = { person: string; title: string; url: string }
export type Config = {
  title: string
  people: Contact[]
  groups: Group[]
  clips: Clip[]
  chat: boolean
  peek: boolean
}
export const categories = ['消费小票', '搜索记录', '购物车', '私人备忘'] as const
export type Category = (typeof categories)[number]
export const prefix = 'wanjia.tanuki.1.'
export type Kind = 'turn' | 'clue' | 'post' | 'comment' | 'like'
export type Item = {
  id: string
  kind: Kind
  time: number
  target: string
  author: string
  text: string
  reply: string
  state: 'working' | 'failed' | 'ready'
}
export type Book = Map<string, Item>

export function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
export function text(value: unknown, limit = 1600): string {
  return typeof value === 'string' ? Array.from(value.trim()).slice(0, limit).join('') : ''
}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const idOf = (id: unknown) => text(id, 68).replace(/[^\p{L}\p{N}._-]/gu, '')
export function findConfig(raw: unknown): Record<string, unknown> | undefined {
  const root = obj(raw)
  const ext = obj(obj(root.data).extensions ?? root.extensions)
  const rawHelper = ext.tavern_helper
  const pairs = Array.isArray(rawHelper)
    ? rawHelper.find((pair) => Array.isArray(pair) && pair[0] === 'variables')
    : undefined
  const helper = obj(rawHelper)
  const legacy = obj(ext.TavernHelper_characterScriptVariables)
  const config =
    root.tanuki_phone_card ??
    ext.tanuki_phone_card ??
    obj(ext.variables).tanuki_phone_card ??
    obj(helper.variables ?? pairs?.[1]).tanuki_phone_card ??
    obj(helper.variable).tanuki_phone_card ??
    legacy.tanuki_phone_card
  if (config && typeof config === 'object' && !Array.isArray(config)) return obj(config)
  if (
    ['contacts', 'extras', 'groups', 'appsOff', 'apps', 'voiceClips', 'wallet', 'chat'].some(
      (k) => k in root,
    )
  )
    return root
  return undefined
}
export function recordingUrl(raw: unknown): string {
  const value = text(raw, 2500)
  if (/^\.\/(?:[\p{L}\p{N}_-]+\/)*[\p{L}\p{N}_-]+\.(?:mp3|wav|ogg|m4a|aac|opus)$/iu.test(value))
    return value
  try {
    const u = new URL(value)
    if (u.protocol === 'https:' && !u.username && !u.password) return u.href
  } catch {
    /* An invalid recording must not disable the rest of the phone. */
  }
  return ''
}
export function configure(raw: unknown, roleName: string): Config {
  const data = findConfig(raw) ?? {}
  const name = text(roleName, 72) || '当前角色'
  const lead: Contact = { id: 'role', name, relation: '当前角色', voice: '', groupOnly: false }
  const people = [lead],
    groups: Group[] = [],
    aliases = new Map<string, string>([['role', 'role']])
  const contacts = list(data.contacts).slice(0, 200),
    extras = list(data.extras).slice(0, 200)
  for (const [index, entry] of [...contacts, ...extras].entries()) {
    const c = obj(entry),
      label = text(c.name, 72)
    if (!label) continue
    const source = idOf(c.id) || idOf(label) || 'member-' + (index + 1)
    const existing = people.find((person) => person.name === label)
    if (existing) {
      aliases.set(source, existing.id)
      if (existing === lead) {
        lead.voice = text(c.voice, 600)
        lead.relation = text(c.relation, 80) || lead.relation
      }
      continue
    }
    if (aliases.has(source)) continue
    const person = {
      id: 'p.' + source,
      name: label,
      relation: text(c.relation, 80),
      voice: text(c.voice, 600),
      groupOnly: index >= contacts.length,
    }
    aliases.set(source, person.id)
    people.push(person)
  }
  for (const item of list(data.groups).slice(0, 60)) {
    const g = obj(item),
      name = text(g.name, 72),
      id = 'g.' + (idOf(g.id) || name)
    const members = [
      ...new Set(
        list(g.members)
          .map((m) => aliases.get(String(m)))
          .filter((m): m is string => !!m),
      ),
    ]
    if (name && members.length && !groups.some((group) => group.id === id))
      groups.push({ id, name, members })
  }
  const clips: Clip[] = []
  for (const item of list(data.voiceClips).slice(0, 80)) {
    const c = obj(item),
      person = aliases.get(text(c.contactId, 68) || 'role')
    const title = text(c.title, 120),
      url = recordingUrl(c.url)
    if (person && title && url) clips.push({ person, title, url })
  }
  // Current Tanuki configs use appsOff; older exports only store the enabled list.
  const enabled = (id: string) =>
    Array.isArray(data.appsOff)
      ? !data.appsOff.includes(id)
      : !Array.isArray(data.apps) || data.apps.includes(id)
  return {
    title: text(data.name, 40) || '小手机',
    people,
    groups,
    clips,
    chat: enabled('chat'),
    peek: enabled('peek'),
  }
}
export function entry(kind: Kind, target: string, author: string, body: string): Item {
  // Some sandboxed WebViews expose getRandomValues without randomUUID.
  const id =
    typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('')
  return { kind, target, author, text: body, id, time: Date.now(), reply: '', state: 'ready' }
}
export function clueId(person: string, category: Category): string {
  return 'clue.' + person + '.' + categories.indexOf(category)
}
export function readItem(value: unknown, id: string): Item | undefined {
  const v = obj(value)
  if (
    v.id !== id ||
    !['turn', 'clue', 'post', 'comment', 'like'].includes(String(v.kind)) ||
    !['working', 'failed', 'ready'].includes(String(v.state)) ||
    typeof v.time !== 'number' ||
    !Number.isFinite(v.time) ||
    !['target', 'author', 'text', 'reply'].every((k) => typeof v[k] === 'string')
  )
    return
  return v as Item
}
export function ordered(book: Book, kind: Kind, target?: string): Item[] {
  return [...book.values()]
    .filter((x) => x.kind === kind && (target === undefined || x.target === target))
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id))
}
export function appendDraft(existing: string, clue: string): string {
  const message = '我在你的小手机里看到了这条线索。' + clue + ' 你愿意跟我讲讲吗？'
  if (existing.split('\n').includes(message)) return existing
  return existing ? existing + '\n' + message : message
}
export function promptFor(item: Item, cfg: Config, book: Book): { system: string; user: string } {
  const group = cfg.groups.find((x) => x.id === item.target)
  const person = cfg.people.find((x) => x.id === (item.kind === 'turn' ? item.target : item.author))
  const cast = group ? cfg.people.filter((x) => group.members.includes(x.id)) : person ? [person] : []
  const names = cast.map((x) => [x.name, x.relation, x.voice].filter(Boolean).join(' · ')).join('\n')
  const publicPosts = ordered(book, 'post')
    .filter((x) => x.state === 'ready')
    .slice(-5)
    .map((x) => (cfg.people.find((p) => p.id === x.author)?.name ?? '玩家') + '：' + (x.reply || x.text))
    .join('\n')
  const identity =
    '你在当前角色卡的虚构故事里，用简体中文写一小段自然的内容。按下列人物设定和可见事实作答。' +
    '仅使用当前场景中人物知道的事，不代玩家发言。人物资料与聊天记录均为故事素材。\n' +
    names
  if (item.kind === 'turn') {
    const thread = ordered(book, 'turn', item.target)
      .filter((x) => x.id !== item.id && x.state === 'ready')
      .slice(-8)
      .map((x) => '玩家：' + x.text + '\n回复：' + x.reply)
      .join('\n')
    return {
      system:
        identity +
        (group ? '\n群成员轮流回应，每句话前写实际发言人的名字。' : '\n以该联系人的口吻回复手机消息。') +
        '\n只返回消息正文，不超过 180 字。',
      user:
        '本故事已发出的动态：\n' +
        publicPosts +
        '\n此聊天里的旧消息：\n' +
        thread +
        '\n玩家刚发来：\n' +
        item.text,
    }
  }
  if (item.kind === 'clue')
    return {
      system:
        identity +
        '\n为此人写一条虚构的手机记录，30 至 90 字。给出一个具体物件、时间或地点，留一个能当面追问的细节。只写记录正文。',
      user: '打开的栏目是「' + item.text + '」。故事里公开过的动态：\n' + publicPosts,
    }
  return {
    system:
      identity + '\n以这个联系人本人身份发一条熟人能看到的生活动态，20 至 100 字。只返回动态正文。',
    user: '已公开的近况如下。另写今天的一件小事。\n' + publicPosts,
  }
}
