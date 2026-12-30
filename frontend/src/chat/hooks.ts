import type { HubConnection } from '@microsoft/signalr'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting'

/**
 * Starts a connection and keeps it running until the component unmounts.
 * @param create Must be stable; a new function replaces the connection. Null means no connection.
 * @param refresh Loads the current state over HTTP. Runs after every (re)connect to catch up, and now and then
 *   while disconnected, because only an HTTP answer shows that the session is no longer valid.
 */
export function useConnection(create: (() => HubConnection) | null, refresh: () => void) {
  const [state, setState] = useState<ConnectionState>('connecting')
  const [connection, setConnection] = useState<HubConnection | null>(null)
  const latestRefresh = useRef(refresh)
  useEffect(() => {
    latestRefresh.current = refresh
  })

  useEffect(() => {
    if (!create) return
    const hub = create()
    let stopped = false
    let retry: ReturnType<typeof setTimeout>

    const ready = () => {
      if (stopped) return
      setState('connected')
      latestRefresh.current()
    }
    const start = async () => {
      try {
        await hub.start()
        ready()
      } catch {
        if (!stopped) retry = setTimeout(start, 3000)
      }
    }

    hub.onreconnecting(() => setState('reconnecting'))
    hub.onreconnected(ready)
    setState('connecting')
    setConnection(hub)
    void start()

    return () => {
      stopped = true
      clearTimeout(retry)
      setConnection(null)
      void hub.stop()
    }
  }, [create])

  useEffect(() => {
    if (!create || state === 'connected') return
    const timer = setInterval(() => latestRefresh.current(), 10_000)
    return () => clearInterval(timer)
  }, [create, state])

  return { connection, state }
}

function subscribeToVisibility(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}

/** True while this browser tab is the one on screen. */
export function usePageVisible(): boolean {
  return useSyncExternalStore(subscribeToVisibility, () => document.visibilityState === 'visible')
}
