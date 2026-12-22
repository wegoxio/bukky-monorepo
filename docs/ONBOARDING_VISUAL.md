# Onboarding y Negocios: diseño de Bukky

## Identidad y composición

El onboarding comparte el violeta corporativo `#9759EF`, el amarillo `#FFE633` del logotipo y la tipografía sans del sistema existente. El fondo combina lavanda `#D7C2F4`, blanco violeta `#F5EFFF` y amarillo suave `#FFF8D6`. Los textos usan `#252C3A`; los botones principales usan una variante más oscura del violeta (`#7940C9`) para mejorar el contraste con texto blanco.

En escritorio, el panel izquierdo reúne logotipo, mensaje de bienvenida y progreso vertical. El formulario ocupa el panel blanco derecho. En tablet y móvil, la marca y el progreso pasan arriba y los controles conservan todo el ancho disponible. La presentación es clara también si el usuario tiene un tema oscuro o personalizado en el panel administrativo.

## Componentes

- `OnboardingLayout`: estructura compartida, marca, stepper, cabecera, acceso al formulario por teclado y pie. No guarda datos ni decide las reglas de negocio.
- `OnboardingBackdrop`: se monta en el layout raíz solamente para `/activate-account` y `/setup`. Al navegar entre ambas rutas, conserva el mismo fondo; cambiar de paso no crea otro canvas.
- `OnboardingMesh`: carga cliente mediante `next/dynamic` sin SSR. Usa `MeshGradient` de `@paper-design/shaders-react`, versión fijada en el lockfile, velocidad 0.12, sin grano ni partículas. Limita la resolución a 700.000 píxeles y detiene el movimiento cuando la pestaña queda oculta.
- `SetupProgress`: barra con semántica accesible, paso actual y regreso a pasos anteriores permitidos. No habilita saltarse el alta.
- `Casillas de verificación`: las del alta (días de apertura, confirmación de reservas y monedas admitidas) se dibujan como un cuadrado de 18 px con marca blanca, no con el control nativo ni con el círculo del estilo operativo. La definición vive en `globals.css` y alcanza a las superficies operativas, los diálogos de producto y el onboarding mediante `[data-onboarding-layout]`. Los botones de radio del paso "Quién atiende" conservan su forma circular nativa.

El gradiente CSS está disponible desde la primera respuesta HTML. Con `prefers-reduced-motion`, sin WebGL2, ante pérdida del contexto o error de carga/renderizado del shader se conserva el fondo estático. La preferencia de movimiento se observa también cuando cambia durante la sesión. Las transiciones de formulario se aplican al contenido, no al fondo.

