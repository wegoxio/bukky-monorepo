import type { User } from '@/types/user.types';
import type { DriveStep } from 'driver.js';
import type { OnboardingModuleRequirement } from '@/modules/onboarding/config/onboarding-availability';
import {
  BarChart3,
  BookOpenCheck,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  LayoutDashboard,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type OnboardingModule = {
  key: string;
  version: string;
  role: User['role'];
  title: string;
  eyebrow: string;
  description: string;
  route: string;
  durationLabel: string;
  tags: string[];
  icon: LucideIcon;
  targetSelectors: string[];
  steps: DriveStep[];
  requirement?: OnboardingModuleRequirement;
};

const sharedDriverPopover = {
  side: 'bottom' as const,
  align: 'start' as const,
};

function step(
  element: string,
  title: string,
  description: string,
  popover?: Partial<NonNullable<DriveStep['popover']>>,
): DriveStep {
  return {
    element,
    popover: {
      title,
      description,
      ...sharedDriverPopover,
      ...popover,
    },
  };
}

export const ONBOARDING_MODULES: OnboardingModule[] = [
  {
    key: 'super-billing',
    version: 'v1',
    role: 'SUPER_ADMIN',
    title: 'Planes y suscripciones',
    eyebrow: 'Guía · Administración comercial',
    description: 'Catálogo de planes, precios, límites y cuentas de negocios.',
    route: '/billing',
    durationLabel: '3 min aprox.',
    tags: ['planes', 'suscripciones'],
    icon: ReceiptText,
    targetSelectors: ["[data-tour='plan-catalog-workspace']"],
    steps: [
      step(
        "[data-tour='plan-catalog-workspace']",
        'Catálogo comercial',
        'Define planes, límites, precios y visibilidad comercial. La modalidad individual o equipo describe cómo opera el negocio y no sustituye a su plan.',
      ),
      step(
        "[data-tour='plan-catalog-workspace']",
        'Cuenta de cada negocio',
        'Desde la ficha del negocio abre Plan y facturación para revisar suscripción, vigencia, facturas, pagos y cambios de plan. La cobertura y el cupo determinan si puede admitir nuevas reservas.',
      ),
      step(
        "[data-tour='plan-catalog-workspace']",
        'Pagos de clientes separados',
        'Cada comercio configura efectivo, transferencia, Zelle, Pago móvil, seguro u otros métodos para sus servicios. Esos importes y datos pertenecen a las citas, no a las facturas de la suscripción Bukky.',
      ),
    ],
  },
  {
    key: 'tenant-billing',
    version: 'v1',
    role: 'TENANT_ADMIN',
    title: 'Plan y facturación',
    eyebrow: 'Guía · Suscripción',
    description: 'Revisa cobertura, límites y facturas de tu suscripción.',
    route: '/billing',
    durationLabel: '3 min aprox.',
    tags: ['plan', 'límites'],
    icon: ReceiptText,
    targetSelectors: ["[data-tour='billing-workspace']"],
    steps: [
      step(
        "[data-tour='billing-workspace']",
        'Acceso del negocio',
        'Aquí revisas la suscripción a Bukky, sus límites y facturas. Sin cobertura, el negocio queda limitado y no admite nuevas reservas públicas. Las consultas y la regularización del plan siguen disponibles.',
      ),
      step(
        "[data-tour='billing-workspace']",
        'Cobros separados',
        'Los métodos con los que tus clientes pagan servicios se configuran en Métodos de pago. Aquí solo se gestiona tu suscripción. Los importes operativos de citas no acreditan pagos bancarios.',
      ),
    ],
  },
  {
    key: 'tenant-customers',
    version: 'v1',
    role: 'TENANT_ADMIN',
    title: 'Clientes',
    eyebrow: 'Guía · Agenda',
    description: 'Consulta los clientes e historial que generan tus reservas.',
    route: '/customers',
    durationLabel: '2 min aprox.',
    tags: ['clientes', 'historial'],
    icon: Users,
    targetSelectors: ["[data-tour='customers-workspace']"],
    steps: [
      step(
        "[data-tour='customers-workspace']",
        'Clientes de tus reservas',
        'Consulta los datos e historial de tus clientes. El precio y la forma de pago corresponden a cada cita, por lo que un mismo cliente puede reservar con métodos o monedas diferentes.',
      ),
    ],
  },
  {
    key: 'tenant-payment-methods',
    version: 'v3',
    role: 'TENANT_ADMIN',
    title: 'Métodos de pago',
    eyebrow: 'Guía · Cobros del negocio',
    description: 'Datos de cobro, opciones, monedas y precios por método.',
    route: '/payment-methods',
    durationLabel: '4 min aprox.',
    tags: ['pagos', 'monedas', 'opciones'],
    icon: ReceiptText,
    targetSelectors: ["[data-tour='payment-methods-workspace']"],
    steps: [
      step(
        "[data-tour='payment-methods-workspace']",
        'Tus formas de cobro',
        'Efectivo, transferencia, Zelle, Pago móvil y seguro médico están disponibles como punto de partida. Usa Ver detalles para consultar servicios vinculados y citas completadas. Edita los que utilizas o crea uno propio. Estos métodos son para tus clientes; Plan y facturación gestiona tu suscripción a Bukky.',
      ),
      step(
        "[data-tour='payment-methods-workspace']",
        'Datos y opciones',
        'Abre un método y usa sus secciones General, Instrucciones e imagen, Datos para pagar y Opciones. Las monedas se eligen de un catálogo con símbolos; guarda o cancela antes de continuar. Usa opciones para agrupar aseguradoras u otras variantes; cada opción puede tener sus propios datos.',
      ),
      step(
        "[data-tour='payment-methods-workspace']",
        'Conecta los servicios',
        'En Servicios, selecciona las formas de pago admitidas, un precio base por moneda y los importes especiales que necesites. No hay conversión automática. Deshabilitar un método solo afecta nuevas reservas.',
      ),
      step(
        "[data-tour='payment-methods-workspace']",
        'Confirmación y conservación',
        'El cliente selecciona la forma de pago antes de reservar. Los métodos que requieren confirmación, como el seguro médico por defecto, dejan la cita pendiente. Seleccionarlos no procesa ni acredita un pago. La cita conserva su precio y datos originales al reprogramar.',
      ),
    ],
  },
  {
    key: 'tenant-locations',
    version: 'v1',
    role: 'TENANT_ADMIN',
    title: 'Sucursales',
    eyebrow: 'Onboarding · Multi-sede',
    description: 'Configura ubicaciones, contactos, horarios, servicios y profesionales por sede.',
    route: '/locations',
    durationLabel: '5 min aprox.',
    tags: ['sucursales', 'mapa', 'horarios'],
    icon: Building2,
    targetSelectors: ["[data-tour='locations-workspace']"],
    steps: [
      step(
        "[data-tour='locations-workspace']",
        'Operación multi-sede',
        'Crea y administra cada ubicación física. La sede seleccionada controla agenda, reportes y disponibilidad.',
      ),
      step(
        "[data-tour='locations-workspace']",
        'Datos y asignaciones por sede',
        'Abre una sucursal y navega por Información, Ubicación y contacto, Horarios, Servicios y Profesionales. Guarda datos y horarios desde sus secciones; Guardar asignaciones actualiza únicamente servicios y profesionales.',
      ),
    ],
  },
  {
    key: 'tenant-dashboard',
    version: 'v2',
    role: 'TENANT_ADMIN',
    title: 'Panel',
    eyebrow: 'Onboarding 1 · Panel',
    description: 'Resumen diario del negocio, métricas principales y actividad reciente.',
    route: '/dashboard',
    durationLabel: '4 min aprox.',
    tags: ['métricas', 'actividad', 'resumen'],
    icon: LayoutDashboard,
    targetSelectors: [
      "[data-tour='dashboard-header']",
      "[data-tour='dashboard-kpis']",
      "[data-tour='dashboard-chart']",
      "[data-tour='dashboard-currency']",
      "[data-tour='dashboard-recent-logs']",
      "[data-tour='dashboard-main-table']",
    ],
    steps: [
      step(
        "[data-tour='dashboard-header']",
        'Lectura diaria del negocio',
        'Esta cabecera confirma el contexto del negocio y sirve como punto de entrada para revisar la operación del día.',
      ),
      step(
        "[data-tour='dashboard-kpis']",
        'Indicadores principales',
        'Aquí ves servicios activos, profesionales, citas e ingresos. Si algo importante cambia, normalmente se detecta primero en estos KPIs.',
      ),
      step(
        "[data-tour='dashboard-chart']",
        'Rendimiento mensual',
        'El gráfico cruza ingresos, citas y cancelaciones para entender tendencia sin entrar al reporte completo.',
      ),
      step(
        "[data-tour='dashboard-currency']",
        'Moneda de lectura',
        'Cambia la divisa solo para visualizar ingresos. Esto no modifica precios ni configuración real de los servicios.',
        { side: 'left', align: 'center' },
      ),
      step(
        "[data-tour='dashboard-recent-logs']",
        'Bitácora reciente',
        'Resume acciones críticas recientes: sesiones, cambios de configuración, citas y operaciones relevantes.',
        { side: 'left', align: 'center' },
      ),
      step(
        "[data-tour='dashboard-main-table']",
        'Tabla operativa',
        'En negocios muestra profesionales y rendimiento; en plataforma muestra comercios. Es el puente entre resumen y gestión detallada.',
      ),
    ],
  },
  {
    key: 'tenant-reports',
    version: 'v2',
    role: 'TENANT_ADMIN',
    title: 'Reportes',
    eyebrow: 'Onboarding 2 · Reportes',
    description: 'Filtros, exportación, tendencias y lectura de rendimiento del negocio.',
    route: '/reports',
    durationLabel: '5 min aprox.',
    tags: ['ingresos', 'filtros', 'excel'],
    icon: BarChart3,
    requirement: {
      planFeature: 'advanced_reports',
      excludedOperatingModels: ['SOLO_PROVIDER'],
      messages: {
        planFeature:
          'Los reportes avanzados no están incluidos en tu plan actual. Revisa Plan y facturación para activarlos.',
        accountType:
          'Los reportes avanzados no están disponibles en cuentas individuales. Cambia la modalidad a equipo o revisa tu plan para habilitarlos.',
      },
    },
    targetSelectors: [
      "[data-tour='reports-header']",
      "[data-tour='reports-actions']",
      "[data-tour='reports-filters']",
      "[data-tour='reports-summary']",
      "[data-tour='reports-trend-chart']",
      "[data-tour='reports-rankings']",
      "[data-tour='reports-channels-reminders']",
    ],
    steps: [
      step(
        "[data-tour='reports-header']",
        'Reportes operativos',
        'Esta vista responde preguntas de negocio: cuántas citas hubo, cuánto se generó, qué canal funciona mejor y qué servicios/profesionales destacan.',
      ),
      step(
        "[data-tour='reports-actions']",
        'Actualizar y exportar',
        'Usa actualizar para traer datos recientes y exportar Excel cuando necesites análisis externo o compartir resultados.',
        { side: 'left', align: 'center' },
      ),
      step(
        "[data-tour='reports-filters']",
        'Filtros persistentes',
        'Puedes ajustar fechas, agrupación, estado, canal, moneda, profesional y servicio. La vista conserva filtros para volver sin perder contexto.',
      ),
      step(
        "[data-tour='reports-summary']",
        'Resumen numérico',
        'Estas tarjetas dan la lectura rápida: citas, ingresos, completadas, cancelaciones, asistencia y ticket promedio.',
      ),
      step(
        "[data-tour='reports-trend-chart']",
        'Tendencia temporal',
        'El gráfico muestra evolución en el tiempo. Úsalo para detectar días, semanas o meses con cambios fuertes.',
      ),
      step(
        "[data-tour='reports-rankings']",
        'Top servicios y profesionales',
        'Estos rankings ayudan a decidir qué promocionar, qué profesional está produciendo más y dónde revisar capacidad.',
      ),
      step(
        "[data-tour='reports-channels-reminders']",
        'Canales y recordatorios',
        'Esta zona conecta performance comercial con operación: origen de reservas y estado de recordatorios enviados.',
      ),
    ],
  },
  {
    key: 'tenant-services',
    version: 'v3',
    role: 'TENANT_ADMIN',
    title: 'Servicios',
    eyebrow: 'Onboarding 3 · Servicios',
    description:
      'Configura duración, capacidad, profesionales y precios por moneda y método de pago.',
    route: '/services',
    durationLabel: '4 min aprox.',
    tags: ['precio', 'capacidad', 'equipo'],
    icon: BriefcaseBusiness,
    targetSelectors: [
      "[data-tour='services-summary']",
      "[data-tour='services-list-panel']",
      "[data-tour='services-controls']",
      "[data-tour='services-table']",
    ],
    steps: [
      step(
        "[data-tour='services-summary']",
        'Estado del catálogo',
        'El resumen confirma cuántos servicios existen, cuántos están activos y si tienes empleados disponibles para asignarlos.',
      ),
      step(
        "[data-tour='services-controls']",
        'Buscar o crear servicios',
        'Desde aquí encuentras servicios por nombre, descripción o equipo, y abres el formulario para crear uno nuevo.',
      ),
      step(
        "[data-tour='services-table']",
        'Servicio como regla operativa',
        'Cada servicio define duración, capacidad, sucursales y profesionales. En su formulario seleccionas los métodos y opciones admitidos, precios base por moneda y precios especiales. Si no queda ninguna forma de pago utilizable, el servicio no se ofrece en la reserva pública.',
      ),
      step(
        "[data-tour='services-list-panel']",
        'Activación y edición',
        'Mantén inactivos los servicios que no deben reservarse. Edita asignaciones cuando un profesional cambie su oferta.',
      ),
    ],
  },
  {
    key: 'tenant-employees',
    version: 'v3',
    role: 'TENANT_ADMIN',
    title: 'Empleados',
    eyebrow: 'Onboarding 4 · Empleados',
    description: 'Gestiona profesionales, contacto, disponibilidad y horarios publicados.',
    route: '/employees',
    durationLabel: '4 min aprox.',
    tags: ['equipo', 'horarios', 'agenda'],
    icon: Users,
    targetSelectors: [
      "[data-tour='employees-summary']",
      "[data-tour='employees-controls']",
      "[data-tour='employees-table']",
    ],
    steps: [
      step(
        "[data-tour='employees-summary']",
        'Equipo disponible',
        'El resumen indica cuántos profesionales existen y cuántos están activos para recibir servicios y citas.',
      ),
      step(
        "[data-tour='employees-controls']",
        'Crear y buscar profesionales',
        'Usa la búsqueda para ubicar al equipo rápidamente o crea un profesional con email, teléfono y avatar.',
      ),
      step(
        "[data-tour='employees-table']",
        'Horarios y disponibilidad',
        'En modalidad individual, el propietario es el profesional y el alta lo asigna a la sucursal. En equipo, asigna profesionales, servicios y sucursales. La agenda debe estar dentro de la apertura; sin horarios no hay disponibilidad. Cuando solo hay un profesional elegible, la reserva lo selecciona automáticamente.',
      ),
    ],
  },
  {
    key: 'tenant-bookings',
    version: 'v3',
    role: 'TENANT_ADMIN',
    title: 'Citas',
    eyebrow: 'Onboarding 5 · Citas',
    description: 'Tabla, calendario, acciones rápidas, detalle, estados y reprogramaciones.',
    route: '/bookings',
    durationLabel: '6 min aprox.',
    tags: ['calendario', 'estados', 'reservas'],
    icon: CalendarClock,
    targetSelectors: [
      "[data-tour='bookings-summary']",
      "[data-tour='bookings-workspace']",
      "[data-tour='bookings-view-switch']",
      "[data-tour='bookings-create-button']",
      "[data-tour='bookings-filters']",
      "[data-tour='bookings-table']",
      "[data-tour='bookings-calendar']",
      "[data-tour='calendar-board']",
      "[data-tour='calendar-day-detail']",
    ],
    steps: [
      step(
        "[data-tour='bookings-summary']",
        'Salud de la agenda',
        'El resumen muestra volumen total, citas de hoy y activas. Úsalo para saber si la operación está cargada.',
      ),
      step(
        "[data-tour='bookings-workspace']",
        'Centro de operación diaria',
        'Aquí se controla la agenda: búsqueda, filtros, tabla, calendario, creación manual y acciones de estado.',
      ),
      step(
        "[data-tour='bookings-view-switch']",
        'Tabla o calendario',
        'La tabla es mejor para operar rápido. El calendario es mejor para entender ocupación, huecos y carga por día.',
        { side: 'left', align: 'center' },
      ),
      step(
        "[data-tour='bookings-create-button']",
        'Registrar cita manual',
        'Registra llamadas o solicitudes por WhatsApp. Selecciona servicio, forma de pago, moneda y, si corresponde, opción. El precio se verifica al guardar. Si el método requiere confirmación, la cita queda pendiente; luego puedes confirmarla desde sus acciones.',
        { side: 'left', align: 'center' },
      ),
      step(
        "[data-tour='bookings-filters']",
        'Filtros de agenda',
        'Filtra por búsqueda, estado, profesional y día. Los filtros ayudan a separar pendientes, confirmadas o citas de un empleado específico.',
      ),
      step(
        "[data-tour='bookings-table']",
        'Acciones por cita',
        'Desde la tabla puedes confirmar, cancelar, completar o reprogramar. El detalle conserva el importe, moneda e instrucciones pactados al reservar, aunque después edites el método o el servicio. Reprogramar conserva esos datos. Completar la cita no acredita un cobro.',
      ),
      step(
        "[data-tour='bookings-calendar']",
        'Agenda visual',
        'Cuando cambies a calendario, verás mes, semana o día con colores por estado y capacidad visual.',
      ),
      step(
        "[data-tour='calendar-board']",
        'Bloques del calendario',
        'Cada bloque representa citas agrupadas por fecha u hora. Si filtras por profesional, también lees disponibilidad y reprogramación por arrastre.',
      ),
      step(
        "[data-tour='calendar-day-detail']",
        'Detalle del día seleccionado',
        'Este panel resume citas activas, personas atendidas y lista de reservas del día. Desde aquí puedes abrir detalle o crear una nueva cita.',
        { side: 'left', align: 'center' },
      ),
    ],
  },
  {
    key: 'tenant-logs',
    version: 'v2',
    role: 'TENANT_ADMIN',
    title: 'Logs',
    eyebrow: 'Onboarding 6 · Logs',
    description: 'Trazabilidad clara de cambios, sesiones y acciones críticas del negocio.',
    route: '/audit-logs',
    durationLabel: '4 min aprox.',
    tags: ['auditoría', 'seguridad', 'historial'],
    icon: ReceiptText,
    targetSelectors: [
      "[data-tour='audit-logs-header']",
      "[data-tour='audit-logs-filters']",
      "[data-tour='audit-logs-results']",
      "[data-tour='audit-logs-table']",
      "[data-tour='audit-logs-pagination']",
    ],
    steps: [
      step(
        "[data-tour='audit-logs-header']",
        'Trazabilidad del negocio',
        'Los logs muestran acciones importantes: sesiones, cambios, citas, configuración y eventos de seguridad.',
      ),
      step(
        "[data-tour='audit-logs-filters']",
        'Búsqueda y filtros',
        'Filtra por texto, acción, entidad, fecha, negocio o empleado. Es útil para investigar qué pasó y cuándo.',
      ),
      step(
        "[data-tour='audit-logs-results']",
        'Resultados legibles',
        'Cada evento se muestra con mensaje entendible, actor, negocio y entidad afectada. Se evita exponer detalles técnicos innecesarios.',
      ),
      step(
        "[data-tour='audit-logs-table']",
        'Columnas clave',
        'Fecha, evento, actor, negocio y entidad permiten reconstruir una operación sin revisar base de datos.',
      ),
      step(
        "[data-tour='audit-logs-pagination']",
        'Paginación',
        'Los logs pueden crecer mucho; por eso se navegan por páginas para mantener la vista rápida.',
      ),
    ],
  },
  {
    key: 'tenant-settings',
    version: 'v2',
    role: 'TENANT_ADMIN',
    title: 'Configuración',
    eyebrow: 'Onboarding 7 · Configuración',
    description: 'Datos del negocio, theme builder, seguridad, MFA y sesiones activas.',
    route: '/settings',
    durationLabel: '6 min aprox.',
    tags: ['marca', 'seguridad', 'MFA'],
    icon: Settings,
    targetSelectors: [
      "[data-tour='settings-sidebar']",
      "[data-tour='settings-section-nav']",
      "[data-tour='settings-active-section']",
      "[data-tour='settings-general-header']",
      "[data-tour='settings-business-info']",
      "[data-tour='settings-public-booking-link']",
      "[data-tour='settings-admin-access']",
      "[data-tour='theme-builder-header']",
      "[data-tour='theme-builder-controls']",
      "[data-tour='settings-mfa-card']",
      "[data-tour='settings-sessions-card']",
    ],
    steps: [
      step(
        "[data-tour='settings-sidebar']",
        'Configuración organizada por secciones',
        'El sidebar reduce ruido visual y separa datos generales, identidad visual y seguridad.',
      ),
      step(
        "[data-tour='settings-section-nav']",
        'General, Theme builder y Seguridad',
        'Cambia de sección según el trabajo: datos del negocio, personalización visual o protección de la cuenta.',
      ),
      step(
        "[data-tour='settings-general-header']",
        'Datos del negocio',
        'Desde General se mantienen nombre, contacto, dirección y datos administrativos que impactan correos y reserva pública.',
      ),
      step(
        "[data-tour='settings-business-info']",
        'Información pública y operativa',
        'Estos campos alimentan comunicaciones al cliente, dirección, teléfono, ciudad y datos de contacto del negocio.',
      ),
      step(
        "[data-tour='settings-public-booking-link']",
        'Enlace público y QR',
        'Aquí puedes copiar el enlace de reservas, ver la vista pública y descargar QR para mostrador, WhatsApp o redes.',
      ),
      step(
        "[data-tour='settings-admin-access']",
        'Cambios sensibles',
        'Contraseña y email administrativo requieren un flujo más protegido porque afectan control de la cuenta y sesiones.',
      ),
      step(
        "[data-tour='settings-active-section']",
        'Contenido activo',
        'La zona derecha cambia según la sección seleccionada. Si entras a Theme builder o Seguridad, el recorrido encontrará sus bloques visibles.',
      ),
    ],
  },
  {
    key: 'super-dashboard',
    version: 'v2',
    role: 'SUPER_ADMIN',
    title: 'Panel plataforma',
    eyebrow: 'Onboarding 1 · Plataforma',
    description: 'Resumen global de negocios, administradores, citas e ingresos.',
    route: '/dashboard',
    durationLabel: '4 min aprox.',
    tags: ['plataforma', 'KPIs', 'actividad'],
    icon: LayoutDashboard,
    targetSelectors: [
      "[data-tour='dashboard-header']",
      "[data-tour='dashboard-kpis']",
      "[data-tour='dashboard-chart']",
      "[data-tour='dashboard-recent-logs']",
      "[data-tour='dashboard-main-table']",
    ],
    steps: [
      step(
        "[data-tour='dashboard-header']",
        'Panel de plataforma',
        'Esta vista resume salud general de Bukky: negocios, administradores, citas e ingresos.',
      ),
      step(
        "[data-tour='dashboard-kpis']",
        'KPIs globales',
        'Los indicadores muestran volumen de plataforma y ayudan a detectar crecimiento, caída o actividad anormal.',
      ),
      step(
        "[data-tour='dashboard-chart']",
        'Tendencia global',
        'Cruza ingresos y citas para entender evolución agregada de todos los negocios.',
      ),
      step(
        "[data-tour='dashboard-recent-logs']",
        'Actividad reciente',
        'Sirve para revisar acciones críticas sin entrar primero a Logs.',
        { side: 'left', align: 'center' },
      ),
      step(
        "[data-tour='dashboard-main-table']",
        'Negocios destacados',
        'La tabla ayuda a revisar comercios, administradores, personal, citas, ingresos y estado.',
      ),
    ],
  },
  {
    key: 'super-reports',
    version: 'v1',
    role: 'SUPER_ADMIN',
    title: 'Reportes plataforma',
    eyebrow: 'Onboarding 2 · Reportes',
    description: 'Lectura global de rendimiento, canales y actividad de la plataforma.',
    route: '/reports',
    durationLabel: '5 min aprox.',
    tags: ['plataforma', 'reportes', 'excel'],
    icon: BarChart3,
    targetSelectors: [
      "[data-tour='reports-header']",
      "[data-tour='reports-actions']",
      "[data-tour='reports-filters']",
      "[data-tour='reports-summary']",
      "[data-tour='reports-trend-chart']",
      "[data-tour='reports-rankings']",
    ],
    steps: [
      step(
        "[data-tour='reports-header']",
        'Reportes globales',
        'Permite revisar rendimiento agregado de la plataforma y exportar análisis operativo.',
      ),
      step(
        "[data-tour='reports-filters']",
        'Filtros globales',
        'Ajusta rangos, estado, canal y moneda. En plataforma, la lectura ayuda a comparar actividad general.',
      ),
      step(
        "[data-tour='reports-summary']",
        'Resumen ejecutivo',
        'KPIs rápidos para medir citas, ingresos, cancelaciones y asistencia.',
      ),
      step(
        "[data-tour='reports-rankings']",
        'Rankings',
        'Identifica servicios, profesionales o negocios que concentran mayor actividad.',
      ),
    ],
  },
  {
    key: 'super-businesses',
    version: 'v4',
    role: 'SUPER_ADMIN',
    title: 'Negocios',
    eyebrow: 'Onboarding 3 · Negocios',
    description: 'Alta, edición y control operativo de comercios dentro de Bukky.',
    route: '/tenants',
    durationLabel: '4 min aprox.',
    tags: ['comercios', 'estado', 'admins'],
    icon: Building2,
    targetSelectors: [
      "[data-tour='tenants-summary']",
      "[data-tour='tenants-controls']",
      "[data-tour='tenants-list-panel']",
    ],
    steps: [
      step(
        "[data-tour='tenants-summary']",
        'Estado de negocios',
        'Habilitado no significa listo para reservar. Un negocio con alta incompleta aparece en configuración. Su enlace público requiere alta finalizada, plan vigente, cupo y una sucursal con servicio, forma de pago, profesional y horario compatibles.',
      ),
      step(
        "[data-tour='tenants-controls']",
        'Crear o buscar negocio',
        'Elige modalidad individual o equipo, propietario cuando corresponde y plan inicial. La invitación inicia el asistente de cuenta, ubicación, apertura, profesional, servicio, métodos de pago, precios y disponibilidad. La ficha del negocio muestra qué falta para abrir su agenda.',
      ),
      step(
        "[data-tour='tenants-list-panel']",
        'Operación por comercio',
        'Aquí encontrarás tus negocios. Crea el primero si la lista está vacía; después podrás abrir su ficha, editar sus datos o deshabilitar su acceso. En móvil se muestran como tarjetas.',
      ),
    ],
  },
  {
    key: 'super-admins',
    version: 'v3',
    role: 'SUPER_ADMIN',
    title: 'Admins de negocio',
    eyebrow: 'Onboarding 4 · Admins',
    description: 'Invitación, edición y control de administradores por comercio.',
    route: '/users',
    durationLabel: '4 min aprox.',
    tags: ['usuarios', 'invitaciones', 'acceso'],
    icon: UserRound,
    targetSelectors: [
      "[data-tour='tenant-admins-summary']",
      "[data-tour='tenant-admins-controls']",
      "[data-tour='tenant-admins-table']",
    ],
    steps: [
      step(
        "[data-tour='tenant-admins-summary']",
        'Cobertura administrativa',
        'Revisa cuántos administradores existen, cuántos están activos y cuántos negocios tienen responsable.',
      ),
      step(
        "[data-tour='tenant-admins-controls']",
        'Invitar administrador',
        'La invitación abre el alta guiada: cuenta, ubicación, apertura, profesional cuando corresponde, servicio, métodos de pago, precios, disponibilidad y revisión. Activar la cuenta no publica el negocio: debe terminar su configuración.',
      ),
      step(
        "[data-tour='tenant-admins-table']",
        'Control de acceso',
        'Edita datos, cambia estado y desactiva cuentas cuando una persona ya no deba acceder al negocio.',
      ),
    ],
  },
  {
    key: 'super-logs',
    version: 'v1',
    role: 'SUPER_ADMIN',
    title: 'Logs',
    eyebrow: 'Onboarding 5 · Logs',
    description: 'Auditoría global de acciones, accesos y cambios importantes.',
    route: '/audit-logs',
    durationLabel: '4 min aprox.',
    tags: ['auditoría', 'seguridad', 'trazabilidad'],
    icon: ReceiptText,
    targetSelectors: [
      "[data-tour='audit-logs-header']",
      "[data-tour='audit-logs-filters']",
      "[data-tour='audit-logs-table']",
      "[data-tour='audit-logs-pagination']",
    ],
    steps: [
      step(
        "[data-tour='audit-logs-header']",
        'Auditoría global',
        'Permite revisar acciones críticas de plataforma y negocios desde una sola vista.',
      ),
      step(
        "[data-tour='audit-logs-filters']",
        'Investigación por filtros',
        'Filtra por acción, entidad, negocio, fechas o texto para encontrar eventos concretos.',
      ),
      step(
        "[data-tour='audit-logs-table']",
        'Lectura del evento',
        'Cada fila muestra fecha, evento, actor, negocio y entidad afectada sin exponer detalles técnicos innecesarios.',
      ),
      step(
        "[data-tour='audit-logs-pagination']",
        'Historial paginado',
        'La paginación evita renderizar demasiados registros y mantiene la vista estable.',
      ),
    ],
  },
  {
    key: 'super-security',
    version: 'v2',
    role: 'SUPER_ADMIN',
    title: 'Configuración y seguridad',
    eyebrow: 'Onboarding 6 · Seguridad',
    description: 'Datos de cuenta, seguridad, MFA, sesiones y personalización global.',
    route: '/settings',
    durationLabel: '5 min aprox.',
    tags: ['MFA', 'sesiones', 'marca'],
    icon: ShieldCheck,
    targetSelectors: [
      "[data-tour='settings-sidebar']",
      "[data-tour='settings-section-nav']",
      "[data-tour='settings-active-section']",
      "[data-tour='settings-mfa-card']",
      "[data-tour='settings-sessions-card']",
      "[data-tour='theme-builder-header']",
    ],
    steps: [
      step(
        "[data-tour='settings-sidebar']",
        'Configuración de plataforma',
        'Desde este sidebar accedes a datos generales, theme builder y seguridad.',
      ),
      step(
        "[data-tour='settings-section-nav']",
        'Secciones sensibles',
        'General gestiona datos, Theme builder la marca global y Seguridad protege acceso administrativo.',
      ),
      step(
        "[data-tour='settings-active-section']",
        'Contenido activo',
        'La sección derecha cambia según el módulo seleccionado. Usa Seguridad para MFA y sesiones.',
      ),
    ],
  },
];

export function getOnboardingModulesForRole(
  role: User['role'],
  model?: 'TEAM' | 'SOLO_PROVIDER',
): OnboardingModule[] {
  return ONBOARDING_MODULES.filter((module) => module.role === role).map((module) => {
    if (model !== 'SOLO_PROVIDER' || module.key !== 'tenant-employees') return module;
    return {
      ...module,
      key: 'tenant-solo-profile',
      version: 'v4',
      eyebrow: 'Guía · Mi perfil profesional',
      title: 'Mi perfil profesional',
      description: 'Completa tu perfil y horario; ya estás vinculado como propietario.',
      steps: [
        step(
          "[data-tour='employees-summary']",
          'Tu perfil profesional',
          'Tu usuario administra el negocio y tu perfil profesional conserva agenda, servicios y citas. Completa primero sucursal, apertura y servicios.',
        ),
        step(
          "[data-tour='employees-controls']",
          'Modalidad individual',
          'No necesitas crear otro profesional. Para incorporar un equipo ve a Configuración, Modalidad y propietario del negocio. Se conservan el plan y las citas.',
        ),
        step(
          "[data-tour='employees-table']",
          'Configura tu agenda',
          'Edita tus datos y horarios por sucursal. Las reservas solo estarán disponibles cuando la agenda coincida con la apertura y los servicios asignados.',
        ),
      ],
    };
  });
}

export const ONBOARDING_EMPTY_ICON = BookOpenCheck;
