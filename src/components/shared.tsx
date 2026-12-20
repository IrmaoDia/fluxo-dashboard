'use client'
import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Entity, Expense, State, find } from '@/lib/domain'
import { Filter } from '@/lib/finance'
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowDownUp,
  ArrowDown,
  ArrowUp,
  Inbox,
  Download,
  ChevronDown,
} from 'lucide-react'
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  SortingState,
  flexRender,
} from '@tanstack/react-table'
import { toast } from 'sonner'
export type Modal = {
  type:
    | Entity
    | 'manager'
    | 'portfolio'
    | 'expense'
    | 'filter'
    | 'search'
    | 'history'
    | 'detail'
    | 'import'
    | 'copy'
    | 'merge'
    | 'setup'
    | 'batch'
    | 'deleteSync'
    | 'rulesTest'
    | 'list'
  id?: string
  key?: Entity
  title?: string
  rows?: Expense[]
  done?: (id: string) => void
}
export type Ctx = {
  s: State
  f: Filter
  filter: (f: Filter) => void
  period: string
  setPeriod: (p: string) => void
  open: (m: Modal) => void
  close: () => void
  busy: boolean
  save: (data: object, close?: boolean) => Promise<any>
  fmt: (value: number, currency?: string) => string
  date: (v: string) => string
  time: (v: string) => string
}
export const Context = createContext<Ctx>(null!)
export const usePanel = () => useContext(Context)
export async function api(data?: object, v?: string) {
  const res = await fetch(
    '/api/admin' + (v ? '?v=' + v : ''),
    data
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : { cache: 'no-store' },
  )
  if (res.status === 204) return null
  const value = await res.json().catch(() => null)
  if (res.status === 401 || (res.status === 403 && value?.error)) window.location.reload()
  if (!res.ok) throw Error(value?.error || 'Acesso indisponível. Verifique o servidor.')
  return value
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export async function exportData(rows: Record<string, unknown>[], name: string, excel = false) {
  if (!rows.length) return toast.info('Sem registros para exportar.')
  try {
    if (excel) {
      const write = (await import('write-excel-file/browser')).default
      await write([
        Object.keys(rows[0]),
        ...rows.map((r) => Object.values(r).map((v) => (typeof v === 'number' ? v : String(v ?? '')))),
      ]).toFile(name + '.xlsx')
    } else {
      const papa = await import('papaparse')
      download(
        new Blob(['\ufeff' + papa.unparse(rows, { delimiter: ';', escapeFormulae: true })], {
          type: 'text/csv;charset=utf-8',
        }),
        name + '.csv',
      )
    }
  } catch {
    toast.error('Falha ao exportar os dados.')
  }
}
export function Export({
  getRows,
  name = 'investimentos',
}: {
  getRows: () => Record<string, unknown>[]
  name?: string
}) {
  return (
    <label className="btn selectWrap" title="Exportar">
      <Download size={16} />
      Exportar
      <ChevronDown size={13} />
      <select
        aria-label="Exportar"
        value=""
        onChange={(e) => exportData(getRows(), name, e.target.value === 'xlsx')}
      >
        <option value="" disabled>
          Formato
        </option>
        <option value="csv">CSV</option>
        <option value="xlsx">Excel</option>
      </select>
    </label>
  )
}
export function Choice({
  value,
  onChange,
  items,
  icon,
  label,
}: {
  value: string
  onChange: (v: string) => void
  items: string[]
  icon?: ReactNode
  label?: string
}) {
  return (
    <label className="btn selectWrap">
      {icon}
      {value}
      <ChevronDown size={14} />
      <select aria-label={label || value} value={value} onChange={(e) => onChange(e.target.value)}>
        {items.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  )
}
export function Pill({ color, children }: { color?: string; children: ReactNode }) {
  return (
    <span className="pill">
      {color && <i style={{ background: color }} />}
      {children}
    </span>
  )
}
export type Col<T> = [string, (r: T) => string | number, ((r: T) => ReactNode)?, string?]
export function Table<T>({
  rows,
  cols: original,
  title,
  tools,
  empty = 'Nenhum registro encontrado',
  limit,
  search = true,
  exp = true,
  responsiveRows = true,
  customizeColumns = true,
}: {
  rows: T[]
  cols: Col<T>[]
  title: string
  tools?: ReactNode
  empty?: string
  limit?: number
  search?: boolean
  exp?: boolean
  responsiveRows?: boolean
  customizeColumns?: boolean
}) {
  const { s } = usePanel()
  const columnKey =
    'fluxo:cols:' + (s.manager?.id || 'admin') + ':' + original.map((c) => c[0]).join('|')
  const [hidden, hide] = useState<string[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(columnKey) || '[]')
      return Array.isArray(value) ? value : []
    } catch {
      return []
    }
  })
  useEffect(() => {
    if (customizeColumns) localStorage.setItem(columnKey, JSON.stringify(hidden))
  }, [hidden, columnKey, customizeColumns])
  const cols = customizeColumns ? original.filter((c) => !hidden.includes(c[0])) : original
  const [query, setQuery] = useState(''),
    [sorting, setSorting] = useState<SortingState>([])
  const columns = cols.map(([header, accessorFn, render], i) => ({
    id: String(i),
    header,
    accessorFn,
    cell: ({ row }: { row: { original: T } }) =>
      render ? render(row.original) : accessorFn(row.original),
    enableSorting: !!header && header !== 'Ações',
  }))
  const needle = query.toLowerCase()
  const data = needle
    ? rows.filter((r) => cols.some((c) => String(c[1](r)).toLowerCase().includes(needle)))
    : rows
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
    initialState: { pagination: { pageIndex: 0, pageSize: limit || s.settings.page_size } },
  })
  const size = table.getPageCount(),
    page = table.getState().pagination.pageIndex
  useEffect(() => {
    if (page >= size && page > 0) table.setPageIndex(Math.max(0, size - 1))
  }, [page, size, table])
  const [printing, setPrinting] = useState(false)
  const multiplePages = size > 1
  useEffect(() => {
    if (!multiplePages) return
    // A tabela completa só precisa existir quando o navegador captura a impressão.
    const before = () => flushSync(() => setPrinting(true))
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [multiplePages])
  const exportCols = cols.filter((c) => c[0] && c[0] !== 'Ações')
  const output = () =>
    table
      .getSortedRowModel()
      .rows.map((r) => Object.fromEntries(exportCols.map((c) => [c[0], c[1](r.original)])))
  return (
    <section className={responsiveRows ? 'card tableCard responsiveRows' : 'card tableCard'}>
      <div className="heading">
        <h2>{title}</h2>
        <div className="tools">
          {search && (
            <label className="search">
              <Search />
              <input
                placeholder="Pesquisar"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  table.setPageIndex(0)
                }}
              />
            </label>
          )}
          {tools}
          {customizeColumns && original.length > 4 && (
            <details className="more">
              <summary className="btn">Colunas</summary>
              <div className="card stack">
                {original
                  .slice(1)
                  .filter((c) => c[0] && c[0] !== 'Ações')
                  .map(([name]) => (
                    <label key={name} className="check">
                      <input
                        type="checkbox"
                        checked={!hidden.includes(name)}
                        onChange={(e) => {
                          setSorting([])
                          hide(e.target.checked ? hidden.filter((v) => v !== name) : [...hidden, name])
                        }}
                      />
                      {name}
                    </label>
                  ))}
              </div>
            </details>
          )}
          {responsiveRows && (
            <label className="btn selectWrap rowSort">
              Ordenar
              <ArrowDownUp />
              <select
                aria-label="Ordenar por"
                value={sorting.length ? sorting[0].id + (sorting[0].desc ? '-desc' : '-asc') : ''}
                onChange={(e) => {
                  const [id, direction] = e.target.value.split('-')
                  setSorting(id ? [{ id, desc: direction === 'desc' }] : [])
                }}
              >
                <option value="">Ordem padrão</option>
                {table
                  .getAllLeafColumns()
                  .filter((c) => c.getCanSort())
                  .map((c) => (
                    <optgroup key={c.id} label={String(c.columnDef.header)}>
                      <option value={c.id + '-asc'}>{String(c.columnDef.header)} ↑</option>
                      <option value={c.id + '-desc'}>{String(c.columnDef.header)} ↓</option>
                    </optgroup>
                  ))}
              </select>
            </label>
          )}
          {exp && <Export getRows={output} />}
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead>
            {table.getHeaderGroups().map((g) => (
              <tr key={g.id}>
                {g.headers.map((h, i) => {
                  const Sort =
                    h.column.getIsSorted() === 'asc'
                      ? ArrowUp
                      : h.column.getIsSorted()
                        ? ArrowDown
                        : ArrowDownUp
                  return (
                    <th key={h.id} className={cols[i][3]}>
                      {h.column.getCanSort() ? (
                        <button onClick={h.column.getToggleSortingHandler()}>
                          {h.column.columnDef.header as string}
                          <Sort size={12} />
                        </button>
                      ) : (
                        (h.column.columnDef.header as string)
                      )}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((r) => (
              <tr key={r.id}>
                {r.getVisibleCells().map((c, i) => (
                  <td
                    key={c.id}
                    className={cols[i][3]}
                    data-label={responsiveRows ? cols[i][0] : undefined}
                  >
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {printing && multiplePages && (
        <table className="printRows">
          <thead>
            <tr>
              {exportCols.map((c) => (
                <th key={c[0]}>{c[0]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {output().map((r, i) => (
              <tr key={i}>
                {Object.values(r).map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!data.length && (
        <div className="emptyRow">
          <Inbox size={24} />
          {empty}
        </div>
      )}
      {(size > 1 || page > 0) && (
        <div className="pagination">
          {data.length} registros
          <button disabled={!page} onClick={() => table.previousPage()}>
            <ChevronLeft />
          </button>
          {page + 1} de {size}
          <button onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  )
}
export function accountName(s: State, id: string) {
  return find(s.accounts, id)?.name || '—'
}
export function platformName(s: State, id: string) {
  return find(s.platforms, find(s.accounts, id)?.platform_id)?.name || '—'
}
export function categoryName(s: State, id: string) {
  return find(s.categories, id)?.name || '—'
}
export function Category({ id }: { id: string }) {
  const { s } = usePanel(),
    c = find(s.categories, id)
  return <Pill color={c?.color}>{c?.name}</Pill>
}
