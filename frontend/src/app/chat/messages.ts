import { ApiError } from '../core/api-error'
import type { Message, MessageKind, MessagesSeen, Sender } from '../core/models'
import type { Upload } from '../core/upload'

/** A message on screen. One that the server has not confirmed yet has a delivery state. */
export interface ChatMessage extends Message {
  delivery?: { state: 'sending' } | { state: 'failed'; error: string; canRetry: boolean }
  /** Kept until the server confirms the message, so that a failed send can be retried. */
  upload?: Upload
}

const documentPattern = /\.(pdf|docx?|xlsx?|txt)$/i

export interface FileContent {
  upload: Upload
  /** Only for voice recordings. */
  durationSeconds?: number
}

/** What someone wants to send. */
export type Content = { text: string } | FileContent

export function createPending(sender: Sender, conversationId: number, content: Content): ChatMessage {
  const upload = 'upload' in content ? content.upload : undefined
  const kind: MessageKind = !upload ? 'Text' : upload.isVoice ? 'Voice' : documentPattern.test(upload.name) ? 'Document' : 'Image'
  return {
    id: 0,
    conversationId,
    sender,
    kind,
    text: 'text' in content ? content.text : null,
    file: upload
      ? {
          id: 0,
          name: upload.name,
          contentType: upload.blob.type,
          size: upload.blob.size,
          durationSeconds: 'durationSeconds' in content ? (content.durationSeconds ?? null) : null,
        }
      : null,
    clientMessageId: crypto.randomUUID(),
    sentAt: new Date().toISOString(),
    seenAt: null,
    delivery: { state: 'sending' },
    upload,
  }
}

/**
 * Adds messages from the server. The same message can arrive more than once (as an event, as the answer
 * to a send, and after reconnecting), so messages are matched by their ids. Unconfirmed ones stay last.
 */
export function mergeMessages(current: ChatMessage[], incoming: Message[]): ChatMessage[] {
  const key = (message: Message) => `${message.sender}:${message.clientMessageId}`
  const byKey = new Map(current.map((message) => [key(message), message]))
  for (const message of incoming) {
    const known = byKey.get(key(message))
    byKey.set(key(message), { ...message, seenAt: message.seenAt ?? known?.seenAt ?? null })
  }
  const order = (message: ChatMessage) => message.id || Infinity
  return [...byKey.values()].sort((a, b) => (order(a) === order(b) ? 0 : order(a) - order(b)))
}

export function applySeen(messages: ChatMessage[], seen: MessagesSeen): ChatMessage[] {
  const ids = new Set(seen.messageIds)
  return messages.map((message) => (ids.has(message.id) ? { ...message, seenAt: seen.seenAt } : message))
}

export function setDelivery(
  messages: ChatMessage[],
  clientMessageId: string,
  delivery: ChatMessage['delivery'],
): ChatMessage[] {
  return messages.map((message) =>
    // A message with an id has already been confirmed by the server.
    message.clientMessageId === clientMessageId && !message.id ? { ...message, delivery } : message,
  )
}

/** Describes a failed send. Trying again is pointless when the server rejected the message itself. */
export function describeFailure(error: unknown): ChatMessage['delivery'] {
  if (!(error instanceof ApiError)) return { state: 'failed', error: 'Not sent. Check your connection.', canRetry: true }
  return { state: 'failed', error: error.message, canRetry: error.status === 0 || error.status >= 500 }
}

/** The newest message from the other side that has not been marked as seen, or null. */
export function lastUnseenId(messages: ChatMessage[], other: Sender): number | null {
  return messages.findLast((message) => message.sender === other && !message.seenAt)?.id ?? null
}
