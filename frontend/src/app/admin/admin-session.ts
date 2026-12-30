import { inject, Injectable, signal } from '@angular/core'
import { AdminApi } from '../core/admin-api'
import { ApiError } from '../core/api-error'
import type { Admin } from '../core/models'

type SessionState =
  | { step: 'checking' }
  | { step: 'signedOut' }
  | { step: 'offline' }
  | { step: 'signedIn'; admin: Admin }

/** Whether the admin is signed in. The sign-in itself is a cookie that only the server can read. */
@Injectable()
export class AdminSession {
  private readonly api = inject(AdminApi)
  private readonly current = signal<SessionState>({ step: 'checking' })
  readonly state = this.current.asReadonly()

  constructor() {
    void this.check()
  }

  async check(): Promise<void> {
    try {
      this.current.set({ step: 'signedIn', admin: await this.api.me() })
    } catch (error) {
      const isSignedOut = error instanceof ApiError && error.status === 401
      this.current.set({ step: isSignedOut ? 'signedOut' : 'offline' })
    }
  }

  async signIn(username: string, password: string): Promise<void> {
    await this.api.login(username, password)
    await this.check()
  }

  async signOut(): Promise<void> {
    await this.api.logout()
    this.expire()
  }

  /** Called when the server no longer accepts the sign-in. */
  expire(): void {
    this.current.set({ step: 'signedOut' })
  }
}
