import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Sender } from '../types'
import { Attachment, type LoadFile } from './Attachment'
import { formatTime } from './format'
import type { ChatMessage } from './messages'

interface Props {
  messages: ChatMessage[]
  me: Sender
  loadFile: LoadFile
  onRetry: (message: ChatMessage) => void
  emptyText: string
}

export function MessageList({ messages, me, loadFile, onRetry, emptyText }: Props) {
  const list = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const lastTop = useRef(0)

  // Stay at the newest message, also when images load or the window changes size, unless the reader scrolled up.
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (atEnd.current) list.current!.scrollTop = list.current!.scrollHeight
    })
    observer.observe(list.current!)
    observer.observe(content.current!)
    return () => observer.disconnect()
  }, [])

  const last = messages.at(-1)
  useLayoutEffect(() => {
    if (last?.sender === me) atEnd.current = true
    if (atEnd.current) list.current!.scrollTop = list.current!.scrollHeight
  }, [last?.clientMessageId, last?.sender, me])

  return (
    <div
      ref={list}
      className="messages"
      role="log"
      aria-label="Messages"
      tabIndex={0}
      onScroll={({ currentTarget: el }) => {
        // Only an upward scroll comes from the reader; the content can also grow while this event is on its way.
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 60) atEnd.current = true
        else if (el.scrollTop < lastTop.current) atEnd.current = false
        lastTop.current = el.scrollTop
      }}
    >
      <div ref={content} className="messages-content">
        {messages.length === 0 && <p className="messages-empty">{emptyText}</p>}
        {messages.map((message) => (
          <MessageItem key={message.sender + message.clientMessageId} {...{ message, me, loadFile, onRetry }} />
        ))}
      </div>
    </div>
  )
}

function MessageItem({ message, me, loadFile, onRetry }: { message: ChatMessage } & Pick<Props, 'me' | 'loadFile' | 'onRetry'>) {
  if (message.sender === 'System') {
    return (
      <p className="system-message">
        {message.text} <time dateTime={message.sentAt}>{formatTime(message.sentAt)}</time>
      </p>
    )
  }

  const mine = message.sender === me
  const failed = message.delivery?.state === 'failed' ? message.delivery : null
  return (
    <article className={`message ${mine ? 'mine' : 'theirs'}`}>
      <div className={`bubble ${message.kind === 'Text' ? 'text' : ''}`}>
        {message.kind === 'Text' ? <p dir="auto">{message.text}</p> : <Attachment message={message} loadFile={loadFile} />}
      </div>
      {failed ? (
        <p className="message-failed" role="alert">
          {failed.error}
          {failed.canRetry && (
            <button type="button" className="link" onClick={() => onRetry(message)}>
              Try again
            </button>
          )}
        </p>
      ) : (
        <p className="message-meta">
          <time dateTime={message.sentAt}>{formatTime(message.sentAt)}</time>
          {mine && <span className={message.seenAt ? 'seen' : ''}>{deliveryLabel(message)}</span>}
        </p>
      )}
    </article>
  )
}

function deliveryLabel(message: ChatMessage): string {
  if (message.delivery) return 'Sending…'
  return message.seenAt ? '✓✓ Seen' : '✓ Sent'
}
