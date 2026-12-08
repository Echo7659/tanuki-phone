import test from 'node:test'
import assert from 'node:assert/strict'
import {
  appendDraft,
  configure,
  entry,
  findConfig,
  prefix,
  promptFor,
  recordingUrl,
} from '../src/model.ts'
import { PhoneSession, type Port } from '../src/session.ts'
import type { Item } from '../src/model.ts'

const config = configure({ contacts: [{ id: 'friend', name: '阿禾', relation: '好友' }] }, '林澈')
function fixture() {
  const state = new Map<string, Item>(),
    scopes = new Map([
      [1, state],
      [2, new Map<string, Item>()],
    ])
  let id = 1,
    calls = 0,
    recent = 0,
    draft = '未发送的原草稿',
    refuse = false
  let generation: () => Promise<string> = async () => '小票上有两张夜班车票。'
  const port: Port = {
    scope: async () => id,
    keys: async () => [...scopes.get(id)!.keys()],
    read: async (k) => scopes.get(id)!.get(k),
    write: async (k, v) => {
      if (refuse && v.state === 'ready') throw Error('offline')
      scopes.get(id)!.set(k, structuredClone(v))
    },
    recentPlayerLines: async () => {
      recent++
      return ['带了两张票']
    },
    generate: async () => {
      calls++
      return generation()
    },
    draft: async () => draft,
    setDraft: async (s) => {
      draft = s
    },
  }
  return {
    port,
    state,
    scopes,
    get calls() {
      return calls
    },
    get recent() {
      return recent
    },
    get draft() {
      return draft
    },
    set scope(v: number) {
      id = v
    },
    set failSave(v: boolean) {
      refuse = v
    },
    generateWith(fn: () => Promise<string>) {
      generation = fn
    },
  }
}
test('作者配置映射原联系人ID与群成员，只选择可用录音', () => {
  const cfg = configure(
    {
      tanuki_phone_card: {
        name: '航站楼',
        contacts: [
          { id: 'a', name: '林澈' },
          { id: 'b', name: '阿禾', voice: '话很少' },
        ],
        groups: [{ id: 'g', name: '候车室', members: ['a', 'b', 'unknown'] }],
        appsOff: ['peek'],
        voiceClips: [
          { contactId: 'b', title: '留言', url: './audio/letter.wav' },
          { contactId: 'a', title: '问候', url: 'https://example.com/voice.mp3' },
          { contactId: 'a', title: '忽略', url: 'javascript:bad' },
        ],
      },
    },
    '林澈',
  )
  assert.equal(cfg.title, '航站楼')
  assert.deepEqual(cfg.groups[0].members, ['role', 'p.b'])
  assert.equal(cfg.clips.length, 2)
  assert.equal(cfg.peek, false)
  assert.equal(cfg.chat, true)
  assert.equal(recordingUrl('./../other/voice.mp3'), '')
  assert.equal(configure({ apps: ['chat'], contacts: [] }, '空卡').people[0].name, '空卡')
  assert.equal(
    findConfig({
      data: { extensions: { tavern_helper: { variables: { tanuki_phone_card: { name: '卡' } } } } },
    })?.name,
    '卡',
  )
})
test('一次生成后重开免费回读，放进原草稿且不重复插入', async () => {
  const f = fixture(),
    p = new PhoneSession(f.port, 1, config),
    clue = entry('clue', 'role', 'role', '消费小票')
  await p.generate(clue)
  assert.equal(f.calls, 1)
  const reopened = new PhoneSession(f.port, 1, config)
  await reopened.load()
  await reopened.generate(clue)
  const saved = reopened.items.get(clue.id)!
  await reopened.bring(saved)
  await reopened.bring(saved)
  assert.equal(f.calls, 1)
  assert.equal(f.recent, 1)
  assert.match(f.draft, /^未发送的原草稿\n/)
  assert.equal(f.draft.split('我在你的小手机').length, 2)
  assert.equal(appendDraft('', '记录').split('\n').length, 1)
})
test('生成成功而存档失败时重试只写同一条记录', async () => {
  const f = fixture(),
    p = new PhoneSession(f.port, 1, config),
    item = entry('turn', 'p.friend', 'self', '几点出发？')
  f.failSave = true
  await assert.rejects(p.generate(item), /重试保存/)
  assert.ok(p.needsSave(item.id))
  assert.equal(f.calls, 1)
  f.failSave = false
  await p.generate(item)
  assert.equal(f.calls, 1)
  assert.equal(f.recent, 0)
  assert.equal(f.state.get(prefix + item.id)?.reply, '小票上有两张夜班车票。')
})
test('失败可手动续同一条，重开不会自动重新请求', async () => {
  const f = fixture(),
    p = new PhoneSession(f.port, 1, config),
    item = entry('turn', 'role', 'self', '公交车来了吗？')
  f.generateWith(async () => {
    throw Error('临时不可用')
  })
  await assert.rejects(p.generate(item))
  const reopened = new PhoneSession(f.port, 1, config)
  await reopened.load()
  assert.equal(reopened.items.get(item.id)?.state, 'failed')
  assert.equal(f.calls, 1)
  f.generateWith(async () => '到了')
  await reopened.generate(item)
  assert.equal(f.state.size, 1)
  assert.equal(f.calls, 2)
})
test('会话切换时丢弃迟到回复，下一会话不写入线索', async () => {
  const f = fixture(),
    p = new PhoneSession(f.port, 1, config),
    item = entry('clue', 'role', 'role', '私人备忘')
  f.generateWith(async () => {
    f.scope = 2
    return '旧会话的回复'
  })
  await assert.rejects(p.generate(item), /会话已切换/)
  assert.equal(f.scopes.get(2)?.size, 0)
  assert.equal(f.state.get(prefix + item.id)?.state, 'working')
})
test('同一面板重复点击只生成一次，不给公开动态附带私聊与未分享线索', async () => {
  const f = fixture(),
    p = new PhoneSession(f.port, 1, config),
    item = entry('clue', 'role', 'role', '搜索记录')
  await Promise.all([p.generate(item), p.generate(item)])
  assert.equal(f.calls, 1)
  const dm = entry('turn', 'role', 'self', '我的私聊内容')
  dm.reply = '只跟你说'
  const post = entry('post', '', 'self', '公开买的礼物')
  const feed = promptFor(
    entry('post', '', 'p.friend', ''),
    config,
    new Map([
      [dm.id, dm],
      [item.id, item],
      [post.id, post],
    ]),
  )
  assert.match(feed.user, /公开买的礼物/)
  assert.doesNotMatch(feed.user, /私聊内容|搜索记录|只跟你说/)
})

test('只有主角色私聊和查岗启用宿主的完整会话上下文', async () => {
  const f = fixture()
  const flags: boolean[] = []
  const p = new PhoneSession(
    {
      ...f.port,
      generate: async (_, __, context) => {
        assert.equal(context.conversationId, 1)
        flags.push(context.includeCharacterContext)
        return '收到'
      },
    },
    1,
    config,
  )
  for (const item of [
    entry('turn', 'role', 'self', '给你'),
    entry('clue', 'role', 'role', '购物车'),
    entry('turn', 'p.friend', 'self', '你好'),
    entry('turn', 'g.class', 'self', '大家好'),
    entry('post', '', 'role', ''),
    entry('clue', 'p.friend', 'p.friend', '消费小票'),
  ])
    await p.generate(item)
  assert.deepEqual(flags, [true, true, false, false, false, false])
})
