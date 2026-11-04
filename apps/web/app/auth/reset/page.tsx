'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
export default function Reset() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [msg, setMsg] = useState('');
  const token = typeof window !== 'undefined' ? new URLSearchParams(location.search).get('token') : null;
  async function go() { try { await api(token ? '/auth/reset' : '/auth/forgot', { method: 'POST', body: JSON.stringify(token ? { token, password: pw } : { email }) }); setMsg(token ? 'Contraseña actualizada. Ya podés ingresar.' : 'Si el correo existe, te enviamos un enlace.'); } catch (e: any) { setMsg(e.message); } }
  return (<main><h1>{token ? 'Nueva contraseña' : 'Recuperar contraseña'}</h1>
    {token ? <input type="password" placeholder="Nueva contraseña (10+ caracteres)" onChange={(e) => setPw(e.target.value)} /> : <input type="email" placeholder="Tu correo" onChange={(e) => setEmail(e.target.value)} />}
    <br /><button onClick={go}>Continuar</button><p role="status">{msg}</p><a href="/admin">Ir al panel</a></main>);
}
