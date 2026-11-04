# Instalación
```bash
cp .env.example .env            # completar JWT_SECRET y ENCRYPTION_KEY (ver abajo); Docker Desktop debe estar abierto
npm install
```
**Base de datos (un solo comando):**
- Windows (PowerShell): `.\scripts\setup-db.ps1`
- Linux/Mac: `bash scripts/setup-db.sh`

El script levanta PostgreSQL y Redis, crea y aplica la migración `init`, agrega la migración `anti_overlap` (restricción contra doble reserva, con nombre calculado para ordenar después de `init`) y genera el cliente de Prisma. Al final debe mostrar `appt_no_overlap`.
No edites a mano los `migration.sql` generados; guardá cualquier archivo en UTF-8 sin BOM.

Generar secretos en PowerShell (correr dos veces, un valor para cada variable):
`$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)`
```bash
npm run dev:api   # http://localhost:4000
npm run dev:web   # http://localhost:3000
```
Registro de un negocio: `POST /auth/register` `{email, password(>=10), businessName, slug}`. Esto crea el negocio, su dueño, un profesional "General" y horario lun–sáb 9–19. Luego cargar servicios con `POST /orgs/:orgId/services`.
El flag `isPlatformAdmin` se asigna manualmente en la base (`UPDATE "User" SET "isPlatformAdmin"=true WHERE email='...'`); no hay credenciales incluidas en el código.

## Configurar correo
Completar `SMTP_*` y `MAIL_FROM` con cualquier proveedor transaccional (Brevo, SendGrid, SES). Verificar dominio (SPF/DKIM).

## Configurar WhatsApp Business
1. Cuenta de Meta Business verificada y número en la WhatsApp Cloud API.
2. Crear y aprobar la plantilla `turno_notificacion` (categoría utilidad, idioma es_AR) con 4 variables: `{{1}}` nombre, `{{2}}` servicio, `{{3}}` fecha/hora, `{{4}}` enlace.
3. Completar `WA_PHONE_NUMBER_ID`, `WA_ACCESS_TOKEN`. Solo se envía a clientes que marcaron el consentimiento. Los costos los define Meta/el proveedor.

## Despliegue a producción
Contenedores para `api` y `web`, PostgreSQL y Redis administrados, HTTPS obligatorio, `JWT_SECRET` en un gestor de secretos, entornos dev/test/prod con credenciales distintas, backups diarios de PostgreSQL con prueba de restauración (`pg_restore` en un entorno limpio) y monitoreo de errores.

## Integraciones (agregadas)
- **ENCRYPTION_KEY** obligatoria: `openssl rand -base64 32`. Cifra las credenciales de Mercado Pago y Google guardadas por negocio.
- **Mercado Pago, señas:** cada negocio pega su Access Token en *Integraciones y plan* y configura en su cuenta el webhook `{API_URL}/payments/mp/webhook/{orgId}`. El pago se verifica consultando a Mercado Pago desde el servidor.
- **Mercado Pago, suscripciones:** credencial de plataforma en `MP_PLATFORM_TOKEN`; webhook `{API_URL}/payments/mp/platform-webhook`; definir `MP_WEBHOOK_SECRET` para validar firmas (en producción, sin secreto los webhooks se ignoran).
- **Google:** crear credenciales OAuth; redirects autorizados: `{APP_URL}/admin` (login) y `{API_URL}/integrations/google/callback` (Calendar). Variable web `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
- **Administrador de plataforma:** `UPDATE "User" SET "isPlatformAdmin"=true WHERE email='tu@correo';` y entrar a `/platform`.
- **Anti abuso:** definir `TURNSTILE_SECRET` y `NEXT_PUBLIC_TURNSTILE_SITEKEY`.
- **Planes (`apps/api/src/common/plans.ts`, editables):**

| Plan | Profesionales | Servicios | Turnos/mes | WhatsApp y cobros | Google Calendar |
|---|---|---|---|---|---|
| FREE | 1 | 5 | 60 | No | Sí |
| PRO | 5 | 30 | 1000 | Sí | Sí |
| PREMIUM | 50 | 200 | sin tope práctico | Sí | Sí |

No hay límite de cuántos servicios ofrece cada profesional ni de cuántos profesionales ofrecen un servicio: solo cuentan los totales del negocio. El profesional "Agenda principal" que se crea al registrarse cuenta dentro del límite; se puede renombrar desde Servicios y equipo.

## Perfil público (logo, fotos, reels, reseñas)
- Hay una migración nueva: `prisma/extra_migrations/20261030000000_public_profile`. Para aplicarla en una base existente corré de nuevo `.\scripts\setup-db.ps1` (o `bash scripts/setup-db.sh`): es repetible y solo agrega lo que falta.
- Después de actualizar: `npm install` (nueva dependencia de tipos `@types/multer`) y reiniciar la API.
- Se edita en el panel → **Ajustes → Perfil público**; la foto de cada profesional, en **Servicios y equipo → Editar profesional**.
- Variables opcionales en `.env`: `GOOGLE_PLACES_API_KEY` (reseñas de Google en vivo) y `UPLOAD_DIR` (carpeta de imágenes).

## Avisos a los clientes (correo y WhatsApp)
- El propietario elige el canal en **Ajustes → Avisos a los clientes**: solo correo, solo WhatsApp, ambos o ninguno. Se guarda con el botón "Guardar avisos" y se puede cambiar cuando quiera. Los botones "Probar correo" / "Probar WhatsApp" envían un aviso de prueba.
- Se envía al reservar, al aceptar/rechazar/cancelar/reprogramar y como recordatorio (24 h y 2 h antes). Cada turno muestra en la agenda el estado de sus avisos (enviado, en cola, falló).
- **Correo:** requiere `SMTP_*` y `MAIL_FROM` en el `.env` del servidor y que el cliente haya escrito su correo.
- **WhatsApp:** requiere plan con WhatsApp (hoy PRO y PREMIUM, ver `plans.ts`), cuenta de WhatsApp Business Cloud API con la plantilla `turno_notificacion` aprobada (4 variables) y que el cliente haya marcado el aviso por WhatsApp al reservar.
- Google Calendar está disponible en todos los planes (incluido FREE).
