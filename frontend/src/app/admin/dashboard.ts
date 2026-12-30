import { Component, computed, effect, inject, input, signal } from '@angular/core'
import { Title } from '@angular/platform-browser'
import { FileLoader } from '../chat/file-loader'
import { Icon } from '../chat/icon'
import type { Admin } from '../core/models'
import { AdminChat } from './admin-chat'
import { AdminSession } from './admin-session'
import { ConversationList } from './conversation-list'
import { ConversationPane } from './conversation-pane'
import { SettingsDialog } from './settings-dialog'

@Component({
  selector: 'app-dashboard',
  imports: [ConversationList, ConversationPane, Icon, SettingsDialog],
  providers: [AdminChat, { provide: FileLoader, useExisting: AdminChat }],
  templateUrl: './dashboard.html',
  styles: ':host { display: contents }',
})
export class Dashboard {
  readonly admin = input.required<Admin>()

  private readonly session = inject(AdminSession)
  protected readonly chat = inject(AdminChat)
  protected readonly showSettings = signal(false)

  /** Opened conversations stay on the page, so that switching between them keeps drafts and recordings. */
  protected readonly panes = computed(() =>
    (this.chat.conversations() ?? [])
      .filter(({ id }) => this.chat.messages()[id] || id === this.chat.selectedId())
      .sort((a, b) => a.id - b.id),
  )

  constructor() {
    const title = inject(Title)
    const unread = computed(() =>
      (this.chat.conversations() ?? []).reduce((sum, c) => sum + (c.status === 'Open' ? c.unreadCount : 0), 0),
    )
    effect((onCleanup) => {
      title.setTitle(unread() ? `(${unread()}) Chat dashboard` : 'Chat dashboard')
      onCleanup(() => title.setTitle('Chat dashboard'))
    })
  }

  protected signOut(): void {
    // If this fails the admin is still signed in, and can try again.
    this.session.signOut().catch(() => {})
  }
}
