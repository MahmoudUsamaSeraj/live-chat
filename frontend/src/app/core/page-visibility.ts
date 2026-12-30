import { DOCUMENT, inject, Injectable, signal } from '@angular/core'

/** Tells whether this browser tab is the one on screen. */
@Injectable({ providedIn: 'root' })
export class PageVisibility {
  private readonly document = inject(DOCUMENT)
  private readonly current = signal(this.isVisible())
  readonly visible = this.current.asReadonly()

  constructor() {
    this.document.addEventListener('visibilitychange', () => this.current.set(this.isVisible()))
  }

  private isVisible(): boolean {
    return this.document.visibilityState === 'visible'
  }
}
