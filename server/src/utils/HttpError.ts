export type ErrorCode =
  | "VALIDATION_ERROR"
  | "INVALID_JSON"
  | "UNAUTHORIZED"
  | "INVALID_CREDENTIALS"
  | "NOT_FOUND"
  | "SLUG_TAKEN"
  | "CONVERSATION_CLOSED"
  | "COMMAND_TAKEN"
  | "TRIGGER_TAKEN"
  | "REPLAY_LIMIT_REACHED"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "UPSTREAM_UNAVAILABLE"
  | "FORBIDDEN_ORIGIN"
  | "NAME_TAKEN"
  | "SLOT_TAKEN";

export type ErrorDetail = { path: string; message: string };

export class HttpError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: ErrorDetail[];

  constructor(status: number, code: ErrorCode, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    if (details) this.details = details;
  }

  toJSON(): { error: { code: ErrorCode; message: string; details?: ErrorDetail[] } } {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export const notFoundError = (message = "Ressource introuvable."): HttpError =>
  new HttpError(404, "NOT_FOUND", message);

export const validationError = (details: ErrorDetail[], message = "Données invalides."): HttpError =>
  new HttpError(400, "VALIDATION_ERROR", message, details);
