import { useEffect, useState } from 'react';
import { useAuth } from '../AuthContext';
import { api, errorMessage } from '../lib/api';
import { money } from '../lib/format';
import { Notice } from './ui';

type Revenue = {
  months: { month: string; orders: number; grossMinor: number; refundedMinor: number; netMinor: number }[];
  plans: { plan: string; orders: number; netMinor: number }[];
  days: { day: string; orders: number; netMinor: number }[];
};

const monthName = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
const dayName = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
/** India date, matching how the API groups payments. */
const indiaDay = (ms: number) => new Date(ms + 330 * 60_000).toISOString().slice(0, 10);

/** Net revenue (after refunds) by day, month and plan. Payment amounts include taxes. */
export function AdminRevenue({ refreshKey }: { refreshKey: number }) {
  const { token } = useAuth();
  const [data, setData] = useState<Revenue | null>(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try { const result = await api<Revenue>('/v1/manage/revenue', {}, (await token()) ?? undefined); if (alive) setData(result); }
      catch (e) { if (alive) setError(errorMessage(e)); }
    })();
    return () => { alive = false; };
  }, [token, refreshKey]);
  if (error) return <Notice tone="error">{error}</Notice>;
  if (!data) return <div className="panel text-muted"><span className="spinner" /> Loading revenue…</div>;

  // Last 30 India days, including days with no sales, so gaps are visible.
  const byDay = new Map(data.days.map((d) => [d.day, d]));
  const days = Array.from({ length: 30 }, (_, i) => indiaDay(Date.now() - (29 - i) * 86_400_000)).map((day) => byDay.get(day) ?? { day, orders: 0, netMinor: 0 });
  const max = Math.max(1, ...days.map((d) => d.netMinor));
  const total30 = days.reduce((sum, d) => sum + d.netMinor, 0);
  const orders30 = days.reduce((sum, d) => sum + d.orders, 0);
  const shown = days.find((d) => d.day === active);

  return (
    <section className="panel space-y-6" aria-labelledby="revenue-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="revenue-title" className="text-lg font-bold">Revenue</h2>
          <p className="text-sm text-muted">Net of refunds, taxes included, by India date.</p>
        </div>
        <div className="text-right"><p className="text-2xl font-extrabold">{money(total30)}</p><p className="text-sm text-muted">Last 30 days · {orders30} paid order{orders30 === 1 ? '' : 's'}</p></div>
      </div>

      <figure>
        <figcaption className="mb-2 flex items-center justify-between text-sm font-semibold text-muted">
          <span>Daily net revenue, last 30 days</span>
          <span className="font-normal text-ink" aria-live="polite">{shown ? `${dayName(shown.day)}: ${money(shown.netMinor)} · ${shown.orders} order${shown.orders === 1 ? '' : 's'}` : 'Tap or hover a day'}</span>
        </figcaption>
        <div className="flex h-36 items-end gap-[2px] border-b border-line" role="list" aria-label="Daily net revenue">
          {days.map((d) => (
            <button key={d.day} type="button" role="listitem" aria-label={`${dayName(d.day)}: ${money(d.netMinor)}, ${d.orders} orders`}
              className="group flex h-full min-w-0 flex-1 items-end focus:outline-none" onMouseEnter={() => setActive(d.day)} onFocus={() => setActive(d.day)} onClick={() => setActive(d.day)} onMouseLeave={() => setActive(null)}>
              <span className={`block w-full rounded-t-[4px] ${d.netMinor ? 'bg-brand' : 'bg-line'} ${active === d.day ? 'opacity-100 ring-2 ring-ink ring-offset-1' : 'opacity-90 group-hover:opacity-100'}`}
                style={{ height: d.netMinor ? `${Math.max(4, (d.netMinor / max) * 100)}%` : '2px' }} />
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-subtle"><span>{dayName(days[0]!.day)}</span><span>Today</span></div>
      </figure>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-muted">By month</h3>
          {data.months.length ? (
            <div className="table-scroll mt-2"><table className="data-table"><thead><tr><th>Month</th><th>Orders</th><th>Gross</th><th>Refunded</th><th>Net</th></tr></thead>
              <tbody>{data.months.map((m) => <tr key={m.month}><td className="whitespace-nowrap font-semibold">{monthName(m.month)}</td><td>{m.orders}</td><td>{money(m.grossMinor)}</td><td>{m.refundedMinor ? money(m.refundedMinor) : '—'}</td><td className="font-bold">{money(m.netMinor)}</td></tr>)}</tbody>
            </table></div>
          ) : <p className="mt-2 text-sm text-muted">No paid orders yet.</p>}
        </div>
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider text-muted">By plan (all time)</h3>
          {data.plans.length ? (
            <ul className="mt-2 divide-y divide-line rounded-2xl border border-line">{data.plans.map((p) => (
              <li key={p.plan} className="flex items-center justify-between gap-3 px-4 py-3 text-sm"><span className="font-semibold">{p.plan}</span><span className="text-muted">{p.orders} order{p.orders === 1 ? '' : 's'} · <strong className="text-ink">{money(p.netMinor)}</strong></span></li>
            ))}</ul>
          ) : <p className="mt-2 text-sm text-muted">No paid orders yet.</p>}
        </div>
      </div>
    </section>
  );
}
