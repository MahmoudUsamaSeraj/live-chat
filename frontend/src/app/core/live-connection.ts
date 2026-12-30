import { signal } from '@angular/core'
import { HubConnectionBuilder, LogLevel, type HubConnection } from '@microsoft/signalr'

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting'

const retryDelays = [0, 1000, 2000, 5000]
const longestRetryDelay = 10_000
const startRetryDelay = 3000
const refreshInterval = 10_000

/** A SignalR connection that never stops trying to reconnect until it is stopped. */
export class LiveConnection {
  private readonly hub: HubConnection
  private readonly currentState = signal<ConnectionState>('connecting')
  readonly state = this.currentState.asReadonly()

  private stopped = false
  private retryTimer?: ReturnType<typeof setTimeout>
  private refreshTimer?: ReturnType<typeof setInterval>

  /**
   * @param refresh Loads the current state over HTTP. Runs after every (re)connect to catch up, and now and then
   *   while disconnected, because only an HTTP answer shows that the session is no longer valid.
   */
  constructor(
    path: string,
    private readonly refresh: () => void,
    token?: string,
  ) {
    this.hub = new HubConnectionBuilder()
      .withUrl(path, token ? { accessTokenFactory: () => token } : {})
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: ({ previousRetryCount }) => retryDelays[previousRetryCount] ?? longestRetryDelay,
      })
      .configureLogging(LogLevel.None)
      .build()
    this.hub.onreconnecting(() => {
      if (!this.stopped) this.currentState.set('reconnecting')
    })
    this.hub.onreconnected(() => this.ready())
  }

  on<T>(event: string, handle: (payload: T) => void): this {
    this.hub.on(event, (payload: T) => {
      if (!this.stopped) handle(payload)
    })
    return this
  }

  start(): this {
    this.refreshTimer = setInterval(() => {
      if (this.currentState() !== 'connected') this.refresh()
    }, refreshInterval)
    void this.connect()
    return this
  }

  invoke<T = void>(method: string, ...args: unknown[]): Promise<T> {
    return this.hub.invoke<T>(method, ...args)
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.retryTimer)
    clearInterval(this.refreshTimer)
    void this.hub.stop()
  }

  private async connect(): Promise<void> {
    try {
      await this.hub.start()
      this.ready()
    } catch {
      if (!this.stopped) this.retryTimer = setTimeout(() => void this.connect(), startRetryDelay)
    }
  }

  private ready(): void {
    if (this.stopped) return
    this.currentState.set('connected')
    this.refresh()
  }
}
