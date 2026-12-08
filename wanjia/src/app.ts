import { categories, clueId, configure, entry, ordered, text } from './model.ts'
import type { Category, Item } from './model.ts'
import { PhoneSession } from './session.ts'
import { port, sdk, sessionConfig, supports } from './platform.ts'

type Page = 'home' | 'chat' | 'contacts' | 'thread' | 'peek' | 'feed' | 'voice'
const root = document.querySelector<HTMLElement>('#phone')!
const notice = document.querySelector<HTMLElement>('#notice')!
let phone: PhoneSession | undefined
let page: Page = 'home',
  thread = 'role',
  focusPerson = 'role',
  feedPerson = 'role'
let busy = false,
  epoch = 0,
  noticeTimer = 0,
  feedSource = ''
const drafts = new Map<string, string>()
const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
function btn(label: string, action: string, id = '', cls = '') {
  return (
    '<button type="button" class="' +
    cls +
    '" data-do="' +
    action +
    '" data-id="' +
    esc(id) +
    '" ' +
    (busy ? 'disabled' : '') +
    '>' +
    esc(label) +
    '</button>'
  )
}
function row(label: string, sub: string, action: string, id: string, glyph = '') {
  return (
    '<button type="button" class="row" data-do="' +
    action +
    '" data-id="' +
    esc(id) +
    '" ' +
    (busy ? 'disabled' : '') +
    '>' +
    '<span class="avatar" aria-hidden="true">' +
    esc(glyph || Array.from(label)[0]) +
    '</span><span class="rowtext"><strong>' +
    esc(label) +
    '</strong>' +
    (sub ? '<small>' + esc(sub) + '</small>' : '') +
    '</span><span class="arr" aria-hidden="true">›</span></button>'
  )
}
function note(message: string) {
  clearTimeout(noticeTimer)
  notice.textContent = message
  notice.hidden = !message
  if (message)
    noticeTimer = window.setTimeout(() => {
      notice.hidden = true
    }, 9000)
}
function empty(s: string) {
  return '<p class="empty">' + esc(s) + '</p>'
}
function holder(key: string, label: string, action: string, button: string, limit: number) {
  return (
    '<div class="composer" data-form="' +
    action +
    '"><label class="label" for="field-' +
    action +
    '">' +
    esc(label) +
    '</label><textarea id="field-' +
    action +
    '" name="message" maxlength="' +
    limit +
    '" data-draft="' +
    esc(key) +
    '" rows="2" required ' +
    (busy ? 'disabled' : '') +
    '>' +
    esc(drafts.get(key) || '') +
    '</textarea><button type="button" data-do="submit" class="primary" ' +
    (busy ? 'disabled' : '') +
    '>' +
    esc(button) +
    '</button></div>'
  )
}
function choose(type: string, value: string, label: string) {
  return (
    '<label class="select">' +
    esc(label) +
    '<select data-select="' +
    type +
    '" ' +
    (busy ? 'disabled' : '') +
    '>' +
    phone!.config.people
      .filter((x) => !x.groupOnly)
      .map(
        (x) =>
          '<option value="' +
          esc(x.id) +
          '" ' +
          (x.id === value ? 'selected' : '') +
          '>' +
          esc(x.name) +
          '</option>',
      )
      .join('') +
    '</select></label>'
  )
}
function stamp(time: number) {
  return new Date(time).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}
