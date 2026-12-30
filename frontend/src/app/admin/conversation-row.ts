import { Component, computed, input, output } from '@angular/core'
import { ClockPipe } from '../chat/format'
import type { ConversationSummary } from '../core/models'

export const lastActivity = (conversation: ConversationSummary) =>
  conversation.lastMessage?.sentAt ?? conversation.createdAt

@Component({
  selector: 'app-conversation-row',
  imports: [ClockPipe],
  template: `
    @let user = conversation();
    <button type="button" class="conversation" [attr.aria-current]="selected() || null" (click)="choose.emit()">
      <span class="conversation-name">
        @if (isOpen()) {
          <span
            class="dot"
            [class.online]="user.isOnline"
            role="img"
            [attr.aria-label]="user.isOnline ? 'Online' : 'Offline'"
          ></span>
        }
        <strong dir="auto">{{ user.visitorName }}</strong>
      </span>
      <time [attr.datetime]="time()">{{ time() | clock }}</time>
      <span class="conversation-preview" dir="auto">{{ preview() }}</span>
      @if (isOpen() && user.unreadCount > 0) {
        <span class="badge" [attr.aria-label]="user.unreadCount + ' unread'">{{ user.unreadCount }}</span>
      }
    </button>
  `,
  styles: ':host { display: contents }',
})
export class ConversationRow {
  readonly conversation = input.required<ConversationSummary>()
  readonly selected = input.required<boolean>()
  readonly choose = output<void>()

  protected readonly isOpen = computed(() => this.conversation().status === 'Open')
  protected readonly time = computed(() => lastActivity(this.conversation()))
  protected readonly preview = computed(() => describe(this.conversation()))
}

function describe({ lastMessage }: ConversationSummary): string {
  if (!lastMessage) return 'No messages yet'
  if (lastMessage.sender === 'System') return 'Ended without a response'
  const content = { Text: lastMessage.text ?? '', Image: 'Photo', Document: 'Document', Voice: 'Voice message' }[
    lastMessage.kind
  ]
  return lastMessage.sender === 'Admin' ? `You: ${content}` : content
}
