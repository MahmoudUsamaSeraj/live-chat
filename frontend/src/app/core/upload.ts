export interface Upload {
  blob: Blob
  name: string
  isVoice: boolean
}

export function toFormData(clientMessageId: string, upload: Upload): FormData {
  const form = new FormData()
  form.append('file', upload.blob, upload.name)
  form.append('clientMessageId', clientMessageId)
  form.append('isVoice', String(upload.isVoice))
  return form
}