function who(id: string) {
  if (id === 'self') return '我'
  return (
    phone!.config.people.find((c) => c.id === id)?.name ??
    phone!.config.groups.find((c) => c.id === id)?.name ??
    '故事联系人'
  )
}
function retry(item: Item) {
  const unsaved = phone!.needsSave(item.id)
  return (
    '<p class="hint">' +
    (unsaved
      ? '回复已生成，等待保存。'
      : busy
        ? '正在处理…'
        : '上次生成未完成或未确认。重新生成可能再次消耗额度。') +
    '</p>' +
    (busy ? '' : btn(unsaved ? '重试保存' : '重新生成', 'retry', item.id, 'subtle'))
  )
}
function browserVoice() {
  return (
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined' &&
    window.speechSynthesis.getVoices().length > 0
  )
}
function voiceMode() {
  return supports('media.speak') ? '角色朗读' : browserVoice() ? '设备朗读' : ''
}
function speakButton(item: Item) {
  const mode = voiceMode()
  return mode ? btn(mode, 'speak', item.id, 'subtle') : ''
}
const tiles: [Page, string, string][] = [
  ['chat', '微聊', '✉'],
  ['contacts', '通讯录', '☏'],
  ['peek', '查岗', '⌕'],
  ['feed', '朋友圈', '◎'],
  ['voice', '语音', '♫'],
]
function render() {
  const p = phone
  if (!p) return
  const cfg = p.config
  const allowed = tiles.filter(([key]) => (key === 'peek' ? cfg.peek : key === 'voice' || cfg.chat))
  const headings: Record<Page, string> = {
    home: cfg.title,
    chat: '微聊',
    contacts: '通讯录',
    thread: who(thread),
    peek: '查岗',
    feed: '朋友圈',
    voice: '语音',
  }
  const nav =
    '<header>' +
    (page === 'home'
      ? '<span class="eyebrow">' +
        esc(new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })) +
        '</span>'
      : btn('‹ 返回', 'back', '', 'back')) +
    '<h1>' +
    esc(headings[page]) +
    '</h1></header>'
  let html = ''
  if (page === 'home') {
    const items = [...p.items.values()]
      .filter((x) => x.state === 'ready' && ['clue', 'turn', 'post'].includes(x.kind))
      .sort((a, b) => b.time - a.time)
      .slice(0, 3)
    html =
      '<div class="identity"><span class="seal">' +
      esc(Array.from(cfg.people[0].name)[0]) +
      '</span><div><small>当前角色</small><strong>' +
      esc(cfg.people[0].name) +
      '</strong></div></div>' +
      '<div class="tiles">' +
      allowed
        .map(
          ([k, label, icon]) =>
            '<button class="tile t-' +
            k +
            '" data-do="page" data-id="' +
            k +
            '"><span aria-hidden="true">' +
            icon +
            '</span><strong>' +
            label +
            '</strong></button>',
        )
        .join('') +
      '</div>' +
      '<h2>最近记录</h2>' +
      (items.length
        ? '<div class="list">' +
          items
            .map((x) =>
              row(
                x.kind === 'clue'
                  ? x.text
                  : x.kind === 'post'
                    ? '朋友圈 · ' + who(x.author)
                    : who(x.target),
                x.reply || x.text,
                'record',
                x.id,
              ),
            )
            .join('') +
          '</div>'
        : empty('私聊、查岗和动态会保存在这次会话里。'))
    html += '<footer class="credit">手机玩法与角色配置参考 狸猫机 Tanuki Phone（fannnnnnn）</footer>'
  } else if (page === 'contacts' || page === 'chat') {
    html =
      '<div class="list">' +
      [...cfg.people.filter((x) => !x.groupOnly), ...cfg.groups]
        .map((c) => {
          const last = ordered(p.items, 'turn', c.id).at(-1)
          const sub =
            page === 'chat' && last
              ? last.reply || last.text
              : 'members' in c
                ? '群聊 · ' + c.members.map(who).join('、')
                : c.relation || '联系人'
          return row(c.name, sub, 'thread', c.id, 'members' in c ? '群' : '')
        })
        .join('') +
      '</div>'
  } else if (page === 'thread') {
    const turns = ordered(p.items, 'turn', thread)
    html =
      '<div class="messages">' +
      (turns.length
        ? turns
            .map(
              (x) =>
                '<article><small>' +
                esc(stamp(x.time)) +
                '</small><p class="bubble mine">' +
                esc(x.text) +
                '</p>' +
                (x.state === 'ready'
                  ? '<p class="bubble">' + esc(x.reply) + '</p>' + speakButton(x)
                  : retry(x)) +
                '</article>',
            )
            .join('')
        : empty('发一条消息，开始这段手机对话。')) +
      '</div>' +
      holder('chat.' + thread, '发给' + who(thread), 'send', '发送并生成回复', 1200)
  } else if (page === 'peek') {
    html =
      choose('peek', focusPerson, '查看谁的手机') +
      '<div class="cards">' +
      categories
        .map((category) => {
          const id = clueId(focusPerson, category),
            clue = p.items.get(id)
          return (
            '<article class="card"><h2>' +
            esc(category) +
            '</h2>' +
            (clue?.state === 'ready'
              ? '<p class="body">' +
                esc(clue.reply) +
                '</p><div class="actions">' +
                btn('带回主聊草稿', 'bring', id, 'pill') +
                (cfg.chat ? btn('写进动态', 'share', id, 'subtle') : '') +
                '</div>'
              : clue
                ? retry(clue)
                : btn('生成一条线索', 'clue', category, 'pill')) +
            '</article>'
          )
        })
        .join('') +
      '</div>'
  } else if (page === 'feed') {
    const posts = ordered(p.items, 'post').reverse()
    html =
      '<p class="scope">本次故事的联系人可见</p>' +
      holder('feed', '写一条动态', 'post', '发表动态', 800) +
      '<div class="invite">' +
      choose('feed', feedPerson, '邀请联系人') +
      btn('生成新动态', 'invite', '', 'pill') +
      '</div><div class="cards">' +
      (posts.length
        ? posts
            .map((x) => {
              const liked = p.items.get('like.' + x.id)?.text === '1',
                comments = ordered(p.items, 'comment', x.id)
              const source = x.target ? p.items.get(x.target) : undefined
              return (
                '<article class="card"><div class="byline"><strong>' +
                esc(who(x.author)) +
                '</strong><small>' +
                esc(stamp(x.time)) +
                '</small></div>' +
                (x.state !== 'ready'
                  ? retry(x)
                  : '<p class="body">' +
                    esc(x.reply || x.text) +
                    '</p>' +
                    (source ? '<small>来自查岗 · ' + esc(source.text) + '</small>' : '') +
                    '<div class="actions">' +
                    btn(liked ? '取消赞' : '赞', 'like', x.id, 'subtle') +
                    btn('评论', 'comment-open', x.id, 'subtle') +
                    '</div>' +
                    comments
                      .map((c) => '<p class="comment"><b>我</b> ' + esc(c.text) + '</p>')
                      .join('') +
                    (activeComment === x.id
                      ? holder('comment.' + x.id, '评论这条动态', 'comment', '发布评论', 400)
                      : '')) +
                '</article>'
              )
            })
            .join('')
        : empty('在这里留下第一条动态，或邀请一位联系人分享近况。')) +
      '</div>'
  } else if (page === 'voice') {
    const turns = ordered(p.items, 'turn')
      .filter((x) => x.state === 'ready')
      .reverse()
    html =
      (cfg.clips.length
        ? '<h2>角色录音</h2>' +
          cfg.clips
            .map(
              (c) =>
                '<article class="card"><strong>' +
                esc(c.title) +
                '</strong><small class="block">' +
                esc(who(c.person)) +
                '</small><audio controls preload="none" aria-label="' +
                esc(c.title) +
                '" src="' +
                esc(c.url) +
                '"></audio></article>',
            )
            .join('')
        : '') +
      '<h2>消息朗读</h2>' +
      (voiceMode() && turns.length
        ? turns
            .slice(0, 30)
            .map(
              (x) =>
                '<article class="card"><strong>' +
                esc(who(x.target)) +
                '</strong><p>' +
                esc(x.reply) +
                '</p>' +
                speakButton(x) +
                '</article>',
            )
            .join('')
        : empty(
            voiceMode()
              ? '收到手机私聊回复后，可以在这里点播。'
              : '当前端未提供消息朗读。角色卡配置的录音可在此播放。',
          ))
  }
  root.innerHTML =
    nav +
    '<section>' +
    html +
    '</section>' +
    (busy ? '<div class="working" role="status">正在处理…</div>' : '')
}
let activeComment = ''
function change(next: Page) {
  page = next
  render()
  window.scrollTo(0, 0)
}
async function run(task: (p: PhoneSession) => Promise<void>) {
  const p = phone,
    version = epoch
  if (!p || busy) return
  busy = true
  note('')
  render()
  try {
    await task(p)
  } catch (e) {
    if (version === epoch) note(e instanceof Error ? e.message : '操作未完成，请重试。')
  } finally {
    if (version === epoch) {
      busy = false
      render()
    }
  }
}
root.addEventListener('input', (e) => {
  const field = e.target
  if (field instanceof HTMLTextAreaElement && field.dataset.draft)
    drafts.set(field.dataset.draft, field.value)
})
root.addEventListener('change', (e) => {
  const el = e.target
  if (!(el instanceof HTMLSelectElement)) return
  if (el.dataset.select === 'peek') focusPerson = el.value
  else feedPerson = el.value
  render()
})
function submitDraft(button: HTMLButtonElement) {
  const form = button.closest<HTMLElement>('[data-form]')
  const field = form?.querySelector<HTMLTextAreaElement>('textarea')
  if (!form || !field) return
  const body = text(field.value, field.maxLength),
    key = field.dataset.draft!
  if (!body || busy) return
  const action = form.dataset.form
  void run(async (p) => {
    if (action === 'send') {
      const item = entry('turn', thread, 'self', body)
      try {
        await p.generate(item)
      } finally {
        if (phone === p && p.items.has(item.id)) drafts.delete(key)
      }
    } else {
      const item =
        action === 'post'
          ? entry('post', feedSource, 'self', body)
          : entry('comment', activeComment, 'self', body)
      await p.save(item)
      if (phone === p) {
        drafts.delete(key)
        if (action === 'post') feedSource = ''
        else activeComment = ''
      }
    }
  })
}
root.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-do]')
  if (!b || busy || !phone) return
  if (b.dataset.do === 'submit') return submitDraft(b)
  const p = phone,
    a = b.dataset.do,
    id = b.dataset.id || '',
    item = p.items.get(id)
  if (a === 'page') return change(id as Page)
  if (a === 'back') return change(page === 'thread' ? 'chat' : 'home')
  if (a === 'thread') {
    thread = id
    return change('thread')
  }
  if (a === 'record' && item) {
    if (item.kind === 'turn') {
      thread = item.target
      return change('thread')
    }
    if (item.kind === 'clue') {
      focusPerson = item.author
      return change('peek')
    }
    return change('feed')
  }
  if (a === 'comment-open') {
    activeComment = activeComment === id ? '' : id
    render()
    root.querySelector<HTMLTextAreaElement>('[data-form="comment"] textarea')?.focus()
    return
  }
  if (a === 'share' && item) {
    const quote = item.text + '：' + item.reply,
      current = drafts.get('feed') || ''
    if (!current.includes(quote)) drafts.set('feed', current ? current + '\n' + quote : quote)
    feedSource = id
    return change('feed')
  }
  if (a === 'speak' && item) {
    if (supports('media.speak')) {
      void sdk.media.speak(item.reply, { voice: 'character' }).catch((e) => note(e.message))
      return
    }
    if (browserVoice()) {
      window.speechSynthesis.cancel()
      const say = new SpeechSynthesisUtterance(item.reply)
      say.lang = 'zh-CN'
      say.onerror = () => note('设备朗读暂不可用。')
      window.speechSynthesis.speak(say)
    }
    return
  }
  void run(async (p) => {
    if (a === 'retry' && item) await p.generate(item)
    if (a === 'clue' && categories.includes(id as Category)) {
      const clue = entry('clue', focusPerson, focusPerson, id)
      clue.id = clueId(focusPerson, id as Category)
      await p.generate(clue)
    }
    if (a === 'invite') await p.generate(entry('post', '', feedPerson, ''))
    if (a === 'bring' && item) {
      await p.bring(item)
      if (phone === p) note('已放入主聊草稿，返回后可编辑并发送。')
    }
    if (a === 'like' && item) {
      const like = entry('like', id, 'self', '1')
      like.id = 'like.' + id
      if (p.items.get(like.id)?.text === '1') like.text = '0'
      await p.save(like)
    }
  })
})
async function connect() {
  const version = ++epoch
  phone?.close()
  phone = undefined
  busy = false
  page = 'home'
  thread = focusPerson = feedPerson = 'role'
  activeComment = feedSource = ''
  drafts.clear()
  note('')
  window.speechSynthesis?.cancel()
  root.innerHTML = '<h1>小手机</h1>' + empty('正在连接角色会话…')
  try {
    await sdk.init()
    if (version !== epoch) return
    const id = await port.scope()
    const packed: unknown = JSON.parse(document.getElementById('card-config')?.textContent || '{}')
    const setup = await sessionConfig(packed)
    if (version !== epoch) return
    const session = new PhoneSession(port, id, configure(setup.source, setup.name))
    await session.load()
    if (version !== epoch) {
      session.close()
      return
    }
    phone = session
    render()
  } catch {
    if (version !== epoch) return
    root.innerHTML =
      '<h1>小手机</h1>' +
      empty('请从玩家 AI 的角色会话打开小手机。如果已经在会话内，请重新连接。') +
      '<button id="reconnect">重新连接</button>'
    root.querySelector('#reconnect')?.addEventListener('click', () => void connect())
  }
}
sdk.chat.onChatChanged(() => void connect())
window.speechSynthesis?.addEventListener('voiceschanged', () => {
  if (!busy && page === 'voice') render()
})
void connect()
