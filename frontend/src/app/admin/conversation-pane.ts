import { Component, computed, inject, input } from '@angular/core'
import { Composer } from '../chat/composer'
import { Icon } from '../chat/icon'
import { MessageList } from '../chat/message-list'
import type { ConversationSummary } from '../core/models'
import { AdminChat } from './admin-chat'
import { CloseButton } from './close-button'

@Component({
  selector: 'app-conversation-pane',
  imports: [CloseButton, Composer, Icon, MessageList],
  templateUrl: './conversation-pane.html',
  styles: ':host { display: contents }',
})
export class ConversationPane {
  readonly conversation = input.required<ConversationSummary>()
  readonly maxFileSizeMb = input.required<number>()

  protected readonly chat = inject(AdminChat)
  protected readonly isOpen = computed(() => this.conversation().status === 'Open')
  protected readonly active = computed(() => this.conversation().id === this.chat.selectedId())
  protected readonly messages = computed(() => this.chat.messages()[this.conversation().id])
}
