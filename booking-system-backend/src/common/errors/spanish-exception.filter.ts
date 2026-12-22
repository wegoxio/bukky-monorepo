import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

/**
 * Filtro global que guarantees que ningún error expuesto al cliente quede en
 * inglés. NestJS y sus complementos (throttler, multer, ruteo) responden con
 * textos como "Too Many Requests" o "Cannot GET /api/...".
 */

const STATUS_LABELS: Record<number, string> = {
  400: 'Solicitud inválida',
  401: 'No autorizado',
  403: 'Acceso denegado',
  404: 'Recurso no encontrado',
  405: 'Método no permitido',
  408: 'La solicitud tardó demasiado',
  409: 'Conflicto de datos',
  413: 'Archivo demasiado grande',
  415: 'Formato de contenido no compatible',
  422: 'Datos no procesables',
  429: 'Demasiadas solicitudes',
  500: 'Error interno del servidor',
  503: 'Servicio no disponible',
};

const GENERIC_MESSAGES: Record<number, string> = {
  400: 'Revisa los datos ingresados e intenta nuevamente.',
  401: 'Tu sesión expiró o no está autorizada. Inicia sesión nuevamente.',
  403: 'No tienes permisos para realizar esta acción.',
  404: 'No se encontró el recurso solicitado.',
  405: 'No se permite esta operación sobre el recurso solicitado.',
  408: 'La solicitud tardó demasiado. Intenta nuevamente.',
  409: 'La operación no se pudo completar por un conflicto de datos.',
  413: 'El archivo enviado supera el tamaño permitido.',
  415: 'El formato del contenido no es compatible.',
  422: 'Hay datos inválidos. Corrígelos e intenta nuevamente.',
  429: 'Demasiados intentos. Espera un momento e intenta nuevamente.',
  500: 'Ocurrió un error inesperado. Intenta nuevamente en unos minutos.',
  503: 'El servicio no está disponible en este momento. Intenta nuevamente.',
};

/** Traducciones exactas de los mensajes known del framework y sus complementos. */
const ENGLISH_MESSAGE_RULES: Array<{ pattern: RegExp; message: string }> = [
  { pattern: /^bad request$/i, message: 'Solicitud inválida.' },
  { pattern: /^unauthorized$/i, message: 'No autorizado.' },
  { pattern: /^forbidden$/i, message: 'Acceso denegado.' },
  { pattern: /^not found$/i, message: 'No se encontró el recurso solicitado.' },
  {
    pattern: /^conflict$/i,
    message: 'La operación no se pudo completar por un conflicto de datos.',
  },
  {
    pattern: /^unprocessable entity$/i,
    message: 'Los datos enviados no son válidos.',
  },
  {
    pattern: /^method not allowed$/i,
    message: 'No se permite esta operación sobre el recurso solicitado.',
  },
  {
    pattern: /too many requests/i,
    message: 'Demasiados intentos. Espera un momento e intenta nuevamente.',
  },
  {
    pattern: /throttler/i,
    message: 'Demasiados intentos. Espera un momento e intenta nuevamente.',
  },
  {
    pattern: /file too large|payload too large/i,
    message: 'El archivo enviado supera el tamaño permitido.',
  },
  { pattern: /unexpected field/i, message: 'El archivo enviado no es válido.' },
  {
    pattern: /unsupported media type/i,
    message: 'El formato del contenido no es compatible.',
  },
  {
    pattern: /internal server error/i,
    message: 'Ocurrió un error inesperado. Intenta nuevamente en unos minutos.',
  },
  {
    pattern: /service unavailable/i,
    message: 'El servicio no está disponible en este momento. Intenta nuevamente.',
  },
  {
    pattern: /^cannot (get|post|put|patch|delete|options|head)\b/i,
    message: 'No se encontró el recurso solicitado.',
  },
  { pattern: /validation failed/i, message: 'Los datos enviados no son válidos.' },
];

/**
 * Palabras que delatan un texto en inglés. Se exigen indicadores inequívocos
 * para no tocar los mensajes que ya están en español.
 */
const ENGLISH_HINTS =
  /\b(cannot|can't|must|should|invalid|failed|unable|unsupported|required|forbidden|not found|too many|bad request|internal server error|please|unexpected|missing|exceeded|denied|unauthorized|is not|are not)\b/i;

@Catch()
export class SpanishExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(SpanishExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();

    if (response.headersSent) {
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const message = this.resolveMessage(payload, status);

      response.status(status).json({
        ...this.extractExtraFields(payload),
        statusCode: status,
        message,
        error: STATUS_LABELS[status] ?? 'Error',
      });
      return;
    }

    this.logger.error(
      `Unhandled error on ${request.method} ${request.url}: ${
        exception instanceof Error ? exception.stack : String(exception)
      }`,
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: GENERIC_MESSAGES[HttpStatus.INTERNAL_SERVER_ERROR],
      error: STATUS_LABELS[HttpStatus.INTERNAL_SERVER_ERROR],
    });
  }

  private resolveMessage(payload: string | object, status: number): string | string[] {
    const messages = this.extractMessages(payload);
    const fallback = GENERIC_MESSAGES[status] ?? GENERIC_MESSAGES[500];

    if (!messages.length) {
      return fallback;
    }

    const translated = messages.map((message) => this.translateMessage(message, status));
    return translated.length === 1 ? translated[0] : translated;
  }

  /**
   * Conserva los campos adicionales del error original, como el `code` de los
   * errores de negocio (`PUBLIC_BOOKING_UNAVAILABLE`, `SUBSCRIPTION_RESTRICTED`,
   * `BUSINESS_SETUP_REQUIRED`). Son identificadores de maquina que forman parte
   * del contrato de la API: solo se traduce el texto que lee la persona.
   */
  private extractExtraFields(payload: string | object): Record<string, unknown> {
    if (typeof payload !== 'object' || payload === null) return {};

    const extra: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
    delete extra.message;
    delete extra.error;
    delete extra.statusCode;
    return extra;
  }

  private extractMessages(payload: string | object): string[] {
    if (typeof payload === 'string') {
      return payload.trim() ? [payload.trim()] : [];
    }

    const message = (payload as { message?: unknown })?.message;

    if (typeof message === 'string') {
      return message.trim() ? [message.trim()] : [];
    }

    if (Array.isArray(message)) {
      return message
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean);
    }

    return [];
  }

  private translateMessage(message: string, status: number): string {
    const rule = ENGLISH_MESSAGE_RULES.find((candidate) => candidate.pattern.test(message));
    if (rule) {
      return rule.message;
    }

    if (ENGLISH_HINTS.test(message)) {
      return GENERIC_MESSAGES[status] ?? GENERIC_MESSAGES[500];
    }

    return message;
  }
}
