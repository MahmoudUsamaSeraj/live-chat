import { afterNextRender, Component, inject, signal, viewChild, type ElementRef } from '@angular/core'
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms'
import { AdminSession } from './admin-session'

@Component({
  selector: 'app-login-form',
  imports: [ReactiveFormsModule],
  template: `
    <main class="login">
      <form [formGroup]="form" (ngSubmit)="submit()" ngNativeValidate>
        <h1>Chat dashboard</h1>
        <label>
          Username
          <input #username name="username" formControlName="username" autocomplete="username" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            formControlName="password"
            autocomplete="current-password"
            required
          />
        </label>
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error }}</p>
        }
        <button type="submit" class="button" [disabled]="busy()">{{ busy() ? 'Signing in…' : 'Sign in' }}</button>
      </form>
    </main>
  `,
  styles: ':host { display: contents }',
})
export class LoginForm {
  private readonly session = inject(AdminSession)

  protected readonly form = inject(NonNullableFormBuilder).group({ username: '', password: '' })
  protected readonly busy = signal(false)
  protected readonly error = signal<string | null>(null)

  private readonly username = viewChild.required<ElementRef<HTMLInputElement>>('username')

  constructor() {
    afterNextRender(() => this.username().nativeElement.focus())
  }

  protected async submit(): Promise<void> {
    const { username, password } = this.form.getRawValue()
    this.busy.set(true)
    this.error.set(null)
    try {
      await this.session.signIn(username, password)
    } catch (error) {
      this.error.set((error as Error).message)
      this.busy.set(false)
    }
  }
}
