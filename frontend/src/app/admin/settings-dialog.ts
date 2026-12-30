import { afterNextRender, Component, inject, output, signal, viewChild, type ElementRef } from '@angular/core'
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms'
import { AdminApi } from '../core/admin-api'

@Component({
  selector: 'app-settings-dialog',
  imports: [ReactiveFormsModule],
  templateUrl: './settings-dialog.html',
})
export class SettingsDialog {
  readonly closed = output<void>()

  private readonly api = inject(AdminApi)
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog')

  protected readonly form = inject(NonNullableFormBuilder).group({ maxMessageCharacters: 0, maxVoiceMinutes: 0 })
  protected readonly loaded = signal(false)
  protected readonly busy = signal(false)
  protected readonly error = signal<string | null>(null)

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal())
    void this.load()
  }

  protected async save(): Promise<void> {
    this.busy.set(true)
    this.error.set(null)
    try {
      await this.api.saveSettings(this.form.getRawValue())
      this.closed.emit()
    } catch (error) {
      this.error.set((error as Error).message)
      this.busy.set(false)
    }
  }

  private async load(): Promise<void> {
    try {
      this.form.setValue(await this.api.settings())
      this.loaded.set(true)
    } catch (error) {
      this.error.set((error as Error).message)
    }
  }
}
