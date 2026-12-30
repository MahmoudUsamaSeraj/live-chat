import { Component, input, signal } from '@angular/core'
import type { LoadBlob } from './file-loader'
import { FileSizePipe } from './format'
import { Icon } from './icon'

@Component({
  selector: 'app-document-attachment',
  imports: [FileSizePipe, Icon],
  template: `
    <button
      type="button"
      class="document"
      (click)="download()"
      [disabled]="state() === 'loading'"
      [attr.aria-label]="'Download ' + name()"
    >
      <app-icon name="document" />
      <span>
        <strong dir="auto">{{ name() }}</strong>
        <small>{{ state() === 'failed' ? 'Download failed. Try again.' : (size() | fileSize) }}</small>
      </span>
      <app-icon name="download" />
    </button>
  `,
  styles: ':host { display: contents }',
})
export class DocumentAttachment {
  readonly name = input.required<string>()
  readonly size = input.required<number>()
  readonly load = input.required<LoadBlob>()

  protected readonly state = signal<'idle' | 'loading' | 'failed'>('idle')

  protected async download(): Promise<void> {
    this.state.set('loading')
    try {
      const url = URL.createObjectURL(await this.load()())
      const link = document.createElement('a')
      link.href = url
      link.download = this.name()
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      this.state.set('idle')
    } catch {
      this.state.set('failed')
    }
  }
}
