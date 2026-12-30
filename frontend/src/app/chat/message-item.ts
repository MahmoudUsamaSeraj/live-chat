import { Component, computed, inject, input, output } from '@angular/core'
import type { Sender } from '../core/models'
import { DocumentAttachment } from './document-attachment'
import { FileLoader, type LoadBlob } from './file-loader'
import { ClockPipe } from './format'
import { ImageAttachment } from './image-attachment'
import type { ChatMessage } from './messages'
import { VoicePlayer } from './voice-player'

@Component({
  selector: 'app-message-item',
  imports: [ClockPipe, DocumentAttachment, ImageAttachment, VoicePlayer],
  templateUrl: './message-item.html',
  styles: ':host { display: contents }',
})
export class MessageItem {
  readonly message = input.required<ChatMessage>()
  readonly me = input.required<Sender>()
  readonly retry = output<ChatMessage>()

  private readonly files = inject(FileLoader)

  protected readonly mine = computed(() => this.message().sender === this.me())
  protected readonly failure = computed(() => {
    const { delivery } = this.message()
    return delivery?.state === 'failed' ? delivery : null
  })
  protected readonly deliveryLabel = computed(() => {
    const { delivery, seenAt } = this.message()
    if (delivery) return 'Sending…'
    return seenAt ? '✓✓ Seen' : '✓ Sent'
  })

  protected readonly load: LoadBlob = async () => {
    const { upload, file } = this.message()
    return upload?.blob ?? this.files.loadFile(file!.id)
  }
}
