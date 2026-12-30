import { HttpClient } from '@angular/common/http'
import { inject, Injectable } from '@angular/core'
import { firstValueFrom } from 'rxjs'
import type { Message, StartedChat, VisitorChat } from './models'
import { toFormData, type Upload } from './upload'

/** The visitor's HTTP endpoints. The token identifies the visitor and the one chat that it opens. */
@Injectable({ providedIn: 'root' })
export class VisitorApi {
  private readonly http = inject(HttpClient)

  start(name: string): Promise<StartedChat> {
    return firstValueFrom(this.http.post<StartedChat>('/api/visitor/chat', { name }))
  }

  load(token: string): Promise<VisitorChat> {
    return firstValueFrom(this.http.get<VisitorChat>('/api/visitor/chat', { headers: authorize(token) }))
  }

  sendFile(token: string, clientMessageId: string, upload: Upload): Promise<Message> {
    const form = toFormData(clientMessageId, upload)
    return firstValueFrom(this.http.post<Message>('/api/visitor/files', form, { headers: authorize(token) }))
  }

  loadFile(token: string, id: number): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`/api/visitor/files/${id}`, { headers: authorize(token), responseType: 'blob' }),
    )
  }
}

const authorize = (token: string) => ({ Authorization: `Bearer ${token}` })
