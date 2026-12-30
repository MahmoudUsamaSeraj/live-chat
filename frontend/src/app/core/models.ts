// These mirror src/LiveChat.Api/Contracts/Dtos.cs.

export type Sender = 'Visitor' | 'Admin' | 'System'
export type MessageKind = 'Text' | 'Image' | 'Document' | 'Voice'
export type ConversationStatus = 'Open' | 'Closed'
export type CloseReason = 'ClosedByAdmin' | 'NoResponse'

export interface FileInfo {
  id: number
  name: string
  contentType: string
  size: number
  durationSeconds: number | null
}

export interface Message {
  id: number
  conversationId: number
  sender: Sender
  kind: MessageKind
  text: string | null
  file: FileInfo | null
  clientMessageId: string
  sentAt: string
  seenAt: string | null
}

export interface MessagesSeen {
  conversationId: number
  messageIds: number[]
  seenAt: string
}

export interface ConversationSummary {
  id: number
  visitorName: string
  isOnline: boolean
  status: ConversationStatus
  closeReason: CloseReason | null
  createdAt: string
  lastMessage: { sender: Sender; kind: MessageKind; text: string | null; sentAt: string } | null
  unreadCount: number
}

export interface VisitorLimits {
  maxMessageCharacters: number
  maxVoiceMinutes: number
  maxFileSizeMb: number
}

export interface VisitorChat {
  visitorName: string
  status: ConversationStatus
  closeReason: CloseReason | null
  limits: VisitorLimits
  messages: Message[]
}

export interface Settings {
  maxMessageCharacters: number
  maxVoiceMinutes: number
}

export interface Admin {
  username: string
  maxFileSizeMb: number
}

export interface ApiErrorBody {
  code: string
  message: string
}

export interface SendResult {
  message: Message | null
  error: ApiErrorBody | null
}

export interface StartedChat {
  token: string
  chat: VisitorChat
}
