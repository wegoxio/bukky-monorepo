import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';

/**
 * Traducción de los mensajes de validación de class-validator.
 *
 * Por defecto NestJS responde con textos en inglés ("code must be longer than or
 * equal to 6 characters"). Como el producto solo se usa en español, este pipe
 * reescribe cada regla para que el frontend pueda mostrarla tal cual.
 */

/** Etiquetas legibles para los campos de la API. */
const FIELD_LABELS: Record<string, string> = {
  action: 'acción',
  address_line: 'dirección',
  allowed_origins: 'orígenes permitidos',
  booking_window_days: 'días de anticipación',
  breaks: 'descansos',
  buffer_after_minutes: 'minutos de margen posterior',
  buffer_before_minutes: 'minutos de margen anterior',
  cancellation_reason: 'motivo de cancelación',
  capacity: 'capacidad',
  captcha_token: 'verificación de seguridad',
  challenge_token: 'token de verificación',
  city: 'ciudad',
  code: 'código',
  country: 'país',
  customer_email: 'correo electrónico del cliente',
  customer_name: 'nombre del cliente',
  customer_phone: 'teléfono del cliente',
  customer_phone_country_iso2: 'prefijo del teléfono del cliente',
  customer_phone_national_number: 'número del teléfono del cliente',
  date_from: 'fecha inicial',
  date_to: 'fecha final',
  day_of_week: 'día de la semana',
  description: 'descripción',
  duration_minutes: 'duración en minutos',
  email: 'correo electrónico',
  employee_id: 'profesional',
  employee_ids: 'profesionales',
  end_at_utc: 'fecha de fin',
  end_time_local: 'hora de fin',
  group_by: 'agrupación',
  initial_plan_id: 'plan inicial',
  initial_plan_interval: 'periodicidad del plan inicial',
  initial_plan_reason: 'motivo de la asignación del plan',
  instructions: 'instrucciones',
  is_active: 'estado activo',
  limit: 'límite',
  location_id: 'sucursal',
  location_ids: 'sucursales',
  max_capacity: 'capacidad máxima',
  max_party_size: 'cantidad máxima de personas',
  min_capacity: 'capacidad mínima',
  min_notice_minutes: 'antelación mínima en minutos',
  min_party_size: 'cantidad mínima de personas',
  months: 'meses',
  name: 'nombre',
  notes: 'notas',
  owner_email: 'correo electrónico del propietario',
  owner_name: 'nombre del propietario',
  page: 'página',
  party_size: 'cantidad de personas',
  password: 'contraseña',
  phone: 'teléfono',
  phone_country_iso2: 'prefijo del teléfono',
  phone_national_number: 'número del teléfono',
  postal_code: 'código postal',
  price: 'precio',
  pricing_model: 'modelo de precios',
  public_email: 'correo electrónico público',
  reason: 'motivo',
  recovery_code: 'código de recuperación',
  requires_confirmation: 'requiere confirmación',
  role: 'rol',
  schedule_timezone: 'zona horaria del horario',
  service_id: 'servicio',
  service_ids: 'servicios',
  slug: 'identificador del negocio',
  sort: 'orden',
  sort_order: 'orden de aparición',
  start_at_utc: 'fecha de inicio',
  start_time_local: 'hora de inicio',
  start_with_trial: 'inicio con prueba',
  state: 'estado',
  status: 'estado',
  table_limit: 'límite de filas',
  tenant_id: 'negocio',
  timezone: 'zona horaria',
  token: 'token',
  working_hours: 'horario laboral',
};

/**
 * Los mensajes por defecto de class-validator siempre incluyen una de estas
 * expresiones en inglés. Si aparece, el texto es traducible; si no, es un
 * mensaje propio del DTO y se respeta tal cual.
 */
const CLASS_VALIDATOR_MARKER = /\b(must|should not|is not)\b/i;

function displayName(path: string): string {
  const direct = FIELD_LABELS[path];
  if (direct) return direct;

  const segments = path.split('.');
  const last = segments[segments.length - 1];
  const parent = segments.slice(0, -1).join('.');

  const label = FIELD_LABELS[last];
  if (!label) return path;

  return parent ? `${label} (${parent})` : label;
}

/** Extrae el valor numérico de los mensajes originales de class-validator. */
function extractNumber(message: string, pattern: RegExp): string | null {
  const match = message.match(pattern);
  return match?.[1] ?? null;
}

