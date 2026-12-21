# Métodos de pago del negocio

## Alcance

Los métodos describen cómo paga el cliente un servicio. Son independientes de la suscripción del negocio a Bukky. Seleccionar un método no ejecuta un cobro ni acredita que esté pagado. No se integra una pasarela, conversión monetaria, cálculo automático de comisiones ni gestión de pólizas/copagos.

Cada negocio recibe Efectivo, Transferencia bancaria, Zelle, Pago móvil y Seguro médico. Efectivo comienza habilitado para mantener operativos los servicios existentes. Los demás se habilitan después de configurar sus datos. El seguro comienza con opciones y confirmación de cita activadas.

## Configuración y precios

1. Abrir **Métodos de pago**. Habilitar un método predeterminado o crear uno propio.
2. Elegir nombre, icono o imagen (subida PNG/JPG/WEBP o URL), monedas, datos públicos, instrucciones y condiciones. La subida usa el almacenamiento de imágenes ya configurado en la plataforma.
3. Si corresponde, añadir opciones dentro del método: aseguradoras, modalidades u otras variantes. Cada opción tiene su nombre, estado, imagen, datos, condiciones e instrucciones. No es necesario crear un método por aseguradora.
4. En **Servicios**, definir precios base por moneda y marcar los métodos/opciones admitidos para cada una. Un importe especial vacío hereda el precio base; un cero significa servicio gratuito. Cada combinación puede tener un importe distinto, incluso en la misma moneda. No se convierte moneda automáticamente.
5. Si un método pierde una moneda/opción o se deshabilita, revisar los servicios afectados. El editor permite limpiar selecciones que dejaron de estar disponibles. Las citas ya creadas conservan lo acordado.

Ejemplo: consulta con base USD 25, efectivo USD 25, Zelle USD 27 y Seguro médico → Aseguradora A USD 32,50. Cada cantidad es el precio del servicio con ese método; no representa un copago. En servicios existentes por persona, el importe unitario se multiplica por el número de personas, como antes.

## Flujos afectados

| Flujo                             | Regla                                                                                                                                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alta individual                   | Ubicación → apertura → servicio con precios y métodos → disponibilidad → revisión. El propietario conserva su asignación automática.                                                                                                  |
| Alta de equipo                    | Mismo recorrido, incluyendo el profesional antes del servicio. No se habilita operar hasta terminar el alta.                                                                                                                          |
| Reserva pública                   | En el paso del servicio se selecciona método, opción y moneda. Una única combinación se selecciona automáticamente y se muestran sus datos. El total se recalcula con la cantidad de personas.                                        |
| Cita desde plataforma             | La creación por disponibilidad y la manual utilizan la misma selección y validación de precios.                                                                                                                                       |
| Confirmación                      | Si el servicio o el método exige confirmación, la reserva pública queda pendiente. Un método que la exige también fuerza pendiente en una nueva cita manual; después se confirma mediante las acciones de la cita.                    |
| Precio desactualizado             | El servidor devuelve conflicto si cambió el importe que vio el cliente. La reserva pública vuelve al servicio y actualiza sus alternativas.                                                                                           |
| Detalle y gestión pública         | Muestran el método/opción y los datos guardados al reservar, junto con el total y la moneda.                                                                                                                                          |
| Correos                           | Incorporan método/opción, datos, instrucciones y condiciones de la reserva.                                                                                                                                                           |
| Reprogramación                    | Conserva importe, moneda, método y condiciones originales. No vuelve a cotizar con tarifas actuales.                                                                                                                                  |
| Desactivación o edición de método | Afecta nuevas reservas; no modifica ni elimina datos de las citas existentes.                                                                                                                                                         |
| Catálogo público                  | Excluye servicios sin ninguna combinación de pago utilizable.                                                                                                                                                                         |
| Salud del negocio                 | La sucursal publicable debe tener un servicio con forma de pago utilizable, profesional, asignaciones y horario, además de cobertura y cuota.                                                                                         |
| Reportes                          | Conservan los importes de las citas y su separación por moneda. No constituyen conciliación de cobros.                                                                                                                                |
| Tour opcional                     | Incluye métodos de pago, suscripción y clientes; actualiza servicios, citas, modalidades y distinción entre cuenta activada y negocio configurado. Las versiones nuevas vuelven a estar disponibles sin borrar el historial anterior. |

## Persistencia y compatibilidad

Migración `PaymentMethods1778000000000` (52): tabla `payment_methods`, JSON de precios y tarifas en servicios y `payment_snapshot` en reservas. Un trigger transaccional crea los cinco métodos cuando se crea un negocio, incluidos los caminos de invitación y las fixtures.

