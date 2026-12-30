import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Upload } from '../api'
import { formatDuration } from './format'
import { Icon } from './Icon'
import { useRecorder } from './useRecorder'
import { VoicePlayer } from './VoicePlayer'

const acceptedFiles = '.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.txt'
const acceptedPattern = /\.(jpe?g|png|gif|webp|pdf|docx?|xlsx?|txt)$/i

/** Often enough to never miss a timeout of 30 seconds or more. */
const progressInterval = 10_000

interface Props {
  /** False while the composer is hidden. A recording stops then, and waits as a preview. */
  active: boolean
  maxCharacters: number | null
  maxVoiceSeconds: number | null
  maxFileSizeMb: number
  onSendText: (text: string) => void
  onSendFile: (upload: Upload, durationSeconds?: number) => void
  /** Called repeatedly while a recording is being made. */
  onRecording?: () => void
}

export function Composer(props: Props) {
  const { active, maxCharacters, maxVoiceSeconds, maxFileSizeMb, onSendText, onSendFile, onRecording } = props
  const [text, setText] = useState('')
  const [fileError, setFileError] = useState<string>()
  const input = useRef<HTMLTextAreaElement>(null)
  const filePicker = useRef<HTMLInputElement>(null)
  const { state, start, stop, reset } = useRecorder(maxVoiceSeconds)

  const isRecording = state.step === 'recording'
  useEffect(() => {
    if (isRecording && !active) stop()
  })

  const reportRecording = useRef(onRecording)
  useEffect(() => {
    reportRecording.current = onRecording
  })
  useEffect(() => {
    if (!isRecording) return
    reportRecording.current?.()
    const timer = setInterval(() => reportRecording.current?.(), progressInterval)
    return () => clearInterval(timer)
  }, [isRecording])

  // Grow with the text. CSS sets the maximum height.
  useEffect(() => {
    const element = input.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }, [text, state.step, active])

  const trimmed = text.trim()
  const tooLong = maxCharacters !== null && trimmed.length > maxCharacters

  function submit(event?: FormEvent) {
    event?.preventDefault()
    if (!trimmed || tooLong) return
    onSendText(trimmed)
    setText('')
  }

  function sendFiles(files: File[]) {
    setFileError(undefined)
    for (const file of files) {
      if (!acceptedPattern.test(file.name)) {
        setFileError(`${file.name}: only images (jpg, png, gif, webp) and documents (pdf, doc, docx, xls, xlsx, txt) can be sent.`)
      } else if (file.size > maxFileSizeMb * 1024 * 1024) {
        setFileError(`${file.name} is larger than ${maxFileSizeMb} MB.`)
      } else {
        onSendFile({ blob: file, name: file.name, isVoice: false })
      }
    }
  }

  const error = fileError ?? (state.step === 'idle' ? state.error : undefined)

  return (
    <form className="composer" onSubmit={submit}>
      {error && (
        <p className="composer-error" role="alert">
          {error}
        </p>
      )}

      {state.step === 'recording' ? (
        <div className="composer-row">
          <span className="recording-dot" />
          <span className="recording-time" role="timer">
            Recording {formatDuration(state.seconds)}
            {maxVoiceSeconds !== null && ` / ${formatDuration(maxVoiceSeconds)}`}
          </span>
          <button type="button" className="icon-button primary" onClick={stop} aria-label="Stop recording">
            <Icon name="stop" />
          </button>
        </div>
      ) : state.step === 'preview' ? (
        <div className="composer-row">
          <button type="button" className="icon-button" onClick={reset} aria-label="Discard recording">
            <Icon name="trash" />
          </button>
          <VoicePlayer load={async () => state.recording.blob} duration={state.recording.seconds} />
          <button
            type="button"
            className="icon-button primary"
            aria-label="Send recording"
            onClick={() => {
              const { blob, name, seconds } = state.recording
              onSendFile({ blob, name, isVoice: true }, seconds)
              reset()
            }}
          >
            <Icon name="send" />
          </button>
        </div>
      ) : (
        <div className="composer-row">
          <input
            ref={filePicker}
            type="file"
            hidden
            multiple
            accept={acceptedFiles}
            aria-label="Choose files"
            onChange={(event) => {
              sendFiles([...(event.target.files ?? [])])
              event.target.value = ''
            }}
          />
          <button type="button" className="icon-button" onClick={() => filePicker.current!.click()} aria-label="Send an image or document">
            <Icon name="attach" />
          </button>
          <textarea
            ref={input}
            rows={1}
            dir="auto"
            value={text}
            placeholder="Write a message"
            aria-label="Message"
            aria-invalid={tooLong}
            onChange={(event) => {
              setFileError(undefined)
              setText(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                submit()
              }
            }}
          />
          {trimmed ? (
            <button type="submit" className="icon-button primary" disabled={tooLong} aria-label="Send">
              <Icon name="send" />
            </button>
          ) : (
            <button
              type="button"
              className="icon-button"
              disabled={state.step === 'starting'}
              onClick={() => {
                setFileError(undefined)
                void start()
              }}
              aria-label="Record a voice message"
            >
              <Icon name="mic" />
            </button>
          )}
        </div>
      )}

      {maxCharacters !== null && (state.step === 'idle' || state.step === 'starting') && (
        <p className={`counter ${tooLong ? 'over' : ''}`} aria-live={tooLong ? 'polite' : 'off'}>
          {trimmed.length} / {maxCharacters}
          {tooLong && ' – shorten your message to send it'}
        </p>
      )}
    </form>
  )
}
