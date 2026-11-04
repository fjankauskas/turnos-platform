export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export async function api<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  let r: Response;
  try { r = await fetch(API + path, { ...init, headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) } }); }
  catch { throw new Error(`No se pudo conectar con el servidor (${API}). Verificá que la API esté corriendo (npm run dev:api) y probá abrir ${API}/health en el navegador.`); }
  if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(friendly(Array.isArray(b.message) ? b.message.join(', ') : b.message ?? `Error ${r.status}`)); }
  return r.json();
}
export const fmt = (iso: string, tz: string) => new Date(iso).toLocaleString('es-AR', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const hhmm = (iso: string, tz: string) => new Date(iso).toLocaleTimeString('es-AR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const dayKey = (iso: string, tz: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz });
export const STATUS: Record<string, string> = { PENDING: 'Pendiente de aprobación', CONFIRMED: 'Confirmado', REJECTED: 'Rechazado', CANCELLED_CUSTOMER: 'Cancelado por el cliente', CANCELLED_BUSINESS: 'Cancelado por el negocio', COMPLETED: 'Completado', NO_SHOW: 'Ausente' };

/** Traduce los mensajes técnicos de validación del servidor. */
function friendly(m: string) {
  if (/phone must match/.test(m)) return 'El teléfono no es válido: usá solo números, con código de área (8 a 20 dígitos).';
  if (/email must be an email/.test(m)) return 'El correo no es válido.';
  if (/name must be longer/.test(m)) return 'Escribí un nombre de al menos 2 letras.';
  return m;
}

/** Las imágenes subidas se guardan como /media/...; se muestran desde la API. Los enlaces externos se usan tal cual. */
export const mediaUrl = (u?: string | null) => (!u ? '' : u.startsWith('/') ? API + u : u);
export async function uploadImage(orgId: string, file: File, token: string): Promise<string> {
  if (file.size > 3 * 1024 * 1024) throw new Error('La imagen supera los 3 MB.');
  const fd = new FormData(); fd.append('file', file);
  let r: Response;
  try { r = await fetch(`${API}/orgs/${orgId}/media`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd }); }
  catch { throw new Error('No se pudo conectar con el servidor.'); }
  if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.message ?? 'No se pudo subir la imagen.'); }
  return (await r.json()).url;
}
