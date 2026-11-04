# Plan de pruebas
Todo lo siguiente está escrito pero **sin ejecutar**.

| Qué | Cómo |
|---|---|
| Disponibilidad (horarios, buffer, aviso mínimo, bloqueos) | `npm test` |
| 20 reservas simultáneas → 1 gana, 19 reciben 409 | `npm -w apps/api run test:int` (PostgreSQL con la restricción `anti_overlap` + Redis) |
| Aislamiento entre negocios (403/404) | idem |
| Pendiente → confirmado → cancelado libera el horario | idem |
| Falla de envío no afecta el turno | idem (y simular SMTP caído a mano) |
| Reserva desde celular | `cd tests/e2e && npm i && npx playwright install && npx playwright test` (necesita negocio `demo` con un servicio) |

Pruebas manuales antes de lanzar: pago de seña en sandbox de Mercado Pago (aprobado, rechazado, vencido), suscripción en sandbox, conexión de Google Calendar, plantilla de WhatsApp, restauración de un backup en entorno limpio, flujos principales en un teléfono real, 429 al abusar de los endpoints públicos.
