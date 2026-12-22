import {
  ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { SpanishExceptionFilter } from './spanish-exception.filter';

function createHost() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });

  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status, headersSent: false }),
      getRequest: () => ({ method: 'POST', url: '/api/auth/mfa/disable' }),
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('SpanishExceptionFilter', () => {
  it('traduce los errores del framework que llegan en inglés', () => {
    const { host, status, json } = createHost();
    const filter = new SpanishExceptionFilter();

    filter.catch(new HttpException('Too Many Requests', 429), host);

    expect(status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith({
      statusCode: 429,
      message: 'Demasiados intentos. Espera un momento e intenta nuevamente.',
      error: 'Demasiadas solicitudes',
    });
  });

  it('traduce el 404 de rutas inexistentes', () => {
    const { host, json } = createHost();
    const filter = new SpanishExceptionFilter();

    filter.catch(new NotFoundException('Cannot GET /api/ruta-inexistente'), host);

    expect(json).toHaveBeenCalledWith({
      statusCode: 404,
      message: 'No se encontró el recurso solicitado.',
      error: 'Recurso no encontrado',
    });
  });

  it('conserva los mensajes que ya están en español', () => {
    const { host, json } = createHost();
    const filter = new SpanishExceptionFilter();

    filter.catch(new BadRequestException('El código de verificación no es válido.'), host);

    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      message: 'El código de verificación no es válido.',
      error: 'Solicitud inválida',
    });
  });

  it('conserva el codigo de error del contrato de la API', () => {
    const { host, json } = createHost();
    const filter = new SpanishExceptionFilter();

    filter.catch(
      new ForbiddenException({
        code: 'PUBLIC_BOOKING_UNAVAILABLE',
        message: 'Este negocio no está recibiendo nuevas reservas en este momento.',
      }),
      host,
    );

    expect(json).toHaveBeenCalledWith({
      code: 'PUBLIC_BOOKING_UNAVAILABLE',
      statusCode: 403,
      message: 'Este negocio no está recibiendo nuevas reservas en este momento.',
      error: 'Acceso denegado',
    });
  });
});
