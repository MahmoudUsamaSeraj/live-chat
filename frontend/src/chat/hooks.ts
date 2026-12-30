import type { HubConnection } from '@microsoft/signalr'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting'

/**
 * Starts a connection and keeps it running until the component unmounts.
 * @param create Must be stable; a new function replaces the connection. Null means no connection.
 * @param onConnected Runs after every (re)connect, to load whatever was missed.
 */
export function useConnection(create: (() => HubConnection) | null, onConnected: () => void) {
  const [state, setState] = useState<ConnectionState>('connecting')
  const [connection, setConnection] = useState<HubConnection | null>(null)
  const connected = useRef(onConnected)
  useEffect(() => {
    connected.current = onConnected
  })

  useEffect(() => {
    if (!create) return
    const hub = create()
    let stopped = false
    let retry: ReturnType<typeof setTimeout>

    const ready = () => {
      if (stopped) return
      setState('connected')
      connected.current()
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