Las reservas históricas mantienen sus importes y no reciben un método supuesto. Los servicios históricos sin tarifas explícitas conservan su precio/moneda y ofrecen Efectivo mientras esté habilitado. Una reserva nueva guarda nombre del método/opción, datos públicos, instrucciones, condiciones, moneda e importe unitario. Los importes de `booking_items` corresponden a esa selección.

El servidor comprueba pertenencia al negocio, método y opción activos, monedas admitidas, duplicados, importes decimales no negativos y disponibilidad comercial. La creación de reservas y los cambios de configuración utilizan el bloqueo operativo existente para evitar cotizar durante cambios concurrentes. Los endpoints de configuración de pagos están disponibles durante el alta, con autenticación y cobertura; no desbloquean las demás operaciones del negocio.

## Comprobación manual

El tour opcional conserva su ejecución de recorridos en escritorio; en móvil informa de esta limitación. El alta obligatoria y las reservas sí funcionan en ambos tamaños.

- Crear un negocio individual y otro de equipo; completar el alta configurando el primer servicio y su forma de pago.
- Habilitar Pago móvil con datos bancarios y VES; habilitar Zelle con USD; añadir dos opciones a Seguro médico.
- Asignar al mismo servicio importes diferentes por método/opción y una segunda moneda.
- Reservar por enlace y desde Citas. Comprobar el total y los datos mostrados; con seguro, comprobar pendiente.
- Cambiar nombres, datos y precios. Abrir y reprogramar una cita anterior: debe conservar los originales.
- Deshabilitar todas las formas de pago del servicio: no debe ofrecerse públicamente. Reactivarlas y comprobar recuperación.
- Abrir Guía interactiva y recorrer Métodos de pago, Servicios, Citas y Plan y facturación.

## Verificación local — 18/12/2026

121 pruebas unitarias backend, 14 frontend y 13 de integración HTTP/PostgreSQL aprobadas. 32 escenarios de navegador verificados entre escritorio y móvil; se conservan dos omisiones móviles de las regresiones administrativas existentes. La comprobación final incluye precios especiales, instrucciones, pendiente en el formulario manual y el tour. Compilaciones, tipos, lint y formato comprobados. Migración 52 aplicada con copia de seguridad y sin cambiar las cantidades de negocios, usuarios, servicios o reservas.

Las pruebas de integración usan una base efímera y correo deshabilitado. La entrega real de correos y la subida real de imágenes a S3 requieren comprobar los proveedores configurados; no se enviaron correos de prueba ni se cargaron archivos externos.

## Gestión de pagos, perfil individual y resultado de reserva — 18/12/2026

Métodos de pago ahora usa tabla en escritorio y tarjetas en móvil, búsqueda, Crear método, Ver detalles y Editar. GET /payment-methods/overview devuelve servicios vinculados y citas COMPLETED agrupadas por payment_snapshot.method_id, siempre dentro del tenant. El contador representa citas completadas, no pagos cobrados. Los métodos deshabilitados conservan sus vínculos e histórico. Los servicios antiguos sin tarifas explícitas mantienen la asociación legacy a efectivo. La ficha permite consultar datos, condiciones, instrucciones y opciones; el editor conserva carga de imagen, monedas y todas las opciones. DetailDialog usa diálogo nativo y SelectField coloca su portal dentro del diálogo abierto. Los selectores de moneda usan SearchableSelect, que además trae buscador por código, nombre o símbolo y coloca su portal dentro del diálogo abierto.

En individual, /employees muestra directamente el perfil del propietario, contacto, servicios y acceso al horario y edición. No muestra tabla de staff, métricas de empleados ni banner de modalidad. La conversión de modalidad y propietario sigue accesible en Configuración, dentro de una sección desplegable. Equipo conserva su listado. Tours de pagos v3 y perfil individual v4 actualizados.

La reserva pública terminada usa un resumen único, con fecha, sucursal, servicios, profesional, total e instrucciones de pago separadas. Distingue confirmación de solicitud pendiente. El total final usa importe/moneda devueltos por backend; el resumen previo usa la moneda seleccionada, corrigiendo USD mostrado en reservas VES.

Validación de esta iteración: tipos frontend/backend y lint focalizado aprobados; 11 pruebas de controlador/reglas de pagos aprobadas (incluyen aislamiento, servicios legacy y método deshabilitado). Navegador con API simulada: tabla, detalle, selector dentro del editor, perfil individual y confirmaciones CONFIRMED/PENDING en escritorio y móvil, sin desbordamiento horizontal. Capturas en .local/product-audit/views-* y receipt-*. No se escribieron reservas reales ni se borraron datos. No se repitió integración PostgreSQL/Docker por el bloqueo de Docker descrito abajo. Los campos de dirección/estado/ciudad/código postal de Configuración siguen intactos: está pendiente aclarar la intención de la captura marcada por el usuario.
