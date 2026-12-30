import { Component, effect, input, signal, untracked } from '@angular/core'
import type { LoadBlob } from './file-loader'

@Component({
  selector: 'app-image-attachment',
  template: `
    @if (failed()) {
      <p class="image-placeholder">Could not load {{ name() }}</p>
    } @else if (url(); as url) {
      <a [href]="url" target="_blank" rel="noreferrer" class="image">
        <img [src]="url" [alt]="name()" (error)="failed.set(true)" />
      </a>
    } @else {
      <p class="image-placeholder">Loading image…</p>
    }
  `,
  styles: ':host { display: contents }',
})
export class ImageAttachment {
  /** Changes when the server confirms the message. The image is then loaded again, from the server. */
  readonly fileId = input.required<number>()
  readonly name = input.required<string>()
  readonly load = input.required<LoadBlob>()

  protected readonly url = signal<string | null>(null)
  protected readonly failed = signal(false)

  constructor() {
    effect((onCleanup) => {
      this.fileId()
      let current = true
      let created: string | undefined
      onCleanup(() => {
        current = false
        if (created) URL.revokeObjectURL(created)
      })

      untracked(() => {
        this.url.set(null)
        this.failed.set(false)
        this.load()().then(
          (blob) => {
            if (!current) return
            created = URL.createObjectURL(blob)
            this.url.set(created)
          },
          () => {
            if (current) this.failed.set(true)
          },
        )
      })
    })
  }
}
