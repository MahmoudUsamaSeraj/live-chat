import { useState } from 'react'
import { adminApi, type Upload } from '../api'
import { Composer } from '../chat/Composer'
import { Icon } from '../chat/Icon'
import { MessageList } from '../chat/MessageList'
import type { ChatMessage } from '../chat/messages'
import type { ConversationSummary } from '../types'

interface Props {
  conversation: ConversationSummary
  /** Undefined while loading. */
  messages: ChatMessage[] | undefined
  active: boolean
  maxFileSizeMb: number
  onBack: () => void
  onSendText: (text: string) => void
  onSendFile: (upload: Upload, durationSeconds?: number) => void
  onRetry: (message: ChatMessage) => void
  onClose: () => Promise<unknown>
}

export function ConversationPane({ conversation, messages, active, maxFileSizeMb, onBack, onSendText, onSendFile, onRetry, onClose }: Props) {
  const isOpen = conversation.status === 'Open'
  return (
    <section className="pane" hidden={!active} aria-label={`Chat with ${conversation.visitorName}`}>
      <header className="chat-header">
        <button type="button" className="icon-button back" onClick={onBack} aria-label="Back to the list">
          <Icon name="back" />
        </button>
        <div>
          <h2 dir="auto">{conversation.visitorName}</h2>
          <p className="status">
            {isOpen ? (
              <>
                <span className={`dot ${conversation.isOnline ? 'online' : ''}`} /> {conversation.isOnline ? 'Online' : 'Offline'}
              </>
            ) : (
              'Closed'
            )}
          </p>
        </div>
        {isOpen && <CloseButton onClose={onClose} />}
      </header>

      {messages ? (
        <MessageList
          messages={messages}
          me="Admin"
          loadFile={adminApi.loadFile}
          onRetry={onRetry}
          emptyText={isOpen ? `${conversation.visitorName} has not written anything yet.` : 'This chat ended without any messages.'}
        />
      ) : (
        <p className="notice">Loading messages…</p>
      )}

      {isOpen ? (
        <Composer
          active={active}
          maxCharacters={null}
          maxVoiceSeconds={null}
          maxFileSizeMb={maxFileSizeMb}
          onSendText={onSendText}
          onSendFile={onSendFile}
        />
      ) : (
        <footer className="closed">
          <p>{conversation.closeReason === 'NoResponse' ? 'This chat ended because the user did not respond.' : 'You closed this chat.'}</p>
        </footer>
      )}
    </section>
  )
}

/** Closing ends the chat for the user as well, so it takes a second click. */
function CloseButton({ onClose }: { onClose: () => Promise<unknown> }) {
  const [step, setStep] = useState<'idle' | 'confirm' | 'closing' | 'failed'>('idle')
  async function close() {
    setStep('closing')
    await onClose().catch(() => setStep('failed'))
  }

  if (step === 'idle') {
    return (
      <button type="button" className="button secondary" onClick={() => setStep('confirm')}>
        Close chat
      </button>
    )
  }
  return (
    <span className="confirm">
      {step === 'failed' ? 'Could not close.' : 'End this chat?'}
      <button type="button" className="button danger" disabled={step === 'closing'} onClick={close}>
        {step === 'failed' ? 'Try again' : 'End chat'}
      </button>
      <button type="button" className="button secondary" disabled={step === 'closing'} onClick={() => setStep('idle')}>
        Keep open
      </button>
    </span>
  )
}
