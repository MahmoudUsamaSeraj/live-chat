import { formatTime } from '../chat/format'
import type { ConversationSummary } from '../types'

interface Props {
  conversations: ConversationSummary[] | null
  selectedId: number | null
  onSelect: (id: number) => void
}

const lastActivity = (c: ConversationSummary) => c.lastMessage?.sentAt ?? c.createdAt

export function ConversationList({ conversations, selectedId, onSelect }: Props) {
  if (!conversations) return <p className="list-empty">Loading chats…</p>

  const sorted = conversations.toSorted((a, b) => lastActivity(b).localeCompare(lastActivity(a)))
  const active = sorted.filter((c) => c.status === 'Open')
  const closed = sorted.filter((c) => c.status === 'Closed')
  const row = (conversation: ConversationSummary) => (
    <ConversationRow
      key={conversation.id}
      conversation={conversation}
      selected={conversation.id === selectedId}
      onSelect={() => onSelect(conversation.id)}
    />
  )

  return (
    <nav className="conversation-list" aria-label="Users">
      <h2>Active users ({active.length})</h2>
      {active.length === 0 ? (
        <p className="list-empty">Nobody is chatting right now. New chats appear here by themselves.</p>
      ) : (
        <ul>{active.map(row)}</ul>
      )}
      {closed.length > 0 && (
        <>
          <h2>Closed in the last 24 hours</h2>
          <ul>{closed.map(row)}</ul>
        </>
      )}
    </nav>
  )
}

function ConversationRow({ conversation, selected, onSelect }: { conversation: ConversationSummary; selected: boolean; onSelect: () => void }) {
  const isOpen = conversation.status === 'Open'
  return (
    <li>
      <button type="button" className="conversation" aria-current={selected || undefined} onClick={onSelect}>
        <span className="conversation-name">
          {isOpen && (
            <span className={`dot ${conversation.isOnline ? 'online' : ''}`} role="img" aria-label={conversation.isOnline ? 'Online' : 'Offline'} />
          )}
          <strong dir="auto">{conversation.visitorName}</strong>
        </span>
        <time dateTime={lastActivity(conversation)}>{formatTime(lastActivity(conversation))}</time>
        <span className="conversation-preview" dir="auto">
          {preview(conversation)}
        </span>
        {isOpen && conversation.unreadCount > 0 && (
          <span className="badge" aria-label={`${conversation.unreadCount} unread`}>
            {conversation.unreadCount}
          </span>
        )}
      </button>
    </li>
  )
}

function preview({ lastMessage }: ConversationSummary): string {
  if (!lastMessage) return 'No messages yet'
  if (lastMessage.sender === 'System') return 'Ended without a response'
  const content = lastMessage.kind === 'Text' ? lastMessage.text : { Image: 'Photo', Document: 'Document', Voice: 'Voice message' }[lastMessage.kind]
  return lastMessage.sender === 'Admin' ? `You: ${content}` : content!
}
