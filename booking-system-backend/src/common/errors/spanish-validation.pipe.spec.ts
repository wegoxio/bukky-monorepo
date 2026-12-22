import { BadRequestException } from '@nestjs/common';
import { IsString, MinLength } from 'class-validator';
import { SpanishValidationPipe } from './spanish-validation.pipe';

class MfaCodeDto {
  @IsString()
  @MinLength(6)
  code: string;
}

async function buildValidationError(value: unknown): Promise<BadRequestException> {
  const pipe = new SpanishValidationPipe();

  try {
    await pipe.transform(value, { type: 'body', metatype: MfaCodeDto });
  } catch (error) {
    return error as BadRequestException;
  }

  throw new Error('Se esperaba una excepción de validación');
}

describe('SpanishValidationPipe', () => {
  it('traduce a español el mensaje de class-validator', async () => {
    const error = await buildValidationError({ code: '' });
    const response = error.getResponse() as { message: string[]; error: string };

    expect(response.message).toEqual(['El campo «código» debe tener al menos 6 caracteres.']);
    expect(response.error).toBe('Solicitud inválida');
    expect(error.getStatus()).toBe(400);
  });

  it('traduce las reglas que class-validator emite en inglés', async () => {
    const error = await buildValidationError({ code: '123' });
    const response = error.getResponse() as { message: string[] };

    expect(response.message).toEqual(['El campo «código» debe tener al menos 6 caracteres.']);
  });

  it('rechaza los campos no permitidos con un mensaje en español', async () => {
    const error = await buildValidationError({ code: '123456', extra: true });
    const response = error.getResponse() as { message: string[] };

    expect(response.message).toEqual(['El campo «extra» no está permitido.']);
  });

  it('no modifica los mensajes que ya están en español', async () => {
    const error = await buildValidationError({ code: 123456 });
    const response = error.getResponse() as { message: string[] };

    expect(response.message).toEqual([
      'El campo «código» debe tener al menos 6 caracteres.',
      'El campo «código» debe ser texto.',
    ]);
  });
});
