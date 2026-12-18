# Turnos dentro del ecosistema

Otras apps pueden usar esta agenda por API. Hoy la usa la App Hospital: el paciente reserva allá y el turno queda acá. Turnos sigue siendo la dueña de los horarios, los bloqueos, los servicios y el cupo; la otra app sólo pregunta y pide.

## Ponerlo en marcha

1. Actualizá el código y ejecutá `npm run db:generate` y `npm run db:migrate`. La migración `20261218000000_ecosistema` sólo agrega tablas.
2. En el `.env`:
   - `ECOSYSTEM_HUB_URL`: la dirección de la App Hospital (por ejemplo, `http://localhost:4000`). Los avisos salen sólo hacia ahí.
   - `ENCRYPTION_KEY`: si todavía no la tenías, `openssl rand -base64 32`.
3. Si las dos apps corren en la misma computadora, cambiá los puertos de Turnos porque los dos proyectos usan 3000 y 4000: `PORT=4100`, `API_URL=http://localhost:4100`, `APP_URL=http://localhost:3100`, `NEXT_PUBLIC_API_URL=http://localhost:4100`, y arrancá la web con `npx next dev -p 3100` desde `apps/web`.
4. En el panel: **Ajustes**, **App Hospital**, **Conectar**. Da un código que se pega en la App Hospital. Sirve una vez y dura 15 minutos.

## Contrato v1

Todo va a `/ecosystem/v1`, con `Authorization: Bearer <clave>`. La clave se entrega una sola vez, al canjear el código. El negocio sale de la clave: no se indica en el pedido.

| Pedido | Qué hace |
| --- | --- |
| `POST /connect` | Canjea el código por la clave y el secreto para firmar |
| `GET /status` | Negocio, plan, qué se puede pedir y los enlaces a cada sección del panel (`/admin?seccion=servicios`) |
| `DELETE /connection` | Corta la conexión |
| `GET /catalog` | Servicios y profesionales activos |
| `GET /availability?professionalId&serviceId&from&days` | Horarios libres, con las mismas reglas que la página pública |
| `POST /appointments` | Reserva. Exige `Idempotency-Key`: repetir el pedido devuelve el mismo turno |
| `POST /bookings/:clave/void` | Anula el pedido con esa clave, haya llegado o no. Sirve cuando se cortó la conexión a mitad de una reserva |
| `GET /appointments/:id` | Un turno pedido por el ecosistema |
| `POST /appointments/:id/cancel`, `/reschedule`, `/outcome` | Cancela, cambia de horario o informa si la persona asistió |
| `GET /changes?after=` | Novedades de esos turnos. Puede repetir: se distinguen por `eventId` |

Los errores traen `{ "error": { "code", "message" } }`: `slot_taken`, `not_offered`, `plan_limit`, `closed`, `not_found`.

Cuando algo cambia en la agenda, Turnos manda un aviso firmado que dice sólo `{"type":"changes"}`. La firma es `v1=` + HMAC-SHA256 de `hora.identificador.cuerpo`, con los encabezados `x-eco-timestamp`, `x-eco-id` y `x-eco-signature`. La otra app busca las novedades con su clave.

## Qué datos llegan

Nombre y teléfono de quien tiene el turno. Nunca el motivo de la consulta ni datos de salud. Si ya había un cliente con ese teléfono, no se modifica: el nombre del paciente queda en la nota del turno. Los avisos al paciente los manda la App Hospital, para que no los reciba dos veces.

## Pruebas

`npm -w apps/api run test:int` incluye `ecosystem.int-spec.ts`: códigos, aislamiento entre negocios, pedidos repetidos, veinte reservas a la vez, cambios en los dos sentidos y avisos con reintento.
