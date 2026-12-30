import { useCallback, useEffect, useRef, useState } from 'react'
import { adminApi, ApiError, createConnection, type Upload } from '../api'
import { useConnection, usePageVisible } from '../chat/hooks'
import { applySeen, createPending, lastUnseenId, mergeMessages, setDelivery, type ChatMessage } from '../chat/messages'
import type { ConversationSummary, Message, MessagesSeen, SendResult } from '../types'

const noMessages: ChatMessage[] = []

/** Every conversation of the dashboard, over a single connection. */
export function useAdminChat(onSignedOut: () => void) {
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  /** Messages of the conversations that have been opened. Events for the others only change the list. */
  const [messages, setMessages] = useState<Record<number, ChatMessage[]>>({})
  const opened = useRef(new Set<number>())

  const update = useCallback((id: number, change: (current: ChatMessage[]) => ChatMessage[]) => {
    if (!opened.current.has(id)) return
    setMessages((all) => ({ ...all, [id]: change(all[id] ?? noMessages) }))
  }, [])

  const loadMessages = useCallback(
    async (id: number) => {
      const loaded = await adminApi.messages(id)
      update(id, (current) => mergeMessages(current, loaded))
    },
    [update],
  )

  const loadAll = useCallback(async () => {
    try {
      const [list] = await Promise.all([adminApi.conversations(), ...[...opened.current].map(loadMessages)])
      setConversations(list)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSignedOut()
      // Otherwise the connection is down, and reconnecting loads everything again.
    }
  }, [loadMessages, onSignedOut])

  // Load over plain HTTP first, so that an expired sign-in is noticed even though the connection is refused.
  useEffect(() => void loadAll(), [loadAll])

  const create = useCallback(() => {
    const hub = createConnection('/hubs/admin')
    hub.on('MessageReceived', (message: Message) =>
      update(message.conversationId, (current) => mergeMessages(current, [message])),
    )
    hub.on('MessagesSeen', (seen: MessagesSeen) => update(seen.conversationId, (current) => applySeen(current, seen)))
    hub.on('ConversationChanged', (changed: ConversationSummary) =>
      setConversations((current) => [...(current ?? []).filter((c) => c.id !== changed.id), changed]),
    )
    return hub
  }, [update])
  const { connection, state: connectionState } = useConnection(create, loadAll)

  const visible = usePageVisible()
  const unseenId = lastUnseenId((selectedId !== null && messages[selectedId]) || noMessages, 'Visitor')
  useEffect(() => {
    if (selectedId !== null && visible && unseenId && connection && connectionState === 'connected') {
      connection.invoke('MarkSeen', selectedId, unseenId).catch(() => {})
    }
  }, [selectedId, visible, unseenId, connection, connectionState])

  async function deliver(message: ChatMessage) {
    const { conversationId, clientMessageId, upload } = message
    update(conversationId, (current) => setDelivery(current, clientMessageId, { state: 'sending' }))
    try {
      let sent: Message
      if (upload) {
        sent = await adminApi.sendFile(conversationId, clientMessageId, upload)
      } else {
        const result: SendResult = await connection!.invoke('SendText', conversationId, clientMessageId, message.text)
        if (!result.message) throw new ApiError(400, result.error!.code, result.error!.message)
        sent = result.message
      }
      update(conversationId, (current) => mergeMessages(current, [sent]))
    } catch (error) {
      const text = error instanceof ApiError ? error.message : 'Not sent. Check your connection.'
      update(conversationId, (current) => setDelivery(current, clientMessageId, { state: 'failed', error: text }))
    }
  }

  function send(conversationId: number, content: Parameters<typeof createPending>[2]) {
    const message = createPending('Admin', conversationId, content)
    update(conversationId, (current) => [...current, message])
    void deliver(message)
  }

  return {
    conversations,
    selectedId,
    messages,
    connectionState,
    select: (id: number | null) => {
      setSelectedId(id)
      if (id !== null && !opened.current.has(id)) {
        opened.current.add(id)
        // If this fails the connection is down, and reconnecting loads it.
        loadMessages(id).catch(() => {})
      }
    },
    sendText: (id: number, text: string) => send(id, { text }),
    sendFile: (id: number, upload: Upload, durationSeconds?: number) => send(id, { upload, durationSeconds }),
    retry: deliver,
    close: adminApi.close,
  }
}
