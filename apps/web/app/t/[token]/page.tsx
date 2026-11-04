'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

/** Los enlaces viejos (correo, WhatsApp, retorno de Mercado Pago) llevan a la página de reservas, donde el turno se abre en una ventana. */
export default function Manage({ params }: { params: { token: string } }) {
  const [err, setErr] = useState('');
  useEffect(() => { api<{ slug: string }>(`/public/manage/${params.token}`).then((a) => location.replace(`/n/${a.slug}?turno=${params.token}`)).catch(() => setErr('No encontramos ese turno. Puede que el enlace haya vencido.')); }, [params.token]);
  return <div className="flex min-h-screen items-center justify-center p-8 text-gray-600 dark:text-gray-300" role={err ? 'alert' : 'status'}>{err || 'Abriendo tu turno…'}</div>;
}
