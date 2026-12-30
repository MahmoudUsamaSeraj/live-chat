import { useEffect, useState } from 'react'
import { adminApi } from '../api'
import { Icon } from '../chat/Icon'
import type { Admin } from '../types'
import { ConversationList } from './ConversationList'
import { ConversationPane } from './ConversationPane'
import { SettingsDialog } from './SettingsDialog'
import { useAdminChat } from './useAdminChat'

export function Dashboard({ admin, onSignedOut }: { admin: Admin; onSignedOut: () => void }) {
  const chat = useAdminChat(onSignedOut)
  const { conversations, selectedId } = chat
  const [showSettings, setShowSettings] = useState(false)

  const unread = conversations?.reduce((sum, c) => sum + (c.status === 'Open' ? c.unreadCount : 0), 0) ?? 0
  useEffect(() => {
    document.title = unread ? `(${unread}) Chat dashboard` : 'Chat dashboard'
  }, [unread])

  return (
    <div className={`dashboard ${selectedId !== null ? 'has-selection' : ''}`}>
      <aside className="sidebar">
        <header className="sidebar-header">
          <h1>Chats</h1>
          <button type="button" className="icon-button" onClick={() => setShowSettings(true)} aria-label="Settings">
            <Icon name="settings" />
          </button>
          <button type="button" className="link" onClick={() => adminApi.logout().then(onSignedOut, () => {})}>
            Sign out
          </button>
        </header>
        {chat.connectionState !== 'connected' && (
          <p className="connection-banner" role="status">
            {chat.connectionState === 'connecting' ? 'Connecting…' : 'Connection lost. Reconnecting…'}
          </p>
        )}
        <ConversationList conversations={conversations} selectedId={selectedId} onSelect={chat.select} />
      </aside>

      <main className="pane-area">
        {selectedId === null && (
          <div className="notice">
            <h2>No chat selected</h2>
            <p>Choose a user from the list to read and reply.</p>
          </div>
        )}
        {/* Opened conversations stay mounted, so that switching between them keeps drafts and recordings. */}
        {conversations
          ?.filter((conversation) => chat.messages[conversation.id] || conversation.id === selectedId)
          .sort((a, b) => a.id - b.id)
          .map((conversation) => (
            <ConversationPane
              key={conversation.id}
              conversation={conversation}
              messages={chat.messages[conversation.id]}
              active={conversation.id === selectedId}
              maxFileSizeMb={admin.maxFileSizeMb}
              onBack={() => chat.select(null)}
              onSendText={(text) => chat.sendText(conversation.id, text)}
              onSendFile={(upload, seconds) => chat.sendFile(conversation.id, upload, seconds)}
              onRetry={chat.retry}
              onClose={() => chat.close(conversation.id)}
            />
          ))}
      </main>

      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
    </div>
  )
}
