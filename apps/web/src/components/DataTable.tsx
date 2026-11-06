import { Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { EmptyState, Pagination } from './ui';

export type Column<T> = { label: string; value: (row: T) => string; render?: (row: T) => ReactNode; className?: string };

const PAGE_SIZE = 15;

/** Server mode: the API already searched, filtered and paged; the table only shows that page. */
export type ServerPaging = {
  total: number; page: number; pageSize: number; loading?: boolean;
  query: string; onQuery: (value: string) => void; onPage: (page: number) => void;
  status?: string; statuses?: string[]; onStatus?: (value: string) => void;
};

/** Search, status filter and pagination: in the browser over loaded rows, or by the server when `server` is set. */
export function DataTable<T>({ rows, columns, rowKey, label, statusColumn, server, toolbar }: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  label: string;
  statusColumn?: string;
  server?: ServerPaging;
  toolbar?: ReactNode;
}) {
  const [localQuery, setLocalQuery] = useState('');
  const [localStatus, setLocalStatus] = useState('');
  const [localPage, setLocalPage] = useState(1);
  const query = server ? server.query : localQuery;
  const status = server ? server.status ?? '' : localStatus;
  const setQuery = (value: string) => { if (server) server.onQuery(value); else setLocalQuery(value); };
  const setStatus = (value: string) => { if (server) server.onStatus?.(value); else setLocalStatus(value); };
  const setPage = (value: number) => { if (server) server.onPage(value); else setLocalPage(value); };
  const statusCol = columns.find((column) => column.label === statusColumn);
  const localStatuses = useMemo(() => (statusCol ? [...new Set(rows.map(statusCol.value))].filter(Boolean).sort() : []), [rows, statusCol]);
  const statuses = server ? server.statuses ?? [] : localStatuses;
  const filtered = server ? rows : rows.filter((row) => {
    const text = query.trim().toLowerCase();
    return (!text || columns.some((column) => column.value(row).toLowerCase().includes(text))) && (!status || statusCol?.value(row) === status);
  });
  const pageSize = server ? server.pageSize : PAGE_SIZE;
  const total = server ? server.total : filtered.length;
  const current = server ? server.page : Math.min(localPage, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const visible = server ? filtered : filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <label className="field-icon flex-1">
          <span className="sr-only">Search {label}</span>
          <Search aria-hidden="true" />
          <input className="field" placeholder={`Search ${label.toLowerCase()}`} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
        </label>
        {(server ? statuses.length > 0 : statuses.length > 1) && (
          <label className="sm:w-52">
            <span className="sr-only">Filter by status</span>
            <select className="field" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              {statuses.map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ').toLowerCase()}</option>)}
            </select>
          </label>
        )}
        {toolbar}
      </div>
      {server?.loading && !rows.length ? <div className="rounded-2xl border border-line bg-white p-8 text-center text-muted"><span className="spinner" /> Loading…</div> : filtered.length ? (
        <>
          {/* Phones: one card per record, so nothing hides off the right edge. */}
          <ul className="space-y-3 md:hidden">
            {visible.map((row) => {
              const [first, ...rest] = columns;
              return (
                <li key={rowKey(row)} className="data-card rounded-2xl border border-line bg-white p-4">
                  <div>{first!.render ? first!.render(row) : <strong>{first!.value(row)}</strong>}</div>
                  <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 border-t border-line pt-3 text-sm">
                    {rest.map((column) => column.value(row) || column.render ? (
                      <div key={column.label} className="contents">
                        <dt className="font-semibold text-muted">{column.label}</dt>
                        <dd className="min-w-0 break-words">{column.render ? column.render(row) : column.value(row)}</dd>
                      </div>
                    ) : null)}
                  </dl>
                </li>
              );
            })}
          </ul>
          <div className="table-scroll hidden md:block">
            <table className="data-table">
              <thead><tr>{columns.map((column) => <th key={column.label} scope="col">{column.label}</th>)}</tr></thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={rowKey(row)}>{columns.map((column) => <td key={column.label} className={column.className}>{column.render ? column.render(row) : column.value(row)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-line bg-white">
          <EmptyState title={(server ? query || status : rows.length) ? 'No matching records' : 'Nothing here yet'}>{(server ? query || status : rows.length) ? 'Try a different search or status.' : 'Records will appear here as people use Vilha.'}</EmptyState>
        </div>
      )}
      <Pagination page={current} total={total} pageSize={pageSize} onPage={setPage} />
    </div>
  );
}
