import { useCallback, useEffect, useState } from 'react'
import { adminApi, ApiError } from '../api'
import type { Admin } from '../types'
import { Dashboard } from './Dashboard'
import { LoginForm } from './LoginForm'

type State = { step: 'checking' } | { step: 'signedOut' } | { step: 'offline' } | { step: 'signedIn'; admin: Admin }

export function AdminPage() {
  const [state, setState] = useState<State>({ step: 'checking' })

  const check = useCallback(async () => {
    try {
      setState({ step: 'signedIn', admin: await adminApi.me() })
    } catch (error) {
      setState({ step: error instanceof ApiError && error.status === 401 ? 'signedOut' : 'offline' })
    }
  }, [])
  useEffect(() => void check(), [check])

  const signedOut = useCallback(() => setState({ step: 'signedOut' }), [])

  switch (state.step) {
    case 'checking':
      return <p className="notice">Loading…</p>
    case 'offline':
      return (
        <div className="notice">
          <p>The server cannot be reached.</p>
          <button type="button" className="button" onClick={check}>
            Try again
          </button>
        </div>
      )
    case 'signedOut':
      return <LoginForm onSignedIn={check} />
    case 'signedIn':
      return <Dashboard admin={state.admin} onSignedOut={signedOut} />
  }
}
