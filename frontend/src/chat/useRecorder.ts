import { useEffect, useRef, useState } from 'react'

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

type State =
  | { step: 'idle'; error?: string }
  | { step: 'starting' }
  | { step: 'recording'; seconds: number }
  | { step: 'preview'; recording: Recording }

/** Records from the microphone, up to a maximum length that may change while recording. */
export function useRecorder(maxSeconds: number | null) {
  const [state, setState] = useState<State>({ step: 'idle' })
  const recorder = useRef<MediaRecorder>(null)
  const limit = useRef(maxSeconds)
  const mounted = useRef(true)

  useEffect(() => {
    limit.current = maxSeconds
  }, [maxSeconds])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      recorder.current?.stop()
    }
  }, [])

  async function start() {
    const format = window.MediaRecorder && formats.find((f) => MediaRecorder.isTypeSupported(f.mimeType))
    if (!format || !navigator.mediaDevices) {
      setState({ step: 'idle', error: 'This browser cannot record voice messages.' })
      return
    }

    setState({ step: 'starting' })
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      setState({ step: 'idle', error: describeMicrophoneError(error) })
      return
    }

    const release = () => stream.getTracks().forEach((track) => track.stop())
    if (!mounted.current) {
      release()
      return
    }

    const chunks: Blob[] = []
    const active = new MediaRecorder(stream, { mimeType: format.mimeType, audioBitsPerSecond: 32_000 })
    const startedAt = performance.now()
    const elapsed = () => (performance.now() - startedAt) / 1000

    const timer = setInterval(() => {
      if (limit.current !== null && elapsed() >= limit.current) active.stop()
      else setState({ step: 'recording', seconds: elapsed() })
    }, 200)

    active.ondataavailable = (event) => chunks.push(event.data)
    active.onstop = () => {
      const seconds = Math.min(elapsed(), limit.current ?? Infinity)
      clearInterval(timer)
      release()
      recorder.current = null
      if (!mounted.current) return
      if (seconds < shortestSeconds) {
        setState({ step: 'idle', error: 'That recording was too short.' })
        return
      }
      const blob = new Blob(chunks, { type: format.mimeType })
      setState({ step: 'preview', recording: { blob, name: `voice-message.${format.extension}`, seconds } })
    }

    recorder.current = active
    active.start()
    setState({ step: 'recording', seconds: 0 })
  }

  return {
    state,
    start,
    stop: () => recorder.current?.stop(),
    reset: () => setState({ step: 'idle' }),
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
