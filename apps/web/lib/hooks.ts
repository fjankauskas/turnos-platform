import { useCallback, useEffect, useState } from 'react';
export type Call = <T = any>(path: string, init?: RequestInit) => Promise<T>;
export function useList<T = any>(call: Call, path: string) {
  const [data, setData] = useState<T[]>([]); const [loading, setLoading] = useState(true);
  const load = useCallback(() => call<T[]>(path).then(setData).catch(() => {}).finally(() => setLoading(false)), [call, path]);
  useEffect(() => { load(); }, [load]);
  return { data, load, loading };
}
export function download(blob: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); }
