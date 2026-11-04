'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
export default function Verify() {
  const [msg, setMsg] = useState('Verificando…');
  useEffect(() => { const t = new URLSearchParams(location.search).get('token'); api('/auth/verify', { method: 'POST', body: JSON.stringify({ token: t }) }).then(() => setMsg('Correo verificado.')).catch((e) => setMsg(e.message)); }, []);
  return (<main><h1>Verificación de correo</h1><p role="status">{msg}</p><a href="/admin">Ir al panel</a></main>);
}
