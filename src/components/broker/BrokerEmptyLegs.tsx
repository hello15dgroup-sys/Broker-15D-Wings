import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CalendarClock, Copy, ExternalLink, Loader2, Plane, RefreshCw, Search, ShieldCheck, Users } from 'lucide-react';

type PublishedEmptyLeg = {
  public_reference: string;
  departure_icao: string;
  arrival_icao: string;
  departure_window_start: string;
  departure_window_end: string;
  aircraft_type: string;
  available_seats: number;
  customer_amount: number;
  currency_code: string;
  expires_at: string;
  public_description?: string | null;
  status: string;
  public_url?: string | null;
};
const API_URL = (import.meta as any).env.VITE_MTLEG_PUBLIC_API_URL || 'https://operator.15dwings.com.ng/api/public/empty-legs';
const formatDate = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const formatMoney = (currency: string, value: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(value) || 0);

export default function BrokerEmptyLegs() {
  const [items, setItems] = useState<PublishedEmptyLeg[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch(API_URL, { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' } });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || 'Published empty legs could not be loaded.');
      setItems(Array.isArray(payload.items) ? payload.items : []);
      setUpdatedAt(payload.updated_at || new Date().toISOString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Published empty legs could not be loaded.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const visible = useMemo(() => items.filter(item => {
    const needle = query.trim().toLowerCase();
    return !needle || [item.departure_icao, item.arrival_icao, item.aircraft_type, item.public_reference].some(value => String(value || '').toLowerCase().includes(needle));
  }), [items, query]);
  async function copyLink(item: PublishedEmptyLeg) {
    const url = item.public_url || '';
    if (!url) { setError('This listing has no canonical public URL. Check the MTLEG_PUBLIC_URL Worker configuration.'); return; }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(item.public_reference);
      window.setTimeout(() => setCopied(current => current === item.public_reference ? '' : current), 2200);
    } catch { setError('The link could not be copied on this device. Open the listing and copy its address.'); }
  }
  return <div className="mx-auto w-full max-w-6xl space-y-6">
    <section className="overflow-hidden rounded-3xl border border-purple-100 bg-white shadow-sm">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#21133e] via-[#34205c] to-[#172b52] p-6 text-white sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-2 -top-10 h-44 w-44 rounded-full border border-white/10" />
        <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.22em] text-purple-200"><Plane size={14}/> 15D WINGS™ · BROKER DESK</div>
            <h2 className="mt-3 font-sync text-xl font-normal uppercase tracking-wide sm:text-2xl">Published Empty Legs</h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-purple-100/85">Browse opportunities that have passed operator confirmation, ICC verification and commercial approval. Open a public listing or share its link with your client.</p>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
            <ShieldCheck size={17} className="text-emerald-300"/>
            <div><div className="text-lg font-semibold tabular-nums">{items.length}</div><div className="text-[9px] uppercase tracking-wider text-purple-100">Published listings</div></div>
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-3 border-t border-slate-100 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="relative min-w-0 flex-1 sm:max-w-md"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search route, aircraft or reference" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-purple-400 focus:bg-white"/></div>
        <div className="flex items-center justify-between gap-3"><span className="text-[10px] text-slate-400">{updatedAt ? `Updated ${formatDate(updatedAt)}` : 'Live published inventory'}</span><button onClick={()=>void load()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-purple-200 px-3 py-2.5 text-xs font-semibold text-purple-800 transition hover:bg-purple-50 disabled:opacity-50"><RefreshCw size={14} className={loading?'animate-spin':''}/> Refresh</button></div>
      </div>
    </section>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">{error}</div>}
    {loading && items.length === 0 ? <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500"><Loader2 size={18} className="animate-spin"/> Loading published opportunities…</div>
      : visible.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center"><Plane size={28} className="mx-auto text-purple-300"/><h3 className="mt-3 text-sm font-semibold text-slate-800">{items.length ? 'No matching opportunities' : 'No published empty legs right now'}</h3><p className="mx-auto mt-2 max-w-md text-xs leading-5 text-slate-500">{items.length ? 'Try another route, aircraft or reference.' : 'Only system-published opportunities appear here. Check again later or refresh the list.'}</p></div>
      : <div className="grid gap-4 lg:grid-cols-2">{visible.map(item=><article key={item.public_reference} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-purple-200 hover:shadow-md">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3"><span className="text-[9px] font-semibold uppercase tracking-[.18em] text-purple-700">system validated and published · {item.public_reference}</span><span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[9px] font-semibold text-emerald-700"><ShieldCheck size={11}/> Verified for publication</span></div>
        <div className="p-5">
          <div className="flex items-center gap-3"><div className="min-w-0 flex-1"><div className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl"><span>{item.departure_icao}</span><span className="text-purple-500">→</span><span>{item.arrival_icao}</span></div><div className="mt-1 text-xs text-slate-500">{item.aircraft_type}</div></div><div className="text-right"><div className="text-[9px] uppercase tracking-wider text-slate-400">Customer price</div><div className="mt-1 text-lg font-semibold text-slate-900">{formatMoney(item.currency_code, item.customer_amount)}</div></div></div>
          <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3"><div><div className="flex items-center gap-1.5 text-[9px] uppercase tracking-wider text-slate-400"><CalendarClock size={12}/> Departure window</div><div className="mt-1.5 text-xs font-medium text-slate-800">{formatDate(item.departure_window_start)}</div><div className="mt-1 text-[10px] text-slate-500">Until {formatDate(item.departure_window_end)}</div></div><div><div className="flex items-center gap-1.5 text-[9px] uppercase tracking-wider text-slate-400"><Users size={12}/> Seats available</div><div className="mt-1.5 text-lg font-semibold text-slate-900">{item.available_seats}</div><div className="mt-1 text-[10px] text-slate-500">Request before {formatDate(item.expires_at)}</div></div></div>
          {item.public_description && <p className="mt-3 text-xs leading-5 text-slate-600">{item.public_description}</p>}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row"><a href={item.public_url || '#'} target="_blank" rel="noreferrer" onClick={event=>{if(!item.public_url) event.preventDefault();}} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-purple-700 px-4 py-3 text-xs font-semibold text-white transition hover:bg-purple-800"><ExternalLink size={14}/> Open public listing <ArrowUpRight size={13}/></a><button onClick={()=>void copyLink(item)} disabled={!item.public_url} className="inline-flex items-center justify-center gap-2 rounded-xl border border-purple-200 px-4 py-3 text-xs font-semibold text-purple-800 transition hover:bg-purple-50 disabled:opacity-40"><Copy size={14}/>{copied===item.public_reference?'Copied':'Copy client link'}</button></div>
        </div>
      </article>)}</div>}
    <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs leading-5 text-amber-950"><strong>Important:</strong> A published empty leg is an opportunity to express interest, not a confirmed booking. Do not promise availability or collect payment on this page. The operator must reconfirm the movement and issue a formal customer offer through the 15D workflow before payment verification and mission activation.</div>
  </div>;
}
