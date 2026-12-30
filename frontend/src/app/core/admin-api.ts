import { HttpClient } from '@angular/common/http'
import { inject, Injectable } from '@angular/core'
import { firstValueFrom } from 'rxjs'
import type { Admin, ConversationSummary, Message, Settings } from './models'
import { toFormData, type Upload } from './upload'

/** The admin's HTTP endpoints. The browser sends the sign-in cookie by itself. */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient)

  async login(username: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post('/api/admin/login', { username, password }))
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post('/api/admin/logout', null))
  }

  me(): Promise<Admin> {
    return firstValueFrom(this.http.get<Admin>('/api/admin/me'))
  }

  conversations(): Promise<ConversationSummary[]> {
    return firstValueFrom(this.http.get<ConversationSummary[]>('/api/admin/conversations'))
  }

  messages(id: number): Promise<Message[]> {
    return firstValueFrom(this.http.get<Message[]>(`/api/admin/conversations/${id}/messages`))
  }

  async close(id: number): Promise<void> {
    await firstValueFrom(this.http.post(`/api/admin/conversations/${id}/close`, null))
  }

  sendFile(id: number, clientMessageId: string, upload: Upload): Promise<Message> {
    const form = toFormData(clientMessageId, upload)
    return firstValueFrom(this.http.post<Message>(`/api/admin/conversations/${id}/files`, form))
  }

  loadFile(id: number): Promise<Blob> {
    return firstValueFrom(this.http.get(`/api/admin/files/${id}`, { responseType: 'blob' }))
  }

  settings(): Promise<Settings> {
    return firstValueFrom(this.http.get<Settings>('/api/admin/settings'))
  }

  saveSettings(settings: Settings): Promise<Settings> {
    return firstValueFrom(this.http.put<Settings>('/api/admin/settings', settings))
  }
}
