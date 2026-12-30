import { useEffect, useState } from 'react'
import { formatSize } from './format'
import { Icon } from './Icon'
import type { ChatMessage } from './messages'
import { VoicePlayer } from './VoicePlayer'

/** Loads a file with the signed-in user's rights. */
export type LoadFile = (fileId: number) => Promise<Blob>

export function Attachment({ message, loadFile }: { message: ChatMessage; loadFile: LoadFile }) {
  const file = message.file!
  const load = async () => message.upload?.blob ?? loadFile(file.id)

  if (message.kind === 'Voice') return <VoicePlayer load={load} duration={file.durationSeconds ?? 0} />
  if (message.kind === 'Image') return <ImageAttachment key={file.id} name={file.name} load={load} />
  return <DocumentAttachment name={file.name} size={file.size} load={load} />
}

function ImageAttachment({ name, load }: { name: string; load: () => Promise<Blob> }) {
  const [url, setUrl] = useState<string>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    let created: string | undefined
    load().then(
      (blob) => {
        if (!current) return
        created = URL.createObjectURL(blob)
        setUrl(created)
      },
      () => current && setFailed(true),
    )
    return () => {
      current = false
      if (created) URL.revokeObjectURL(created)
    }
    // The parent remounts this component (by key) when it shows another file.
  }, [])

  if (failed) return <p className="image-placeholder">Could not load {name}</p>
  if (!url) return <p className="image-placeholder">Loading image…</p>
  return (
    <a href={url} target="_blank" rel="noreferrer" className="image">
      <img src={url} alt={name} onError={() => setFailed(true)} />
    </a>
  )
}

function DocumentAttachment({ name, size, load }: { name: string; size: number; load: () => Promise<Blob> }) {
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')

  async function download() {
    setState('loading')
    try {
      const url = URL.createObjectURL(await load())
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setState('idle')
    } catch {
      setState('failed')
    }
  }

  return (
    <button type="button" className="document" onClick={download} disabled={state === 'loading'} aria-label={`Download ${name}`}>
      <Icon name="document" />
      <span>
        <strong dir="auto">{name}</strong>
        <small>{state === 'failed' ? 'Download failed. Try again.' : formatSize(size)}</small>
      </span>
      <Icon name="download" />
    </button>
  )
}
