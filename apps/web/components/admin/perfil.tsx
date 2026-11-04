'use client';
import { useRef, useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { mediaUrl, uploadImage } from '@/lib/api';
import { Btn, Card, Field, inputCls } from '@/lib/ui';
import { S } from './types';

const REEL_RE = /^https:\/\/(www\.)?instagram\.com\/(reel|p|tv)\/[A-Za-z0-9_-]+\/?(\?.*)?$/;
const ACCEPT = 'image/jpeg,image/png,image/webp';
type Review = { author: string; rating: number; text: string };

/** Selector de imagen: sube el archivo y devuelve su dirección. */
export function ImagePicker({ orgId, onUrl, label, multiple }: { orgId: string; onUrl: (u: string) => void; label: string; multiple?: boolean }) {
  const ref = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  async function pick(files: FileList | null) {
    if (!files?.length) return; setBusy(true); setErr('');
    try { for (const f of Array.from(files)) onUrl(await uploadImage(orgId, f, sessionStorage.getItem('t') ?? '')); } catch (e: any) { setErr(e.message); } finally { setBusy(false); if (ref.current) ref.current.value = ''; }
  }
  return (<div><input ref={ref} type="file" accept={ACCEPT} multiple={multiple} className="sr-only" id={`up-${label}`} onChange={(e) => pick(e.target.files)} />
    <Btn ghost size="sm" disabled={busy} onClick={() => ref.current?.click()}><ImagePlus size={15} />{busy ? 'Subiendo…' : label}</Btn>{err && <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{err}</p>}
    <p className="mt-1 text-[11px] text-gray-500">JPG, PNG o WebP · máximo 3 MB</p></div>);
}

export function PerfilPublico({ org, call, toast, reloadOrg }: S) {
  const [p, setP] = useState({ logoUrl: org.logoUrl ?? '', coverUrls: (org.coverUrls ?? []) as string[], reelUrls: (org.reelUrls ?? []) as string[], contactPhone: org.contactPhone ?? '', address: org.address ?? '', instagramUrl: org.instagramUrl ?? '',
    websiteUrl: org.websiteUrl ?? '', googleMapsUrl: org.googleMapsUrl ?? '', googlePlaceId: org.googlePlaceId ?? '', reviews: (org.reviews ?? []) as Review[] });
  const [reel, setReel] = useState(''); const [rv, setRv] = useState<Review>({ author: '', rating: 5, text: '' }); const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setP({ ...p, [k]: e.target.value });
  const save = async () => { setBusy(true); try { await call('/profile', { method: 'PATCH', body: JSON.stringify(p) }); toast('Perfil público guardado'); reloadOrg(); } catch (e: any) { toast(e.message, false); } finally { setBusy(false); } };
  const thumb = 'h-20 w-20 rounded-lg object-cover';
  return (<Card className="space-y-6"><div><h3 className="font-semibold text-gray-900 dark:text-white">Perfil público</h3><p className="text-xs text-gray-500">Lo que ven tus clientes en la página de reservas. Todo es opcional.</p></div>
    <div className="space-y-2"><div className="text-sm font-medium text-gray-900 dark:text-white">Logo</div><div className="flex items-center gap-4">{p.logoUrl ? <img src={mediaUrl(p.logoUrl)} alt="Logo" className="h-20 w-20 rounded-lg border border-gray-200 bg-white object-contain p-1 dark:border-gray-700" /> : <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed border-gray-300 text-xs text-gray-500 dark:border-gray-600">Sin logo</div>}
      <div className="space-y-1"><ImagePicker orgId={org.id} label={p.logoUrl ? 'Cambiar logo' : 'Subir logo'} onUrl={(u) => setP((x) => ({ ...x, logoUrl: u }))} />{p.logoUrl && <button className="text-xs text-red-600 hover:underline dark:text-red-400" onClick={() => setP({ ...p, logoUrl: '' })}>Quitar</button>}</div></div></div>
    <div className="grid gap-4 sm:grid-cols-2"><Field label="WhatsApp del negocio (con código de área)"><input className={inputCls} inputMode="tel" maxLength={20} placeholder="5491155551234" value={p.contactPhone} onChange={set('contactPhone')} /></Field>
      <Field label="Dirección"><input className={inputCls} maxLength={200} value={p.address} onChange={set('address')} /></Field>
      <Field label="Instagram (enlace)"><input className={inputCls} maxLength={300} placeholder="https://instagram.com/tunegocio" value={p.instagramUrl} onChange={set('instagramUrl')} /></Field>
      <Field label="Sitio web"><input className={inputCls} maxLength={300} placeholder="https://" value={p.websiteUrl} onChange={set('websiteUrl')} /></Field>
      <Field label="Enlace de Google Maps (cómo llegar y reseñas)" className="sm:col-span-2"><input className={inputCls} maxLength={500} placeholder="https://maps.app.goo.gl/…" value={p.googleMapsUrl} onChange={set('googleMapsUrl')} /></Field></div>
    <div className="space-y-2"><div className="text-sm font-medium text-gray-900 dark:text-white">Fotos del local <span className="font-normal text-gray-500">({p.coverUrls.length}/12, se muestran en un carrusel)</span></div>
      <div className="flex flex-wrap gap-3">{p.coverUrls.map((u, i) => <div key={u} className="relative"><img src={mediaUrl(u)} alt={`Foto ${i + 1}`} className={thumb} /><button aria-label="Quitar foto" className="absolute -right-2 -top-2 rounded-full bg-red-600 p-1 text-white" onClick={() => setP({ ...p, coverUrls: p.coverUrls.filter((x) => x !== u) })}><Trash2 size={12} /></button></div>)}</div>
      {p.coverUrls.length < 12 && <ImagePicker multiple orgId={org.id} label="Subir fotos" onUrl={(u) => setP((x) => ({ ...x, coverUrls: [...x.coverUrls, u].slice(0, 12) }))} />}</div>
    <div className="space-y-2"><div className="text-sm font-medium text-gray-900 dark:text-white">Reels de Instagram <span className="font-normal text-gray-500">({p.reelUrls.length}/6)</span></div>
      {p.reelUrls.map((u) => <div key={u} className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 p-2 text-xs dark:border-gray-700"><span className="min-w-0 truncate">{u}</span><button aria-label="Quitar reel" className="text-red-600 dark:text-red-400" onClick={() => setP({ ...p, reelUrls: p.reelUrls.filter((x) => x !== u) })}><Trash2 size={14} /></button></div>)}
      <div className="flex gap-2"><input className={inputCls} placeholder="https://www.instagram.com/reel/…" value={reel} onChange={(e) => setReel(e.target.value)} /><Btn ghost disabled={!reel || p.reelUrls.length >= 6} onClick={() => { if (!REEL_RE.test(reel.trim())) return toast('El enlace debe ser de un reel o publicación de Instagram', false); setP({ ...p, reelUrls: [...p.reelUrls, reel.trim()] }); setReel(''); }}><Plus size={15} />Agregar</Btn></div>
      <p className="text-[11px] text-gray-500">El reel se muestra con el reproductor de Instagram: al verlo, Instagram puede cargar sus propios contenidos y cookies.</p></div>
    <div className="space-y-2"><div className="text-sm font-medium text-gray-900 dark:text-white">Reseñas</div>
      <Field label="ID de lugar de Google (opcional, para mostrar tus reseñas de Google en vivo)"><input className={inputCls} maxLength={200} placeholder="ChIJ…" value={p.googlePlaceId} onChange={set('googlePlaceId')} /></Field>
      <p className="text-[11px] text-gray-500">Requiere que el administrador de la plataforma configure la clave de Google Places. Los términos de Google no permiten guardar sus reseñas, por eso se consultan en cada visita. Si no, se muestran las que cargues acá.</p>
      {p.reviews.map((r, i) => <div key={i} className="flex items-start justify-between gap-2 rounded-lg border border-gray-200 p-2 text-sm dark:border-gray-700"><div className="min-w-0"><b>{r.author}</b> · {'★'.repeat(r.rating)}<div className="break-words text-xs text-gray-600 dark:text-gray-300">{r.text}</div></div><button aria-label="Quitar reseña" className="text-red-600 dark:text-red-400" onClick={() => setP({ ...p, reviews: p.reviews.filter((_, k) => k !== i) })}><Trash2 size={14} /></button></div>)}
      {p.reviews.length < 10 && <div className="grid gap-2 sm:grid-cols-[1fr_6rem]"><input className={inputCls} maxLength={80} placeholder="Nombre de quien opinó" value={rv.author} onChange={(e) => setRv({ ...rv, author: e.target.value })} /><select aria-label="Estrellas" className={inputCls} value={rv.rating} onChange={(e) => setRv({ ...rv, rating: +e.target.value })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}</select>
        <textarea className={inputCls + ' sm:col-span-2'} rows={2} maxLength={500} placeholder="Texto de la reseña" value={rv.text} onChange={(e) => setRv({ ...rv, text: e.target.value })} /><Btn ghost size="sm" className="sm:col-span-2 sm:w-fit" disabled={!rv.author.trim() || !rv.text.trim()} onClick={() => { setP({ ...p, reviews: [...p.reviews, { ...rv }] }); setRv({ author: '', rating: 5, text: '' }); }}><Plus size={15} />Agregar reseña</Btn></div>}</div>
    <Btn disabled={busy} onClick={save}>Guardar perfil público</Btn></Card>);
}
