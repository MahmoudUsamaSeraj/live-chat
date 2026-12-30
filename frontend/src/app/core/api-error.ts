import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http'
import { catchError, throwError } from 'rxjs'
import type { ApiErrorBody } from './models'

/** An error answer from the server, with a message that can be shown to the user. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

/** Turns every failed request into an ApiError. */
export const apiErrorInterceptor: HttpInterceptorFn = (request, next) =>
  next(request).pipe(catchError((error: unknown) => throwError(() => toApiError(error))))

function toApiError(error: unknown): unknown {
  if (!(error instanceof HttpErrorResponse)) return error
  if (error.status === 0) return new ApiError(0, 'offline', 'No connection to the server.')

  const body = error.error as Partial<ApiErrorBody> | null
  return new ApiError(
    error.status,
    body?.code ?? 'unknown',
    body?.message ?? 'Something went wrong. Please try again.',
  )
}
