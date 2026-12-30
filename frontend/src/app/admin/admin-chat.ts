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
import { AdminApi } from '../core/admin-api'
import { ApiError } from '../core/api-error'
import { LiveConnection } from '../core/live-connection'
import type { ConversationSummary, Message, MessagesSeen, SendResult } from '../core/models'
import { PageVisibility } from '../core/page-visibility'
import { AdminSession } from './admin-session'

/** Every conversation of the dashboard, over a single connection. */
@Injectable()
export class AdminChat extends FileLoader {
  private readonly api = inject(AdminApi)
  private readonly session = inject(AdminSession)
  private readonly page = inject(PageVisibility)

  private readonly currentConversations = signal<ConversationSummary[] | null>(null)
  private readonly currentSelectedId = signal<number | null>(null)
  /** Messages by conversation. Undefined until they have been loaded. */
  private readonly currentMessages = signal<Partial<Record<number, ChatMessage[]>>>({})
  /** The conversations that have been opened. Messages for the others only change the list. */
  private readonly opened = new Set<number>()

  /** Null while loading. */
  readonly conversations = this.currentConversations.asReadonly()
  readonly selectedId = this.currentSelectedId.asReadonly()
  readonly messages = this.currentMessages.asReadonly()

  private readonly unseenId = computed(() => {
    const id = this.selectedId()
    return lastUnseenId((id !== null && this.messages()[id]) || [], 'Visitor')
  })

  private readonly connection = new LiveConnection('/hubs/admin', () => void this.loadAll())
    .on<Message>('MessageReceived', (message) => this.receive(message.conversationId, [message]))
    .on<MessagesSeen>('MessagesSeen', (seen) =>
      this.update(seen.conversationId, (current) => applySeen(current, seen)),
    )
    .on<ConversationSummary>('ConversationChanged', (changed) =>
      this.currentConversations.update((all) => [...(all ?? []).filter((c) => c.id !== changed.id), changed]),
    )
  readonly connectionState = this.connection.state

  constructor() {
    super()

    // Load over plain HTTP first, so that an expired sign-in is noticed even though the connection is refused.
    void this.loadAll()
    this.connection.start()
    inject(DestroyRef).onDestroy(() => this.connection.stop())

    effect(() => {
      const id = this.selectedId()
      const unseenId = this.unseenId()
      if (id !== null && this.page.visible() && unseenId && this.connectionState() === 'connected') {
        this.connection.invoke('MarkSeen', id, unseenId).catch(() => {})
      }
    })
  }

  select(id: number | null): void {
    this.currentSelectedId.set(id)
    if (id === null || this.opened.has(id)) return
    this.opened.add(id)
    // If this fails the connection is down, and reconnecting loads it.
    this.loadMessages(id).catch(() => {})
  }

  send(conversationId: number, content: Content): void {
    const message = createPending('Admin', conversationId, content)
    this.update(conversationId, (current) => [...current, message])
    void this.deliver(message)
  }

  async deliver(message: ChatMessage): Promise<void> {
    const { conversationId, clientMessageId, upload, text } = message
    this.update(conversationId, (current) => setDelivery(current, clientMessageId, { state: 'sending' }))
    try {
      let sent: Message
      if (upload) {
        sent = await this.api.sendFile(conversationId, clientMessageId, upload)
      } else {
        const result = await this.connection.invoke<SendResult>('SendText', conversationId, clientMessageId, text)
        if (!result.message) throw new ApiError(400, result.error!.code, result.error!.message)
        sent = result.message
      }
      this.receive(conversationId, [sent])
    } catch (error) {
      this.update(conversationId, (current) => setDelivery(current, clientMessageId, describeFailure(error)))
    }
  }

  loadFile(id: number): Promise<Blob> {
    return this.api.loadFile(id)
  }

  private async loadAll(): Promise<void> {
    try {
      const [conversations] = await Promise.all([
        this.api.conversations(),
        ...[...this.opened].map((id) => this.loadMessages(id)),
      ])
      this.currentConversations.set(conversations)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) this.session.expire()
      // Otherwise the connection is down, and reconnecting loads everything again.
    }
  }

  private async loadMessages(id: number): Promise<void> {
    this.receive(id, await this.api.messages(id))
  }

  private receive(conversationId: number, messages: Message[]): void {
    this.update(conversationId, (current) => mergeMessages(current, messages))
  }

  private update(id: number, change: (current: ChatMessage[]) => ChatMessage[]): void {
    if (!this.opened.has(id)) return
    this.currentMessages.update((all) => ({ ...all, [id]: change(all[id] ?? []) }))
  }
}
