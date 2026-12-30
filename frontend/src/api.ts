import { HubConnectionBuilder, LogLevel, type HubConnection } from '@microsoft/signalr'
import type { Admin, ApiErrorBody, ConversationSummary, Message, Settings, StartedChat, VisitorChat } from './types'

/** An error answer from the server, with a message that can be shown to the user. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

async function request(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let response: Response
  try {
    response = await fetch(path, { ...init, headers })
  } catch {
    throw new ApiError(0, 'offline', 'No connection to the server.')
  }
  if (response.ok) return response

  const body = (await response.json().catch(() => null)) as ApiErrorBody | null
  throw new ApiError(response.status, body?.code ?? 'unknown', body?.message ?? 'Something went wrong. Please try again.')
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export interface Upload {
  blob: Blob
  name: string
  isVoice: boolean
}

async function sendFile(path: string, clientMessageId: string, upload: Upload, token?: string): Promise<Message> {
  const form = new FormData()
  form.append('file', upload.blob, upload.name)
  form.append('clientMessageId', clientMessageId)
  form.append('isVoice', String(upload.isVoice))
  return (await request(path, { method: 'POST', body: form }, token)).json()
}

export const visitorApi = {
  start: async (name: string): Promise<StartedChat> => (await request('/api/visitor/chat', json('POST', { name }))).json(),
  load: async (token: string): Promise<VisitorChat> => (await request('/api/visitor/chat', {}, token)).json(),
  sendFile: (token: string, clientMessageId: string, upload: Upload) =>
    sendFile('/api/visitor/files', clientMessageId, upload, token),
  loadFile: async (token: string, id: number) => (await request(`/api/visitor/files/${id}`, {}, token)).blob(),
}

export const adminApi = {
  login: (username: string, password: string) => request('/api/admin/login', json('POST', { username, password })),
  logout: () => request('/api/admin/logout', { method: 'POST' }),
  me: async (): Promise<Admin> => (await request('/api/admin/me')).json(),
  conversations: async (): Promise<ConversationSummary[]> => (await request('/api/admin/conversations')).json(),
  messages: async (id: number): Promise<Message[]> => (await request(`/api/admin/conversations/${id}/messages`)).json(),
  close: (id: number) => request(`/api/admin/conversations/${id}/close`, { method: 'POST' }),
  sendFile: (id: number, clientMessageId: string, upload: Upload) =>
    sendFile(`/api/admin/conversations/${id}/files`, clientMessageId, upload),
  loadFile: async (id: number) => (await request(`/api/admin/files/${id}`)).blob(),
  settings: async (): Promise<Settings> => (await request('/api/admin/settings')).json(),
  saveSettings: async (settings: Settings): Promise<Settings> =>
    (await request('/api/admin/settings', json('PUT', settings))).json(),
}

const retryDelays = [0, 1000, 2000, 5000]
const longestRetryDelay = 10_000

/** Creates a connection that never stops trying to reconnect. */
export function createConnection(path: string, token?: string): HubConnection {
  return new HubConnectionBuilder()
    .withUrl(path, token ? { accessTokenFactory: () => token } : {})
    .withAutomaticReconnect({
      nextRetryDelayInMilliseconds: ({ previousRetryCount }) => retryDelays[previousRetryCount] ?? longestRetryDelay,
    })
    .configureLogging(LogLevel.None)
    .build()
}
