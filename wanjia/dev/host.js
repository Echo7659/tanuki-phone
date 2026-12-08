const frame = document.querySelector('#panel'),
  scope = document.querySelector('#scope'),
  draft = document.querySelector('#draft')
const drafts = new Map(),
  capabilities = [
    'character.getInfo',
    'variable.get',
    'storage.get',
    'storage.set',
    'storage.keys',
    'chat.generateRaw',
    'chat.getConversationId',
    'chat.getHistory',
    'model.getCurrent',
    'chat.getInput',
    'chat.setInput',
  ]
let token = '',
  frameId = ''
function load() {
  token = crypto.randomUUID()
  frameId = ''
  draft.value = drafts.get(scope.value) || ''
  frame.src = '/panel?session=' + scope.value + '&load=' + crypto.randomUUID()
}
scope.addEventListener('change', load)
document.querySelector('#refresh').addEventListener('click', load)
draft.addEventListener('input', () => drafts.set(scope.value, draft.value))
const scenarios = { 1: ['林澈', '阿禾', '两张夜班车票'], 2: ['许岚', '小乔', '两张周末戏票'] }
async function call(method, args, id) {
  const [role, friend, secret] = scenarios[id]
  const state = '/state?session=' + id
  switch (method) {
    case 'sdk.capabilities':
      return capabilities
    case 'chat.getConversationId':
      return Number(id)
    case 'model.getCurrent':
      return 'demo'
    case 'character.getInfo':
      return { id: Number(id), name: role }
    case 'variable.get':
      return {
        name: role + '的小手机',
        contacts: [{ id: 'friend', name: friend, relation: '好友' }],
        groups: [{ id: 'trip', name: '出行小群', members: ['role', 'friend'] }],
        voiceClips: [{ contactId: 'role', title: '播放测试音', url: './preview-tone.wav' }],
      }
    case 'chat.getHistory':
      return [{ id: '42', role: 'user', content: '刚看见你把两张票放进了口袋。' }]
    case 'storage.keys':
      return (await fetch(state)).json()
    case 'storage.get':
      return (await fetch(state + '&key=' + encodeURIComponent(args[0]))).json()
    case 'storage.set': {
      const response = await fetch(state + '&key=' + encodeURIComponent(args[0]), {
        method: 'PUT',
        body: JSON.stringify(args[1]),
      })
      if (!response.ok) throw Error('保存失败')
      return
    }
    case 'chat.getInput':
      return draft.value
    case 'chat.setInput':
      draft.value = String(args[0])
      drafts.set(id, draft.value)
      return
    case 'chat.generateRaw': {
      const system = String(args[0][0].content)
      await new Promise((r) => setTimeout(r, 240))
      if (system.includes('手机记录')) return '20:35 · ' + secret + '，付款备注写着「第二张先留着」。'
      if (system.includes('生活动态')) return '把那段出发前的日子记下来了。等见面再慢慢说。'
      if (system.includes('群成员')) return friend + '：东西都带齐了，路上见。'
      return '第二张还在我这儿。你想知道它留给了谁？'
    }
    default:
      throw Error('演示宿主未实现 ' + method)
  }
}
window.addEventListener('message', async (e) => {
  if (e.source !== frame.contentWindow || e.data?.type !== '__charx_rpc__') return
  const m = e.data,
    source = e.source,
    active = token,
    id = scope.value
  if (m.method === 'sdk.init') {
    frameId = m.iframeId
    source.postMessage(
      {
        type: '__charx_ready__',
        iframeId: frameId,
        token,
        origin: location.origin,
        capabilities: ['model.selection'],
      },
      '*',
    )
    return
  }
  if (m.iframeId !== frameId || m.token !== token) return
  try {
    const result = await call(m.method, m.args, id)
    if (m.id && active === token)
      source.postMessage({ type: '__charx_rpc_response__', iframeId: frameId, id: m.id, result }, '*')
  } catch (e) {
    if (m.id && active === token)
      source.postMessage(
        { type: '__charx_rpc_response__', iframeId: frameId, id: m.id, error: String(e) },
        '*',
      )
  }
})
load()
