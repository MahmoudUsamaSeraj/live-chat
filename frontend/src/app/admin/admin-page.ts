import { Component, inject } from '@angular/core'
import { AdminSession } from './admin-session'
import { Dashboard } from './dashboard'
import { LoginForm } from './login-form'

@Component({
  selector: 'app-admin-page',
  imports: [Dashboard, LoginForm],
  providers: [AdminSession],
  template: `
    @let state = session.state();
    @switch (state.step) {
      @case ('checking') {
        <p class="notice">Loading…</p>
      }
      @case ('offline') {
        <div class="notice">
          <p>The server cannot be reached.</p>
          <button type="button" class="button" (click)="session.check()">Try again</button>
        </div>
      }
      @case ('signedOut') {
        <app-login-form />
      }
      @case ('signedIn') {
        <app-dashboard [admin]="state.admin" />
      }
    }
  `,
  styles: ':host { display: contents }',
})
export class AdminPage {
  protected readonly session = inject(AdminSession)
}
