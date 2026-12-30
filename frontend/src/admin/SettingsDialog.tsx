import { useEffect, useRef, useState, type FormEvent } from 'react'
import { adminApi } from '../api'
import type { Settings } from '../types'

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [settings, setSettings] = useState<Settings>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    dialog.current!.showModal()
    adminApi.settings().then(setSettings, (error: Error) => setError(error.message))
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError(undefined)
    try {
      await adminApi.saveSettings({
        maxMessageCharacters: Number(form.get('characters')),
        maxVoiceMinutes: Number(form.get('minutes')),
      })
      onClose()
    } catch (error) {
      setError((error as Error).message)
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="settings" onClose={onClose} aria-labelledby="settings-title">
      <form onSubmit={save}>
        <h2 id="settings-title">Limits for users</h2>
        <p>Changes apply immediately, also to users who are chatting now. They do not limit you.</p>
        {settings ? (
          <>
            <label>
              Maximum characters per message
              <input name="characters" type="number" min={1} max={5000} step={1} required defaultValue={settings.maxMessageCharacters} />
            </label>
            <label>
              Maximum length of a voice recording, in minutes
              <input name="minutes" type="number" min={0.1} max={15} step={0.1} required defaultValue={settings.maxVoiceMinutes} />
            </label>
          </>
        ) : (
          !error && <p>Loading…</p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button" disabled={busy || !settings}>
            Save
          </button>
        </div>
      </form>
    </dialog>
  )
}
