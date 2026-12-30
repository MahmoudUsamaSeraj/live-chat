import { useEffect, useRef, useState } from 'react'
import { formatDuration } from './format'
import { Icon } from './Icon'

/**
 * Plays a recording. Browsers often record without a duration in the file, which leaves the built-in
 * player without a working progress bar, so the known duration is passed in.
 */
export function VoicePlayer({ load, duration }: { load: () => Promise<Blob>; duration: number }) {
  const audio = useRef<HTMLAudioElement>(null)
  const url = useRef<string>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(
    () => () => {
      if (url.current) URL.revokeObjectURL(url.current)
    },
    [],
  )

  async function toggle() {
    const player = audio.current!
    if (playing) {
      player.pause()
      return
    }
    try {
      setFailed(false)
      if (!url.current) {
        url.current = URL.createObjectURL(await load())
        player.src = url.current
      }
      await player.play()
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="voice">
      <button type="button" className="voice-toggle" onClick={toggle} aria-label={playing ? 'Pause' : 'Play voice message'}>
        <Icon name={playing ? 'pause' : 'play'} />
      </button>
      {failed ? (
        <span>Could not play this recording.</span>
      ) : (
        <>
          <progress max={Math.max(duration, 0.1)} value={Math.min(position, duration)} aria-label="Playback position" />
          <span className="voice-time">{formatDuration(playing || position ? position : duration)}</span>
        </>
      )}
      <audio
        ref={audio}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false)
          setPosition(0)
        }}
      />
    </div>
  )
}
