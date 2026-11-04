import type { Call } from '@/lib/hooks';
export interface S { call: Call; org: any; go: (section: string, params?: any) => void; params?: any; toast: (m: string, ok?: boolean) => void; reloadOrg: () => void; tick: number }
export const waLink = (phone: string, text: string) => { const n = phone.replace(/\D/g, ''); return `https://wa.me/${n.startsWith('54') ? n : '549' + n.replace(/^0/, '')}?text=${encodeURIComponent(text)}`; };
