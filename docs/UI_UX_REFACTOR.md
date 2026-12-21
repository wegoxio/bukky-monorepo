# Refactor de interfaces operativas — 18/12/2026

## Alcance y criterio visual

Se revisaron las capturas del usuario, los tokens de globals.css, los editores de onboarding, SelectField (Radix), TableEditModal, DetailDialog y los módulos de sucursales, profesionales, clientes y pagos. Se mantuvieron logo, tipografía heredada, sidebar y contratos de API. Las referencias internas fueron los controles del onboarding y los patrones de tablas existentes; se corrigieron sus excesos de tarjetas, alturas y sombras en estas vistas.

La composición utiliza superficies neutras, bordes ligeros, radios moderados, separación por contenido y morado para selección y acciones. Los formularios extensos se dividen en secciones; las acciones explican su alcance. No se añadieron dependencias ni estadísticas de producto inventadas.

## Cambios

- **Sucursales:** editor por Información, Ubicación y contacto, Horarios, Servicios y Profesionales. El mapa se monta únicamente en su sección para evitar errores de Leaflet con dimensiones ocultas. WeeklyScheduleEditor muestra días compactos, interruptores y TimePicker con selección de medias horas y entrada manual exacta en 24 horas. Valida formato, orden y solapamientos; conserva todos los intervalos existentes. Las asignaciones tienen búsqueda cuando hay más de seis elementos, contador y selección visible.
- **Guardados de sucursal:** Guardar datos y horarios usa PATCH de la sucursal; Guardar asignaciones usa PUT de asignaciones. Guardar uno no descarta los cambios pendientes del otro. El aviso al cerrar conserva el borrador al seguir editando. Durante el guardado se bloquean los controles del editor.
- **Mi perfil profesional:** identidad y contacto en columna compacta; servicios en una lista independiente con duración y estado. Se mantienen edición y agenda. Carga aproximada al contenido final y reintento de servicios.
- **Clientes:** encabezado compacto, métricas sin tarjetas anidadas, búsqueda etiquetada, ordenación controlada, iniciales y acceso al historial mediante botón accesible. Cifras alineadas y columnas adaptadas al ancho; historial accesible desde móvil. Conserva paginación del backend y muestra estados de carga, error y búsqueda sin resultados. La ausencia de importe no se representa como cero.
- **Pagos:** ficha con identidad, estado, monedas, citas completadas, servicios y datos agrupados. Se conserva la aclaración de que una cita completada no acredita cobro. Editor sin título duplicado, pestañas con navegación por teclado, selección múltiple de monedas mediante etiquetas, iconos ilustrados, interruptores y acciones en pie consistente. Los datos se mantienen ante error y al volver desde el aviso de descarte. Se mantiene la configuración de opciones, condiciones, instrucciones y carga de imagen.

## Componentes compartidos

Nuevos: EditorTabs, Toggle, TimePicker, WeeklyScheduleEditor, CurrencyMultiSelect.

Mejorados: DetailDialog (tamaños, animación discreta, cierre seguro y bloqueo durante guardado), SelectField (selección morada y opción de omitir ilustración cuando no aporta información), TimezoneSelect (reutiliza SelectField). Se respetan preferencias de movimiento reducido. No se sustituyeron indiscriminadamente los editores existentes de otros módulos.

El build puede usar NEXT_BUILD_DIR para validar producción sin sobrescribir la carpeta del servidor de desarrollo. El tour describe las nuevas secciones y la separación de guardados. La prueba E2E del alta se adaptó al selector de zona horaria Radix.

## Verificación

- Lint completo del frontend aprobado.
- Typecheck aprobado.
- 17 pruebas frontend aprobadas, incluidas tres de intervalos horarios (jornada dividida, formato/orden/solapamiento y día cerrado).
- Compilación de producción aprobada en carpeta aislada.
- Revisión con navegador a 390, 768, 1280, 1440 y 1920 px: pagos, ficha, editor y pestañas; perfil; clientes e historial; todas las secciones de sucursales. Sin desbordamiento de página en estos escenarios.
- Pruebas de navegador con API interceptada: cambio de monedas, conservación de borrador tras aviso de cierre, validación de horarios, selección manual y mediante menú, guardados independientes, búsqueda sin resultados, error de carga con reintento y error de guardado sin pérdida de campos. Acceso a edición y agenda desde el perfil.
- Durante la revisión se corrigieron el buscador de clientes comprimido, pestañas móviles fuera de pantalla y montaje del mapa en una sección oculta.

## Capturas

Las capturas de las revisiones anteriores son evidencias locales y no se distribuyen en Git. Para reproducir la revision, levantar los fixtures E2E y comprobar pagos, perfil, clientes y sucursales a 390, 768, 1280, 1440 y 1920 px.

## Limites

Las pruebas visuales y de guardado usaron respuestas API simuladas y no escribieron datos del negocio. No se repitió integración con PostgreSQL/Docker (bloqueo del entorno documentado en el contexto). La subida real a S3, la entrega de correo y geolocalización autorizada del dispositivo no se validaron. No se cambiaron permisos, reglas de disponibilidad, precios, reservas ni contratos de backend. La API local en 3001 no respondió al abrir inicialmente el navegador; el refactor no depende de modificarla, pero su disponibilidad será necesaria para la revisión con datos reales.
