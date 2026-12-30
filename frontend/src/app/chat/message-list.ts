import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core'
import type { Sender } from '../core/models'
import { MessageItem } from './message-item'
import type { ChatMessage } from './messages'

@Component({
  selector: 'app-message-list',
  imports: [MessageItem],
  template: `
    <div #content class="messages-content">
      @for (message of messages(); track message.sender + message.clientMessageId) {
        <app-message-item [message]="message" [me]="me()" (retry)="retry.emit($event)" />
      } @empty {
        <p class="messages-empty">{{ emptyText() }}</p>
      }
    </div>
  `,
  host: {
    class: 'messages',
    role: 'log',
    'aria-label': 'Messages',
    tabindex: '0',
    '(scroll)': 'onScroll()',
  },
})
export class MessageList {
  readonly messages = input.required<ChatMessage[]>()
  readonly me = input.required<Sender>()
  readonly emptyText = input.required<string>()
  readonly retry = output<ChatMessage>()

  private readonly list = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement
  private readonly content = viewChild.required<ElementRef<HTMLElement>>('content')
  private readonly last = computed(() => this.messages().at(-1), {
    equal: (a, b) => a?.clientMessageId === b?.clientMessageId && a?.sender === b?.sender,
  })

  private atEnd = true
  private lastTop = 0

  constructor() {
    // Stay at the newest message, also when images load or the window changes size, unless the reader scrolled up.
    const observer = new ResizeObserver(() => this.stayAtEnd())
    afterNextRender(() => {
      observer.observe(this.list)
      observer.observe(this.content().nativeElement)
    })
    inject(DestroyRef).onDestroy(() => observer.disconnect())

    afterRenderEffect(() => {
      if (this.last()?.sender === this.me()) this.atEnd = true
      this.stayAtEnd()
    })
  }

  protected onScroll(): void {
    const { scrollHeight, scrollTop, clientHeight } = this.list
    // Only an upward scroll comes from the reader; the content can also grow while this event is on its way.
    if (scrollHeight - scrollTop - clientHeight < 60) this.atEnd = true
    else if (scrollTop < this.lastTop) this.atEnd = false
    this.lastTop = scrollTop
  }

  private stayAtEnd(): void {
    if (this.atEnd) this.list.scrollTop = this.list.scrollHeight
  }
}
