import { inject, DestroyRef, Injectable, signal } from '@angular/core'

/** Formats that the server accepts, best first. Chrome and Firefox record WebM or Ogg, older Safari only MP4. */
const formats = [
  { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
  { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' },
  { mimeType: 'audio/mp4', extension: 'mp4' },
]

const shortestSeconds = 0.5

export interface Recording {
  blob: Blob
  name: string
  seconds: number
}

export type RecorderState =
  | { step: 'idle'; error?: string }
  | { step: 'starting' }
  | { step: 'recording'; seconds: number }
  | { step: 'preview'; recording: Recording }

/** Records from the microphone. Provided by the composer, so each composer has its own. */
@Injectable()
export class VoiceRecorder {
  private readonly current = signal<RecorderState>({ step: 'idle' })
  readonly state = this.current.asReadonly()

  private recorder: MediaRecorder | null = null
  private destroyed = false

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true
      this.stop()
    })
  }

  /** @param maxSeconds Read all the time, because the admin may change the limit during a recording. */
  async start(maxSeconds: () => number | null): Promise<void> {
    const format = window.MediaRecorder && formats.find((f) => MediaRecorder.isTypeSupported(f.mimeType))
    if (!format || !navigator.mediaDevices) {
      this.current.set({ step: 'idle', error: 'This browser cannot record voice messages.' })
      return
    }

    this.current.set({ step: 'starting' })
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      this.current.set({ step: 'idle', error: describeMicrophoneError(error) })
      return
    }

    const release = () => stream.getTracks().forEach((track) => track.stop())
    if (this.destroyed) {
      release()
      return
    }

    const chunks: Blob[] = []
    const recorder = new MediaRecorder(stream, { mimeType: format.mimeType, audioBitsPerSecond: 32_000 })
    const startedAt = performance.now()
    const elapsed = () => (performance.now() - startedAt) / 1000
    const limit = () => maxSeconds() ?? Infinity

    const timer = setInterval(() => {
      if (elapsed() >= limit()) recorder.stop()
      else this.current.set({ step: 'recording', seconds: elapsed() })
    }, 200)

    recorder.ondataavailable = (event) => chunks.push(event.data)
    recorder.onstop = () => {
      clearInterval(timer)
      release()
      this.recorder = null
      if (this.destroyed) return

      const seconds = Math.min(elapsed(), limit())
      if (seconds < shortestSeconds) {
        this.current.set({ step: 'idle', error: 'That recording was too short.' })
        return
      }
      const blob = new Blob(chunks, { type: format.mimeType })
      const name = `voice-message.${format.extension}`
      this.current.set({ step: 'preview', recording: { blob, name, seconds } })
    }

    this.recorder = recorder
    recorder.start()
    this.current.set({ step: 'recording', seconds: 0 })
  }

  stop(): void {
    this.recorder?.stop()
  }

  reset(): void {
    this.current.set({ step: 'idle' })
  }
}

function describeMicrophoneError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') {
    return 'Microphone access is blocked. Allow it in your browser settings, then try again.'
  }
  if (name === 'NotFoundError') return 'No microphone was found.'
  return 'The microphone could not be started. Another app may be using it.'
}
