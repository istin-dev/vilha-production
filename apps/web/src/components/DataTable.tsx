import { Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { EmptyState, Pagination } from './ui';

export type Column<T> = { label: string; value: (row: T) => string; render?: (row: T) => ReactNode; className?: string };

const PAGE_SIZE = 15;

/** Client-side search, status filter and pagination over records already returned by the API. */
export function DataTable<T>({ rows, columns, rowKey, label, statusColumn }: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  label: string;
  statusColumn?: string;
}) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const statusCol = columns.find((column) => column.label === statusColumn);
  const statuses = useMemo(() => (statusCol ? [...new Set(rows.map(statusCol.value))].filter(Boolean).sort() : []), [rows, statusCol]);
  const filtered = rows.filter((row) => {
    const text = query.trim().toLowerCase();
    return (!text || columns.some((column) => column.value(row).toLowerCase().includes(text))) && (!status || statusCol?.value(row) === status);
  });
  const current = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <label className="field-icon flex-1">
          <span className="sr-only">Search {label}</span>
          <Search aria-hidden="true" />
          <input className="field" placeholder={`Search ${label.toLowerCase()}`} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} />
        </label>
        {statuses.length > 1 && (
          <label className="sm:w-52">
            <span className="sr-only">Filter by status</span>
            <select className="field" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              {statuses.map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ').toLowerCase()}</option>)}
            </select>
          </label>
        )}
      </div>
      {filtered.length ? (
        <>
          {/* Phones: one card per record, so nothing hides off the right edge. */}
          <ul className="space-y-3 md:hidden">
            {filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((row) => {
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
                {filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map((row) => (
                  <tr key={rowKey(row)}>{columns.map((column) => <td key={column.label} className={column.className}>{column.render ? column.render(row) : column.value(row)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-line bg-white">
          <EmptyState title={rows.length ? 'No matching records' : 'Nothing here yet'}>{rows.length ? 'Try a different search or status.' : 'Records will appear here as people use Vilha.'}</EmptyState>
        </div>
      )}
      <Pagination page={current} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