Referencia de integración: [Mesh Gradient de Paper](https://shaders.paper.design/mesh-gradient).

## Cobertura funcional

| Paso                 | Individual                                                       | Equipo                                   |
| -------------------- | ---------------------------------------------------------------- | ---------------------------------------- |
| Cuenta               | Nombre, contraseña y validaciones existentes                     | Igual                                    |
| Sucursal             | Dirección, mapa y zona horaria                                   | Igual                                    |
| Apertura             | Opciones habituales y edición por día/franja                     | Igual                                    |
| Profesional          | Propietario asignado por la lógica existente                     | Paso adicional para elegir quién atiende |
| Servicio             | Nombre, duración y confirmación                                  | Igual                                    |
| Métodos de pago      | Métodos habilitados, datos e instrucciones en un editor separado | Igual                                    |
| Precios del servicio | Monedas, precio base y tarifas por método/opción                 | Igual                                    |
| Disponibilidad       | Horarios del profesional                                         | Igual                                    |
| Revisar y abrir      | Comprobación real de disponibilidad y publicación                | Igual                                    |

Se muestran ocho pasos para individual y nueve para equipo contando la cuenta. El servicio se guarda primero con `details_only`; los métodos se confirman mediante `PUT /business-setup/payment-methods`; los precios se guardan mediante `PUT /business-setup/service`. Los indicadores `payment_methods_saved` y `pricing_saved` viven en el JSON de progreso existente, sin migración SQL. El backend impide abrir la agenda con pasos pendientes. Los negocios que ya tenían el servicio guardado conservan su avance.

La revisión del enlace público tras el alta detectó una consulta duplicada de profesionales: autoseleccionar al único profesional volvía a disparar la misma carga y podía deshabilitar Continuar durante el clic. La consulta ahora depende del servicio, la sucursal y el negocio; seleccionar un profesional no repite la búsqueda de elegibles. La disponibilidad sigue actualizándose según el profesional elegido.

## Negocios

Se reemplazó el gran bloque de cabecera por un título compacto y una fila adaptable de métricas. Se conservan búsqueda, creación, edición, desactivación, tabla, tarjetas móviles y estados de alta. Las métricas muestran un guion durante la carga para no presentar ceros ficticios.

Se corrigió también la causa en `SectionHeader`: las columnas ya no dependen de concatenar nombres de clases que Tailwind no detecta. El tour de Negocios apunta al panel de listado, disponible también cuando no hay registros, y explica las tarjetas móviles y el alta pendiente.

## Revisión visual

Abrir una invitación nueva y recorrer el alta individual y de equipo. Revisar también el regreso a pasos guardados y la recuperación tras recargar. Probar anchos de 390, 768 y 1440 píxeles, navegación con teclado, movimiento reducido y lista de negocios vacía/con datos. Los artefactos locales de revisión se guardan en `.local/product-audit/` y no contienen datos reales de clientes.

## Validación del rediseño inicial — 18/12/2026 (anterior a la separación de pagos)

- Compilación de producción Next.js, TypeScript, lint de los archivos modificados, formato y diff aprobados.
- 14 pruebas unitarias de frontend aprobadas.
- Cuatro altas completas con API/PostgreSQL reales en el entorno efímero: individual/equipo en escritorio/móvil, con recuperación de progreso, validación de horarios, apertura y acceso al calendario público.
- Ocho repeticiones adicionales del tramo público móvil aprobadas, verificando una única consulta de profesionales por selección de servicio.
- Capturas de activación, cada pantalla de setup y Negocios vacío/con datos a 390, 768 y 1440 px. La comprobación de producción incluye 320 px, shader renderizado, movimiento reducido, acceso por teclado y cero errores de consola.
- Continuidad del canvas entre activación y setup, cambios de paso y alternativa sin WebGL comprobados mediante navegación con API simulada.

No se modificaron los datos locales del negocio, contratos del backend ni migraciones. Las escrituras de validación se realizaron únicamente en la base temporal de E2E.

## Selectores y formularios cortos

La zona horaria es un selector IANA y UTC; permite elegir una zona distinta a la del dispositivo. También se reutiliza en el perfil de facturación. Las monedas utilizan `CurrencySelect`, con símbolo, código y nombre; no aceptan texto libre ni duplicados. El catálogo está congelado en `currency-options.json` y `currency-catalog.ts`: deben actualizarse juntos, para evitar diferencias entre versiones de Node y navegadores. El servidor rechaza códigos inventados como GSD.

Los selectores de moneda (`CurrencySelect` y `CurrencyMultiSelect`) usan `SearchableSelect`: un desplegable con buscador que encuentra por código, por nombre o por símbolo, ignorando mayúsculas y tildes. El disparador conserva el papel de `combobox`, el buscador recibe el foco al abrirse y las flechas con Enter eligen la opción resaltada. El catálogo completo se mantiene filtrado, sin paginado ni texto libre. El portal se coloca dentro del diálogo abierto cuando el selector se usa dentro de un `dialog` nativo, igual que `SelectField`.

El editor de métodos reemplaza el listado mientras se edita, separa General, Instrucciones e imagen, Datos para pagar y Opciones, y bloquea la navegación del asistente hasta guardar o cancelar. Los precios muestran una sección desplegable por método; la configuración general ya no se incrusta debajo. En Servicios se abre la gestión de métodos en otra pestaña, con un botón para actualizar al regresar.

## Validación de selectores y separación de pagos — 18/12/2026

- 122 pruebas unitarias backend y 14 frontend aprobadas; tipos y lint aprobados.
- Revisión con API simulada a 390/768/1440 px, sin desbordamientos y con pantallas iniciales inferiores a tres alturas de pantalla. Cambio de zona a Caracas, selección de VES, valores conservados al cambiar de sección/opción y bloqueo de navegación durante edición comprobados. El input de subida de imagen se ajustó para evitar desbordamiento móvil.
- Las pruebas existentes de alta completa y PostgreSQL se actualizaron para los pasos nuevos, recarga y bloqueo de publicación sin precios, pero **no se ejecutaron en esta iteración**: Docker quedó bloqueado al exportar imágenes y operar contenedores. El código de backend y Next compiló durante ese intento; no se completó el empaquetado.
- No se borraron ni modificaron datos de negocios locales.