/**
 * Describe en español una regla de validación. Se apoya en el mensaje original
 * porque class-validator no expone los argumentos de la regla en el error.
 */
function describeConstraint(key: string, message: string): string {
  switch (key) {
    case 'isEmail':
      return 'no es un correo electrónico válido';
    case 'isString':
      return 'debe ser texto';
    case 'isInt':
      return 'debe ser un número entero';
    case 'isNumber':
      return 'debe ser un número';
    case 'isBoolean':
      return 'debe ser verdadero o falso';
    case 'isArray':
      return 'debe ser una lista';
    case 'isObject':
      return 'debe ser un objeto';
    case 'isNotEmpty':
      return 'no puede estar vacío';
    case 'isUrl':
      return 'no es una URL válida';
    case 'isUUID':
      return 'no es un identificador válido';
    case 'isDateString':
      return 'no es una fecha válida';
    case 'isPositive':
      return 'debe ser mayor que cero';
    case 'isStrongPassword':
      return 'no cumple los requisitos de seguridad';
    case 'isIn':
      return 'no es un valor permitido';
    case 'arrayMinSize': {
      const size = extractNumber(message, /not less than (\d+) elements/i);
      return size ? `debe tener al menos ${size} elementos` : 'no tiene elementos suficientes';
    }
    case 'arrayMaxSize': {
      const size = extractNumber(message, /no more than (\d+) elements/i);
      return size ? `debe tener como máximo ${size} elementos` : 'tiene demasiados elementos';
    }
    case 'arrayUnique':
      return 'no puede tener elementos repetidos';
    case 'minLength': {
      const length = extractNumber(message, /equal to (\d+) characters/i);
      return length ? `debe tener al menos ${length} caracteres` : 'es demasiado corto';
    }
    case 'maxLength': {
      const length = extractNumber(message, /equal to (\d+) characters/i);
      return length ? `debe tener como máximo ${length} caracteres` : 'es demasiado largo';
    }
    case 'length': {
      const min = extractNumber(message, /equal to (\d+) and/i);
      const max = extractNumber(message, /equal to (\d+) characters/i);
      return min && max
        ? `debe tener entre ${min} y ${max} caracteres`
        : 'no cumple la longitud esperada';
    }
    case 'min': {
      const min = extractNumber(message, /less than (-?\d+(?:\.\d+)?)/i);
      return min ? `debe ser mayor o igual que ${min}` : 'es menor que el mínimo permitido';
    }
    case 'max': {
      const max = extractNumber(message, /greater than (-?\d+(?:\.\d+)?)/i);
      return max ? `debe ser menor o igual que ${max}` : 'es mayor que el máximo permitido';
    }
    case 'matches':
      return 'tiene un formato inválido';
    case 'nestedValidation':
      return 'tiene datos inválidos';
    case 'whitelistValidation':
      return 'no está permitido';
    case 'isDefined':
      return 'es obligatorio';
    default:
      return 'no es válido';
  }
}

function translateMessage(path: string, key: string, message: string): string {
  const field = displayName(path);

  if (CLASS_VALIDATOR_MARKER.test(message)) {
    return `El campo «${field}» ${describeConstraint(key, message)}.`;
  }

  return message;
}

function collectMessages(errors: ValidationError[], parentPath = ''): string[] {
  const messages: string[] = [];

  for (const error of errors) {
    const path = parentPath ? `${parentPath}.${error.property}` : error.property;

    for (const [key, message] of Object.entries(error.constraints ?? {})) {
      messages.push(translateMessage(path, key, message));
    }

    if (error.children?.length) {
      messages.push(...collectMessages(error.children, path));
    }
  }

  return messages;
}

export function buildSpanishValidationException(errors: ValidationError[]): BadRequestException {
  const messages = collectMessages(errors);
  const unique = [...new Set(messages.length ? messages : ['Revisa los datos enviados.'])];

  return new BadRequestException({
    statusCode: 400,
    error: 'Solicitud inválida',
    message: unique,
  });
}

/** ValidationPipe global con los mensajes de error en español. */
export class SpanishValidationPipe extends ValidationPipe {
  constructor() {
    super({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors: ValidationError[]) => buildSpanishValidationException(errors),
    });
  }
}
