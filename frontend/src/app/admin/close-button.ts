import { Component, inject, input, signal } from '@angular/core'
import { AdminApi } from '../core/admin-api'

/** Closing ends the chat for the user as well, so it takes a second click. */
@Component({
  selector: 'app-close-button',
  template: `
    @if (step() === 'idle') {
      <button type="button" class="button secondary" (click)="step.set('confirm')">Close chat</button>
    } @else {
      <span class="confirm">
        {{ step() === 'failed' ? 'Could not close.' : 'End this chat?' }}
        <button type="button" class="button danger" [disabled]="step() === 'closing'" (click)="close()">
          {{ step() === 'failed' ? 'Try again' : 'End chat' }}
        </button>
        <button type="button" class="button secondary" [disabled]="step() === 'closing'" (click)="step.set('idle')">
          Keep open
        </button>
      </span>
    }
  `,
  styles: ':host { display: contents }',
})
export class CloseButton {
  readonly conversationId = input.required<number>()

  private readonly api = inject(AdminApi)
  protected readonly step = signal<'idle' | 'confirm' | 'closing' | 'failed'>('idle')

  protected async close(): Promise<void> {
    this.step.set('closing')
    try {
      // The server then announces the change, which removes this button.
      await this.api.close(this.conversationId())
    } catch {
      this.step.set('failed')
    }
  }
}
