import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  type ElementRef,
} from '@angular/core'
import type { LoadBlob } from './file-loader'
import { DurationPipe } from './format'
import { Icon } from './icon'
import type { FileContent } from './messages'
import { VoicePlayer } from './voice-player'
import { VoiceRecorder, type Recording } from './voice-recorder'

const acceptedPattern = /\.(jpe?g|png|gif|webp|pdf|docx?|xlsx?|txt)$/i

/** Often enough to never miss a timeout of 30 seconds or more. */
const progressInterval = 10_000

/** Where messages are written, files are chosen and voice messages are recorded. A null limit means no limit. */
@Component({
  selector: 'app-composer',
  imports: [DurationPipe, Icon, VoicePlayer],
  providers: [VoiceRecorder],
  templateUrl: './composer.html',
  styles: ':host { display: contents }',
})
export class Composer {
  /** False while the composer is hidden. A recording stops then, and waits as a preview. */
  readonly active = input.required<boolean>()
  readonly maxCharacters = input.required<number | null>()
  readonly maxVoiceSeconds = input.required<number | null>()
  readonly maxFileSizeMb = input.required<number>()

  readonly sendText = output<string>()
  readonly sendFile = output<FileContent>()
  /** Emits repeatedly while a recording is being made. */
  readonly recordingProgress = output<void>()

  private readonly recorder = inject(VoiceRecorder)
  protected readonly state = this.recorder.state
  private readonly isRecording = computed(() => this.state().step === 'recording')

  protected readonly acceptedFiles = '.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.txt'
  protected readonly text = signal('')
  protected readonly trimmed = computed(() => this.text().trim())
  protected readonly tooLong = computed(() => {
    const limit = this.maxCharacters()
    return limit !== null && this.trimmed().length > limit
  })

  private readonly fileError = signal<string | null>(null)
  protected readonly error = computed(() => {
    const state = this.state()
    return this.fileError() ?? (state.step === 'idle' ? state.error : null)
  })

  private readonly textarea = viewChild<ElementRef<HTMLTextAreaElement>>('textarea')

  constructor() {
    effect(() => {
      if (this.isRecording() && !this.active()) this.recorder.stop()
    })

    effect((onCleanup) => {
      if (!this.isRecording()) return
      untracked(() => this.recordingProgress.emit())
      const timer = setInterval(() => this.recordingProgress.emit(), progressInterval)
      onCleanup(() => clearInterval(timer))
    })

    // Grow with the text. CSS sets the maximum height.
    afterRenderEffect(() => {
      this.text()
      this.active()
      const element = this.textarea()?.nativeElement
      if (!element) return
      element.style.height = 'auto'
      element.style.height = `${element.scrollHeight}px`
    })
  }

  protected write(text: string): void {
    this.fileError.set(null)
    this.text.set(text)
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) this.submit(event)
  }

  protected submit(event: Event): void {
    event.preventDefault()
    if (!this.trimmed() || this.tooLong()) return
    this.sendText.emit(this.trimmed())
    this.text.set('')
  }

  protected chooseFiles(picker: HTMLInputElement): void {
    this.fileError.set(null)
    for (const file of picker.files ?? []) {
      if (!acceptedPattern.test(file.name)) {
        this.fileError.set(
          `${file.name}: only images (jpg, png, gif, webp) and documents (pdf, doc, docx, xls, xlsx, txt) can be sent.`,
        )
      } else if (file.size > this.maxFileSizeMb() * 1024 * 1024) {
        this.fileError.set(`${file.name} is larger than ${this.maxFileSizeMb()} MB.`)
      } else {
        this.sendFile.emit({ upload: { blob: file, name: file.name, isVoice: false } })
      }
    }
    // Choosing the same file again would otherwise not raise an event.
    picker.value = ''
  }

  protected startRecording(): void {
    this.fileError.set(null)
    void this.recorder.start(this.maxVoiceSeconds)
  }

  protected stopRecording(): void {
    this.recorder.stop()
  }

  protected discardRecording(): void {
    this.recorder.reset()
  }

  protected sendRecording({ blob, name, seconds }: Recording): void {
    this.sendFile.emit({ upload: { blob, name, isVoice: true }, durationSeconds: seconds })
    this.recorder.reset()
  }

  protected readonly loadPreview: LoadBlob = async () => {
    const state = this.state()
    if (state.step !== 'preview') throw new Error('There is no recording.')
    return state.recording.blob
  }
}
