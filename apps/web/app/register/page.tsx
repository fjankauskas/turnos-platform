'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
export default function Register() {
  const [f, setF] = useState({ businessName: '', slug: '', email: '', password: '' }); const [err, setErr] = useState('');
  async function go() { try { const r: any = await api('/auth/register', { method: 'POST', body: JSON.stringify(f) }); sessionStorage.setItem('t', r.token); sessionStorage.setItem('o', r.organizationId); location.href = '/admin'; } catch (e: any) { setErr(e.message); } }
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (<main><h1>Crear mi negocio</h1>
    <input placeholder="Nombre del negocio" onChange={set('businessName')} /><br />
    <input placeholder="Enlace (ej: peluqueria-sol)" onChange={set('slug')} /><br />
    <input placeholder="Correo" type="email" onChange={set('email')} /><br />
    <input placeholder="Contraseña (mínimo 10 caracteres)" type="password" onChange={set('password')} /><br />
    <small>Tu página de reservas será /n/{f.slug || 'tu-enlace'}. Te enviaremos un correo para verificar tu cuenta.</small><br />
    <button onClick={go}>Crear cuenta</button>{err && <p role="alert" style={{ color: 'crimson' }}>{err}</p>}</main>);
}
