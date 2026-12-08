import { CharxSdk } from '@ai_wanjia/sdk'
import { findConfig, obj } from './model.ts'
import type { Port } from './session.ts'

export const sdk = CharxSdk.getInstance()

// The mobile iframe handshake advertises feature flags. Its host returns the full method list over RPC.
let hostCapabilities: ReadonlySet<string> = new Set()
export const supports = (method: string) => hostCapabilities.has(method) || sdk.supports(method)

export async function sessionConfig(fallback: unknown) {
  let capabilities: unknown
  try {
    capabilities = await sdk.getRpc().call<unknown>('sdk.capabilities', [], 2000)
  } catch {
    // Earlier hosts expose their supported flags in the initial handshake only.
  }
  hostCapabilities = new Set(
    Array.isArray(capabilities) ? capabilities.filter((v): v is string => typeof v === 'string') : [],
  )
  const info = await sdk.character.getInfo()
  const configured = supports('variable.get') ? await sdk.variable.get('tanuki_phone_card') : null
  const imported =
    findConfig({ tanuki_phone_card: configured }) ?? findConfig(obj(info).extensions ? info : {})
  return { name: info.name, source: imported ?? fallback }
}
export const port: Port = {
  scope: () => sdk.chat.getConversationId(),
  keys: () => sdk.storage.keys(),
  read: (key) => sdk.storage.get(key),
  write: (key, value) => sdk.storage.set(key, value),
  recentPlayerLines: async () => {
    const messages = await sdk.chat.messages.getAll()
    return messages
      .slice(-8)
      .filter((m) => m.role === 'user' && m.content.trim())
      .slice(-3)
      .map((m) => m.content.slice(0, 420))
  },
  generate: async (system, user, { conversationId, includeCharacterContext }) => {
    const model =
      supports('model.getCurrent') || supports('model.selection') ? await sdk.model.getCurrent() : null
    if ((await sdk.chat.getConversationId()) !== conversationId)
      throw Error('会话已切换，请重新打开小手机。')
    return sdk.chat.generateRaw(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { includeCharacterContext, maxTokens: 420, ...(model ? { model } : {}) },
    )
  },
  draft: () => sdk.chat.getInput(),
  setDraft: (value) => sdk.chat.setInput(value),
}
