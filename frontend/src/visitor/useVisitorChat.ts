import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError, createConnection, visitorApi, type Upload } from '../api'
import { useConnection, usePageVisible } from '../chat/hooks'
import { applySeen, createPending, lastUnseenId, mergeMessages, setDelivery, type ChatMessage } from '../chat/messages'
import type { CloseReason, Message, MessagesSeen, SendResult, VisitorChat, VisitorLimits } from '../types'

// Per tab: a refresh resumes the chat, and every new tab is a separate visitor.
const storageKey = 'livechat.token'

export const hasStoredSession = () => sessionStorage.getItem(storageKey) !== null

type Chat = Omit<VisitorChat, 'messages'>

/** The visitor's conversation: its state, its connection, and everything the visitor can do. */
export function useVisitorChat(isOpen: boolean) {
  const [token, setToken] = useState(() => sessionStorage.getItem(storageKey))
  const [chat, setChat] = useState<Chat | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])

  const forget = useCallback(() => {
    sessionStorage.removeItem(storageKey)
    setToken(null)
    setChat(null)
    setMessages([])
  }, [])

  const show = useCallback(({ messages, ...chat }: VisitorChat) => {
    setChat(chat)
    setMessages((current) => mergeMessages(current, messages))
  }, [])

  const load = useCallback(async () => {
    if (!token) return
    try {
      show(await visitorApi.load(token))
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) forget()
      // Otherwise the connection is down, and reconnecting loads the chat again.
    }
  }, [token, show, forget])

  // Load over plain HTTP first, so that an expired token is noticed even though the connection is refused.
  useEffect(() => void load(), [load])

  const create = useMemo(() => {
    if (!token) return null
    return () => {
      const hub = createConnection('/hubs/visitor', token)
      hub.on('MessageReceived', (message: Message) => setMessages((current) => mergeMessages(current, [message])))
      hub.on('MessagesSeen', (seen: MessagesSeen) => setMessages((current) => applySeen(current, seen)))
      hub.on('LimitsChanged', (limits: VisitorLimits) => setChat((current) => current && { ...current, limits }))
      hub.on('ChatClosed', (closeReason: CloseReason) =>
        setChat((current) => current && { ...current, status: 'Closed', closeReason }),
      )
      return hub
    }
  }, [token])
  const { connection, state: connectionState } = useConnection(create, load)

  const visible = usePageVisible()
  const unseenId = lastUnseenId(messages, 'Admin')
  useEffect(() => {
    if (isOpen && visible && unseenId && connection && connectionState === 'connected') {
      connection.invoke('MarkSeen', unseenId).catch(() => {})
    }
  }, [isOpen, visible, unseenId, connection, connectionState])

  /** Tells the server that a reply is on its way, so that the chat does not time out meanwhile. */
  const reportProgress = useCallback(() => {
    connection?.invoke('ResponseInProgress').catch(() => {})
  }, [connection])

  async function deliver(message: ChatMessage) {
    setMessages((current) => setDelivery(current, message.clientMessageId, { state: 'sending' }))
    try {
      let sent: Message
      if (message.upload) {
        reportProgress()
        sent = await visitorApi.sendFile(token!, message.clientMessageId, message.upload)
      } else {
        const result: SendResult = await connection!.invoke('SendText', message.clientMessageId, message.text)
        if (!result.message) throw new ApiError(400, result.error!.code, result.error!.message)
        sent = result.message
      }
      setMessages((current) => mergeMessages(current, [sent]))
    } catch (error) {
      const text = error instanceof ApiError ? error.message : 'Not sent. Check your connection.'
      setMessages((current) => setDelivery(current, message.clientMessageId, { state: 'failed', error: text }))
    }
  }

  function send(content: Parameters<typeof createPending>[2]) {
    const message = createPending('Visitor', 0, content)
    setMessages((current) => [...current, message])
    void deliver(message)
  }

  return {
    hasSession: token !== null,
    chat,
    messages,
    connectionState,
    unread: messages.filter((message) => message.sender === 'Admin' && !message.seenAt).length,
    start: async (name: string) => {
      const started = await visitorApi.start(name)
      sessionStorage.setItem(storageKey, started.token)
      setMessages([])
      show(started.chat)
      setToken(started.token)
    },
    startOver: forget,
    sendText: (text: string) => send({ text }),
    sendFile: (upload: Upload, durationSeconds?: number) => send({ upload, durationSeconds }),
    retry: deliver,
    reportProgress,
    loadFile: useCallback((id: number) => visitorApi.loadFile(token!, id), [token]),
  }
}
