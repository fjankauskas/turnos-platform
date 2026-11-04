import * as nodemailer from 'nodemailer';

export async function sendEmail(to: string, subject: string, text: string) {
  if (!process.env.SMTP_HOST) throw new Error('SMTP no configurado: completá SMTP_HOST, SMTP_USER, SMTP_PASS y MAIL_FROM en el .env y reiniciá la API');
  const port = +(process.env.SMTP_PORT ?? 587);
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,                      // 465 = TLS directo; 587/2525 = STARTTLS
    auth: { user: process.env.SMTP_USER, pass: (process.env.SMTP_PASS ?? '').replace(/\s+/g, '') },   // las claves de Gmail se muestran con espacios
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  try { await t.sendMail({ from: process.env.MAIL_FROM, to, subject, text }); }
  catch (e: any) {
    const code = e?.code as string | undefined; const msg = String(e?.message ?? '');
    if (code === 'EAUTH' || /535|534|Invalid login|authentication/i.test(msg)) {
      // Diagnóstico seguro: muestra qué se está leyendo del .env sin revelar la clave.
      const user = process.env.SMTP_USER ?? '', pass = (process.env.SMTP_PASS ?? '').replace(/\s+/g, ''), host = process.env.SMTP_HOST ?? '';
      const masked = user ? user.replace(/^(.{0,3})[^@]*/, '$1***') : '(vacío)';
      const hints: string[] = [];
      if (!user || !pass) hints.push('SMTP_USER o SMTP_PASS están vacíos');
      if (/^xkeysib-/i.test(pass)) hints.push('esa clave es de API de Brevo: hace falta una clave SMTP (empieza con xsmtpsib-)');
      if (/brevo/i.test(host) && pass && !/^xsmtpsib-/i.test(pass)) hints.push('las claves SMTP de Brevo empiezan con xsmtpsib-');
      if (/gmail/i.test(host) && pass.length !== 16) hints.push('las contraseñas de aplicación de Google tienen 16 caracteres');
      if (/gmail/i.test(host) && user && !user.includes('@')) hints.push('en Gmail el usuario es la dirección completa');
      throw new Error(`El servidor de correo rechazó el usuario o la clave SMTP. Se leyó: servidor ${host || '(vacío)'}, usuario ${masked}, clave de ${pass.length} caracteres.${hints.length ? ' Posible causa: ' + hints.join('; ') + '.' : ''}`);
    }
    if (['ETIMEDOUT', 'ECONNREFUSED', 'ESOCKET', 'ECONNECTION', 'ENOTFOUND'].includes(code ?? '')) throw new Error('No se pudo conectar al servidor SMTP (revisá SMTP_HOST y SMTP_PORT; algunas redes bloquean el puerto 587)');
    if (/sender|from address|not verified|rejected/i.test(msg)) throw new Error('El remitente MAIL_FROM no está verificado en tu proveedor de correo');
    throw new Error(msg.slice(0, 160));
  }
}

/** WhatsApp Business Cloud API (Meta). Mensajes iniciados por el negocio requieren plantilla aprobada con 4 variables. */
export async function sendWhatsApp(to: string, vars: string[]) {
  if (!process.env.WA_PHONE_NUMBER_ID || !process.env.WA_ACCESS_TOKEN) throw new Error('WhatsApp no configurado');
  const n = to.replace(/\D/g, ''); const phone = n.startsWith('54') ? n : '549' + n.replace(/^0/, '');
  const r = await fetch(`https://graph.facebook.com/v20.0/${process.env.WA_PHONE_NUMBER_ID}/messages`, {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.WA_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'template',
      template: { name: process.env.WA_TEMPLATE_NAME, language: { code: process.env.WA_TEMPLATE_LANG ?? 'es_AR' },
        components: [{ type: 'body', parameters: vars.map((text) => ({ type: 'text', text })) }] } }),
  });
  if (!r.ok) throw new Error(`WhatsApp ${r.status}`); // no loguear el cuerpo: puede contener datos personales
}
