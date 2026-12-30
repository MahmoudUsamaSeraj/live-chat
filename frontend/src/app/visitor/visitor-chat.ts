import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core'
import { FileLoader } from '../chat/file-loader'
import {
  applySeen,
  createPending,
  describeFailure,
  lastUnseenId,
  mergeMessages,
  setDelivery,
  type ChatMessage,
  type Content,
} from '../chat/messages'
import { ApiError } from '../core/api-error'
import { LiveConnection } from '../core/live-connection'
import type { CloseReason, Message, MessagesSeen, SendResult, VisitorChat as VisitorChatDto, VisitorLimits } from '../core/models'
import { PageVisibility } from '../core/page-visibility'
import { VisitorApi } from '../core/visitor-api'

// Per tab: a refresh resumes the chat, and every new tab is a separate visitor.
const storageKey = 'livechat.token'

type ChatDetails = Omit<VisitorChatDto, 'messages'>

/** The visitor's conversation: its state, its connection, and everything the visitor can do. */
@Injectable()
export class VisitorChat extends FileLoader {
  private readonly api = inject(VisitorApi)
  private readonly page = inject(PageVisibility)

  private readonly token = signal<string | null>(null)
  private readonly connection = signal<LiveConnection | null>(null)
  private readonly currentChat = signal<ChatDetails | null>(null)
  private readonly currentMessages = signal<ChatMessage[]>([])

  readonly chat = this.currentChat.asReadonly()
  readonly messages = this.currentMessages.asReadonly()
  readonly hasSession = computed(() => this.token() !== null)
  readonly connectionState = computed(() => this.connection()?.state() ?? 'connecting')
  readonly unread = computed(() => this.messages().filter((m) => m.sender === 'Admin' && !m.seenAt).length)

  /** Whether the chat window is on the page. Messages count as seen only while it is. */
  readonly isOpen = signal(false)
  private readonly unseenId = computed(() => lastUnseenId(this.messages(), 'Admin'))

  constructor() {
    super()

    const stored = sessionStorage.getItem(storageKey)
    if (stored) {
      this.isOpen.set(true)
      this.connect(stored)
    }

    effect(() => {
      const unseenId = this.unseenId()
      if (this.isOpen() && this.page.visible() && unseenId && this.connectionState() === 'connected') {
        this.connection()!.invoke('MarkSeen', unseenId).catch(() => {})
      }
    })

    inject(DestroyRef).onDestroy(() => this.connection()?.stop())
  }

  async start(name: string): Promise<void> {
    const started = await this.api.start(name)
    sessionStorage.setItem(storageKey, started.token)
    this.show(started.chat)
    this.connect(started.token)
  }

  /** Leaves the current chat, so that a new one can be started. */
  forget(): void {
    sessionStorage.removeItem(storageKey)
    this.connection()?.stop()
    this.connection.set(null)
    this.token.set(null)
    this.currentChat.set(null)
    this.currentMessages.set([])
  }

  send(content: Content): void {
    const message = createPending('Visitor', 0, content)
    this.currentMessages.update((current) => [...current, message])
    void this.deliver(message)
  }

  async deliver(message: ChatMessage): Promise<void> {
    const { clientMessageId, upload, text } = message
    this.currentMessages.update((current) => setDelivery(current, clientMessageId, { state: 'sending' }))
    try {
      let sent: Message
      if (upload) {
        this.reportProgress()
        sent = await this.api.sendFile(this.token()!, clientMessageId, upload)
      } else {
        const result = await this.connection()!.invoke<SendResult>('SendText', clientMessageId, text)
        if (!result.message) throw new ApiError(400, result.error!.code, result.error!.message)
        sent = result.message
      }
      this.receive([sent])
    } catch (error) {
      this.currentMessages.update((current) => setDelivery(current, clientMessageId, describeFailure(error)))
    }
  }

  /** Tells the server that a reply is on its way, so that the chat does not time out meanwhile. */
  reportProgress(): void {
    this.connection()?.invoke('ResponseInProgress').catch(() => {})
  }

  loadFile(id: number): Promise<Blob> {
    return this.api.loadFile(this.token()!, id)
  }

  private connect(token: string): void {
    this.token.set(token)
    // Load over plain HTTP first, so that an expired token is noticed even though the connection is refused.
    void this.load(token)
    this.connection.set(
      new LiveConnection('/hubs/visitor', () => void this.load(token), token)
        .on<Message>('MessageReceived', (message) => this.receive([message]))
        .on<MessagesSeen>('MessagesSeen', (seen) =>
          this.currentMessages.update((current) => applySeen(current, seen)),
        )
        .on<VisitorLimits>('LimitsChanged', (limits) =>
          this.currentChat.update((current) => current && { ...current, limits }),
        )
        .on<CloseReason>('ChatClosed', (closeReason) =>
          this.currentChat.update((current) => current && { ...current, status: 'Closed', closeReason }),
        )
        .start(),
    )
  }

  private async load(token: string): Promise<void> {
    try {
      const chat = await this.api.load(token)
      if (token === this.token()) this.show(chat)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && token === this.token()) this.forget()
      // Otherwise the connection is down, and reconnecting loads the chat again.
    }
  }

  private show({ messages, ...chat }: VisitorChatDto): void {
    this.currentChat.set(chat)
    this.receive(messages)
  }

  private receive(messages: Message[]): void {
    this.currentMessages.update((current) => mergeMessages(current, messages))
  }
}
