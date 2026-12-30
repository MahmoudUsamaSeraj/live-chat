import { Component, computed, inject } from '@angular/core'
import { Composer } from '../chat/composer'
import { FileLoader } from '../chat/file-loader'
import { Icon } from '../chat/icon'
import { MessageList } from '../chat/message-list'
import { StartForm } from './start-form'
import { VisitorChat } from './visitor-chat'

@Component({
  selector: 'app-visitor-page',
  imports: [Composer, Icon, MessageList, StartForm],
  providers: [VisitorChat, { provide: FileLoader, useExisting: VisitorChat }],
  templateUrl: './visitor-page.html',
  styles: ':host { display: contents }',
})
export class VisitorPage {
  protected readonly session = inject(VisitorChat)
  protected readonly isOpen = this.session.isOpen

  protected readonly connectionLabel = computed(
    () =>
      ({
        connecting: 'Connecting…',
        connected: 'Connected',
        reconnecting: 'Connection lost. Reconnecting…',
      })[this.session.connectionState()],
  )
}
