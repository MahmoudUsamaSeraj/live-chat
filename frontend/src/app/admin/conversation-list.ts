import { Component, computed, input, output } from '@angular/core'
import type { ConversationSummary } from '../core/models'
import { ConversationRow, lastActivity } from './conversation-row'

@Component({
  selector: 'app-conversation-list',
  imports: [ConversationRow],
  template: `
    <nav class="conversation-list" aria-label="Users">
      <h2>Active users ({{ active().length }})</h2>
      <ul>
        @for (conversation of active(); track conversation.id) {
          <li>
            <app-conversation-row
              [conversation]="conversation"
              [selected]="conversation.id === selectedId()"
              (choose)="choose.emit(conversation.id)"
            />
          </li>
        } @empty {
          <li class="list-empty">Nobody is chatting right now. New chats appear here by themselves.</li>
        }
      </ul>
      @if (closed().length > 0) {
        <h2>Closed in the last 24 hours</h2>
        <ul>
          @for (conversation of closed(); track conversation.id) {
            <li>
              <app-conversation-row
                [conversation]="conversation"
                [selected]="conversation.id === selectedId()"
                (choose)="choose.emit(conversation.id)"
              />
            </li>
          }
        </ul>
      }
    </nav>
  `,
  styles: ':host { display: contents }',
})
export class ConversationList {
  readonly conversations = input.required<ConversationSummary[]>()
  readonly selectedId = input.required<number | null>()
  readonly choose = output<number>()

  private readonly sorted = computed(() =>
    this.conversations().toSorted((a, b) => lastActivity(b).localeCompare(lastActivity(a))),
  )
  protected readonly active = computed(() => this.sorted().filter((c) => c.status === 'Open'))
  protected readonly closed = computed(() => this.sorted().filter((c) => c.status === 'Closed'))
}
