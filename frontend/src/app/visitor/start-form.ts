import { Component, inject, signal } from '@angular/core'
import { FormControl, ReactiveFormsModule } from '@angular/forms'
import { VisitorChat } from './visitor-chat'

@Component({
  selector: 'app-start-form',
  imports: [ReactiveFormsModule],
  template: `
    <form class="start-form" (submit)="submit($event)">
      <label>
        Your name
        <input [formControl]="name" maxlength="60" autocomplete="name" dir="auto" />
      </label>
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error }}</p>
      }
      <button type="submit" class="button" [disabled]="busy() || !name.value.trim()">
        {{ busy() ? 'Starting…' : 'Start chat' }}
      </button>
    </form>
  `,
  styles: ':host { display: contents }',
})
export class StartForm {
  private readonly session = inject(VisitorChat)

  protected readonly name = new FormControl('', { nonNullable: true })
  protected readonly busy = signal(false)
  protected readonly error = signal<string | null>(null)

  protected async submit(event: Event): Promise<void> {
    event.preventDefault()
    this.busy.set(true)
    this.error.set(null)
    try {
      await this.session.start(this.name.value)
    } catch (error) {
      this.error.set((error as Error).message)
      this.busy.set(false)
    }
  }
}
