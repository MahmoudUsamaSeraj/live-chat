import { useState, type FormEvent } from 'react'
import { Composer } from '../chat/Composer'
import { Icon } from '../chat/Icon'
import { MessageList } from '../chat/MessageList'
import { hasStoredSession, useVisitorChat } from './useVisitorChat'

export function VisitorPage() {
  const [isOpen, setIsOpen] = useState(hasStoredSession)
  const session = useVisitorChat(isOpen)
  const { chat } = session

  return (
    <div className="visitor-page">
      <main className="welcome">
        <h1>How can we help?</h1>
        <p>Chat with our support team. You can send photos, documents and voice messages too.</p>
        {!isOpen && (
          <button type="button" className="button" onClick={() => setIsOpen(true)}>
            <Icon name="chat" /> {session.hasSession ? 'Return to chat' : 'Open chat'}
            {session.unread > 0 && <span className="badge">{session.unread}</span>}
          </button>
        )}
      </main>

      {/* Hidden, not removed, so that a half-written message survives minimising. */}
      <section className="chat-window" aria-label="Chat" hidden={!isOpen}>
        <header className="chat-header">
          <div>
            <h2>Support</h2>
            <ConnectionLabel state={session.hasSession ? session.connectionState : null} />
          </div>
          <button type="button" className="icon-button" onClick={() => setIsOpen(false)} aria-label="Minimise chat">
            <Icon name="minimize" />
          </button>
        </header>

        {!session.hasSession ? (
          <StartForm onStart={session.start} />
        ) : !chat ? (
          <p className="notice">Loading your chat…</p>
        ) : (
          <>
            <MessageList
              messages={session.messages}
              me="Visitor"
              loadFile={session.loadFile}
              onRetry={session.retry}
              emptyText={`Hi ${chat.visitorName}, write us a message and we will reply here.`}
            />
            {chat.status === 'Open' ? (
              <Composer
                active={isOpen}
                maxCharacters={chat.limits.maxMessageCharacters}
                maxVoiceSeconds={chat.limits.maxVoiceMinutes * 60}
                maxFileSizeMb={chat.limits.maxFileSizeMb}
                onSendText={session.sendText}
                onSendFile={session.sendFile}
                onRecording={session.reportProgress}
              />
            ) : (
              <footer className="closed">
                <p>{chat.closeReason === 'ClosedByAdmin' ? 'Support has closed this chat.' : 'This chat has ended.'}</p>
                <button type="button" className="button" onClick={session.startOver}>
                  Start new chat
                </button>
              </footer>
            )}
          </>
        )}
      </section>
    </div>
  )
}

function ConnectionLabel({ state }: { state: 'connecting' | 'connected' | 'reconnecting' | null }) {
  if (state === null) return <p className="status">Tell us your name to begin</p>
  const label = { connecting: 'Connecting…', connected: 'Connected', reconnecting: 'Connection lost. Reconnecting…' }[state]
  return (
    <p className="status" role="status">
      <span className={`dot ${state === 'connected' ? 'online' : ''}`} /> {label}
    </p>
  )
}

function StartForm({ onStart }: { onStart: (name: string) => Promise<void> }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      await onStart(name)
    } catch (error) {
      setError((error as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="start-form" onSubmit={submit}>
      <label>
        Your name
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required autoComplete="name" dir="auto" />
      </label>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="button" disabled={busy || !name.trim()}>
        {busy ? 'Starting…' : 'Start chat'}
      </button>
    </form>
  )
}
