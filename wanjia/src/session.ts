import { appendDraft, prefix, promptFor, readItem, text } from './model.ts'
import type { Book, Config, Item } from './model.ts'

export interface GenerationContext {
  conversationId: number
  includeCharacterContext: boolean
}
export interface Port {
  scope(): Promise<number>
  keys(): Promise<string[]>
  read(key: string): Promise<unknown>
  write(key: string, value: Item): Promise<void>
  recentPlayerLines(): Promise<string[]>
  generate(system: string, user: string, context: GenerationContext): Promise<string>
  draft(): Promise<string>
  setDraft(value: string): Promise<void>
}
export class PhoneSession {
  readonly items: Book = new Map()
  private readonly pendingSaves: Book = new Map()
  private readonly running = new Set<string>()
  private active = true
  readonly port: Port
  readonly id: number
  readonly config: Config
  constructor(port: Port, id: number, config: Config) {
    this.port = port
    this.id = id
    this.config = config
  }
  close() {
    this.active = false
    this.pendingSaves.clear()
  }
  private async check() {
    if (!this.active || (await this.port.scope()) !== this.id || !this.active)
      throw Error('会话已切换，请重新打开小手机。')
  }
  async load() {
    await this.check()
    const keys = (await this.port.keys()).filter((k) => k.startsWith(prefix))
    const result: Book = new Map()
    for (let i = 0; i < keys.length; i += 8) {
      await this.check()
      await Promise.all(
        keys.slice(i, i + 8).map(async (key) => {
          const item = readItem(await this.port.read(key), key.slice(prefix.length))
          if (item) result.set(item.id, item)
        }),
      )
    }
    await this.check()
    this.items.clear()
    for (const [id, item] of result) this.items.set(id, item)
  }
  async save(item: Item) {
    await this.check()
    await this.port.write(prefix + item.id, item)
    await this.check()
    this.items.set(item.id, item)
  }
  needsSave(id: string) {
    return this.pendingSaves.has(id)
  }
  async retrySave(id: string) {
    const item = this.pendingSaves.get(id)
    if (!item) return
    await this.save(item)
    this.pendingSaves.delete(id)
  }
  async generate(item: Item) {
    if (this.running.has(item.id)) return
    this.running.add(item.id)
    try {
      if (this.needsSave(item.id)) {
        await this.retrySave(item.id)
        return
      }
      await this.check()
      const prior = readItem(await this.port.read(prefix + item.id), item.id)
      await this.check()
      if (prior?.state === 'ready') {
        this.items.set(prior.id, prior)
        return
      }
      const pending: Item = { ...(prior ?? item), state: 'working' }
      // Persist the player's request first so a reload can show an interrupted turn.
      await this.save(pending)
      const prompt = promptFor(pending, this.config, this.items)
      let reply: string
      try {
        const isLead = (item.kind === 'turn' ? item.target : item.author) === 'role'
        const includeCharacterContext = isLead && item.kind !== 'post'
        if (includeCharacterContext) {
          const lines = await this.port.recentPlayerLines()
          if (lines.length) prompt.user += '\n玩家在与主角色的主聊里说过：\n' + lines.join('\n')
        }
        await this.check()
        reply = text(
          await this.port.generate(prompt.system, prompt.user, {
            conversationId: this.id,
            includeCharacterContext,
          }),
          3000,
        )
        if (!reply) throw Error('这次没有返回文字。')
      } catch (cause) {
        await this.save({ ...pending, state: 'failed' })
        throw cause
      }
      await this.check()
      const result: Item = { ...pending, reply, state: 'ready' }
      this.pendingSaves.set(item.id, result)
      try {
        await this.retrySave(item.id)
      } catch {
        throw Error('回复已生成，保存暂未确认。点「重试保存」即可，无需再次生成。')
      }
    } finally {
      this.running.delete(item.id)
    }
  }
  async bring(clue: Item) {
    await this.check()
    if (clue.kind !== 'clue' || clue.state !== 'ready' || !clue.reply) throw Error('线索还未生成。')
    const draft = appendDraft(await this.port.draft(), clue.text + '：' + clue.reply)
    await this.check()
    await this.port.setDraft(draft)
    // The SDK posts setInput without an acknowledgement; verify the actual composer.
    for (const delay of [0, 60, 160]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      await this.check()
      if ((await this.port.draft()) === draft) return
    }
    throw Error('主聊草稿未确认写入，请返回主聊检查。')
  }
}
