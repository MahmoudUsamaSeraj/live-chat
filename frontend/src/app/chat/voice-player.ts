import { Component, DestroyRef, inject, input, signal, viewChild, type ElementRef } from '@angular/core'
import type { LoadBlob } from './file-loader'
import { DurationPipe } from './format'
import { Icon } from './icon'

/**
 * Plays a recording. Browsers often record without a duration in the file, which leaves the built-in
 * player without a working progress bar, so the known duration is passed in.
 */
@Component({
  selector: 'app-voice-player',
  imports: [DurationPipe, Icon],
  template: `
    <div class="voice">
      <button
        type="button"
        class="voice-toggle"
        (click)="toggle()"
        [attr.aria-label]="playing() ? 'Pause' : 'Play voice message'"
      >
        <app-icon [name]="playing() ? 'pause' : 'play'" />
      </button>
      @if (failed()) {
        <span>Could not play this recording.</span>
      } @else {
        <progress
          [max]="Math.max(duration(), 0.1)"
          [value]="Math.min(position(), duration())"
          aria-label="Playback position"
        ></progress>
        <span class="voice-time">{{ (playing() || position() ? position() : duration()) | duration }}</span>
      }
      <audio
        #audio
        (play)="playing.set(true)"
        (pause)="playing.set(false)"
        (timeupdate)="position.set(audio.currentTime)"
        (ended)="ended()"
      ></audio>
    </div>
  `,
  styles: ':host { display: contents }',
})
export class VoicePlayer {
  readonly load = input.required<LoadBlob>()
  readonly duration = input.required<number>()

  protected readonly Math = Math
  protected readonly playing = signal(false)
  protected readonly position = signal(0)
  protected readonly failed = signal(false)

  private readonly audio = viewChild.required<ElementRef<HTMLAudioElement>>('audio')
  private url?: string

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.url) URL.revokeObjectURL(this.url)
    })
  }

  protected async toggle(): Promise<void> {
    const player = this.audio().nativeElement
    if (this.playing()) {
      player.pause()
      return
    }
    try {
      this.failed.set(false)
      if (!this.url) {
        this.url = URL.createObjectURL(await this.load()())
        player.src = this.url
      }
      await player.play()
    } catch {
      this.failed.set(true)
    }
  }

  protected ended(): void {
    this.playing.set(false)
    this.position.set(0)
  }
}
