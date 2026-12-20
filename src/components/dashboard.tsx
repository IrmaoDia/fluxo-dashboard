'use client'
import Link from './panel-link'
import { Fragment, useState } from 'react'
import {
  Wallet,
  ShoppingBag,
  Flame,
  Layers3,
  ArrowUpRight,
  Pencil,
  ChartNoAxesCombined,
  Plug,
  Eye,
  Info,
  ArrowRight,
} from 'lucide-react'
import {
  Area,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  ComposedChart,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  AreaChart,
} from 'recharts'
import { Expense, find, origins } from '@/lib/domain'
import {
  active,
  pace,
  today,
  sum,
  filterRows,
  percent,
  variation,
  previous,
  Range,
  shift,
  month,
  groupName,
  report,
} from '@/lib/finance'
import { brand } from '@/config/brand'
import { Choice, Table, usePanel, Category, accountName, platformName, type Col } from './shared'
import { ManagerName } from './team'
export function Dashboard() {
  const { s, f, fmt, open, filter, date } = usePanel()
  const activeRows = s.expenses.filter(active)
  const rows = filterRows(s, activeRows, f),
    prev = filterRows(s, activeRows, { ...f, ...previous(f) })
  const total = sum(rows)
  const roles = new Map(s.categories.map((c) => [c.id, c.role]))
  const role = (x: Expense) => roles.get(x.category_id)
  const pending = rows.filter((x) => role(x) === 'pending')
  const trend = pace(f, rows, today(s.settings.timezone))
  const match = (x: Expense, i: number) =>
    !i ||
    (i === 1
      ? role(x) === 'sales'
      : i === 2
        ? role(x) === 'warm'
        : !['sales', 'warm'].includes(role(x) || ''))
  const icons = [Wallet, ShoppingBag, Flame, Layers3]
  const byAccount = new Map(s.accounts.map((a) => [a.id, a]))
  const grouped = new Map<string | null, Expense[]>()
  for (const row of rows) {
    const id = s.manager ? row.account_id : (byAccount.get(row.account_id)?.manager_id ?? null)
    const items = grouped.get(id)
    if (items) items.push(row)
    else grouped.set(id, [row])
  }
  const groups = s.manager
    ? s.accounts.map((account) => ({
        account,
        member: undefined,
        name: account.name,
        items: grouped.get(account.id) ?? [],
      }))
    : [...s.members.filter((m) => m.kind === 'gestor'), undefined]
        .filter((m) => !f.manager_id?.length || f.manager_id.includes(m?.id || 'unassigned'))
        .map((member) => ({
          account: undefined,
          member,
          name: member?.name || 'Sem gestor',
          items: grouped.get(member?.id ?? null) ?? [],
        }))
  const investments = groups
    .map(({ account, member, name, items }) => {
      return {
        account,
        member,
        name,
        items,
        sales: sum(items.filter((x) => match(x, 1))),
        warm: sum(items.filter((x) => match(x, 2))),
        other: sum(items.filter((x) => match(x, 3))),
        total: sum(items),
      }
    })
    .filter((a) => a.items.length || a.member)
    .sort((a, b) => Number(!a.member) - Number(!b.member) || b.total - a.total)
  type Investment = (typeof investments)[number]
  const accountMetrics: Col<Investment>[] = [
    [
      'Média/dia',
      (a) => (trend ? Math.round(a.total / trend.elapsed) / 100 : '—'),
      (a) => (trend ? fmt(Math.round(a.total / trend.elapsed)) : '—'),
    ],
    ['Contas com gasto', (a) => new Set(a.items.map((x) => x.account_id)).size],
  ]
  const names = ['Indicadores', 'Gráficos', 'Plataformas e ranking', 'Últimos lançamentos']
  const storage = 'fluxo:layout:' + (s.manager?.id || 'admin')
  const [layout, setLayout] = useState(() => {
    const defaults = names.map((name) => ({ name, visible: true }))
    try {
      const saved = JSON.parse(localStorage.getItem(storage) || 'null')
      if (
        Array.isArray(saved) &&
        saved.length === names.length &&
        names.every((n) => saved.some((x) => x.name === n && typeof x.visible === 'boolean'))
      )
        return saved as typeof defaults
    } catch {}
    return defaults
  })
  function update(i: number, move: number) {
    const next = [...layout]
    if (move) next.splice(i + move, 0, ...next.splice(i, 1))
    else next[i] = { ...next[i], visible: !next[i].visible }
    setLayout(next)
    localStorage.setItem(storage, JSON.stringify(next))
  }
  const sections = [
    <>
      <div className="stats">
        {['Investimento total', 'Campanhas de vendas', 'Aquecimento', 'Outros gastos'].map(
          (title, i) => {
            const Icon = icons[i],
              items = rows.filter((x) => match(x, i)),
              value = sum(items),
              old = sum(prev.filter((x) => match(x, i)))
            const points = report(
              s,
              items,
              items.some((x) => x.granularity === 'monthly_snapshot') ? 'Mensal' : 'Histórico',
            ).map((x) => ({ v: x.amount_minor }))
            return (
              <button
                key={title}
                className={'card stat stat' + i}
                onClick={() => open({ type: 'list', rows: items, title })}
                title={
                  i === 3
                    ? 'Pendentes de classificação: ' +
                      fmt(sum(items.filter((x) => role(x) === 'pending')))
                    : 'Ver lançamentos de ' + title
                }
              >
                {!i && (
                  <svg className="waves" viewBox="0 0 300 150" preserveAspectRatio="none" aria-hidden>
                    {Array.from({ length: 26 }, (_, n) => (
                      <path
                        key={n}
                        d={`M ${20 + n * 3} 171 Q 180 ${145 - n * 3} 212 ${101 - n * 2} T 324 ${21 + n * 3}`}
                        fill="none"
                        stroke="white"
                        strokeWidth=".65"
                      />
                    ))}
                  </svg>
                )}
                <div className="statTitle">
                  <span>
                    <Icon />
                  </span>
                  {title}
                  <ArrowUpRight />
                </div>
                <div className="value">
                  <strong>{fmt(value)}</strong>
                  {!!i && <small>{percent(value, total)}</small>}
                </div>
                <div className="statFoot">
                  <span>{variation(value, old)}</span>vs. período anterior
                  {points.length > 1 && (
                    <div className="spark">
                      <AreaChart width={62} height={26} data={points}>
                        <Area
                          dataKey="v"
                          type="monotone"
                          stroke={i ? brand.palette[i - 1] : '#fff'}
                          fill="none"
                          strokeWidth={1.8}
                        />
                      </AreaChart>
                    </div>
                  )}
                </div>
              </button>
            )
          },
        )}
      </div>
      {(trend || pending.length > 0) && (
        <div className="row insights card">
          {trend && (
            <div>
              <small>
                Média diária · {trend.elapsed} {trend.elapsed === 1 ? 'dia' : 'dias'}
              </small>
              <strong>{fmt(trend.daily)}</strong>
            </div>
          )}
          {trend?.projected != null && (
            <div title="Média por dia corrido multiplicada pelos dias do mês, incluindo hoje no cálculo da média.">
              <small>Projeção do mês pela média diária</small>
              <strong>{fmt(trend.projected)}</strong>
            </div>
          )}
          {!!pending.length && (
            <button
              className="btn review"
              onClick={() => open({ type: 'list', title: 'Pendentes de classificação', rows: pending })}
            >
              {pending.length} a classificar · {fmt(sum(pending))} <ArrowRight />
            </button>
          )}
        </div>
      )}
    </>,
    <div className="chartGrid">
      <Evolution rows={rows} prev={prev} />
      <Distribution rows={rows} />
    </div>,
    <div className="bottomGrid">
      <section className="card platforms">
        <h2>Investimento por plataforma</h2>
        {s.platforms
          .filter(
            (p) =>
              (!p.archived_at || rows.some((x) => byAccount.get(x.account_id)?.platform_id === p.id)) &&
              (!f.platform?.length || f.platform.includes(p.id)),
          )
          .map((p) => {
            const n = sum(rows.filter((x) => byAccount.get(x.account_id)?.platform_id === p.id))
            return (
              <button key={p.id} onClick={() => filter({ ...f, platform: [p.id] })}>
                <div>
                  <Logo code={p.code} />
                  {p.name}
                  <b>{fmt(n)}</b>
                  <small>{percent(n, total)}</small>
                </div>
                <div className="track">
                  <i
                    style={{
                      background: brand.platforms[p.code] || brand.accent,
                      width: percentCSS(n, total),
                    }}
                  />
                </div>
              </button>
            )
          })}
      </section>
      <Table
        title={s.manager ? 'Investimento por conta' : 'Investimento por gestor'}
        responsiveRows={!!s.manager}
        customizeColumns={!!s.manager}
        rows={investments}
        empty={s.manager ? 'Nenhum investimento por conta neste período.' : 'Nenhum gestor cadastrado.'}
        cols={[
          [
            s.manager ? 'Conta' : 'Gestor',
            (a) => a.name,
            (a) =>
              a.account ? (
                a.name
              ) : a.member ? (
                <Link href={'/gestores?id=' + a.member.id} title={a.name}>
                  <ManagerName member={a.member} showAvatar />
                </Link>
              ) : (
                <ManagerName />
              ),
          ],
          [
            'Plataforma',
            (a) => find(s.platforms, a.account?.platform_id ?? a.member?.platform_id)?.name || '—',
          ],
          ...(['sales', 'warm', 'other', 'total'] as const).map(
            (k, i) =>
              [
                ['Vendas', 'Aquecimento', 'Outros', 'Total'][i],
                (a: Investment) => a[k] / 100,
                (a: Investment) => fmt(a[k]),
                'num',
              ] as Col<Investment>,
          ),
          [
            'Part.',
            (a) => (total ? a.total / total : 0),
            (a) =>
              s.manager ? (
                <div>
                  {percent(a.total, total)}
                  <progress className="share" value={a.total} max={total || 1} />
                </div>
              ) : (
                percent(a.total, total)
              ),
          ],
          ...(s.manager ? accountMetrics : []),
          [
            'Ações',
            () => '',
            (a) => (
              <div className="row">
                <button
                  title="Ver detalhes"
                  onClick={() =>
                    open(
                      a.account
                        ? { type: 'detail', key: 'accounts', id: a.account.id }
                        : { type: 'list', title: a.name, rows: a.items },
                    )
                  }
                >
                  <Eye />
                </button>
                {a.member && (
                  <button
                    title="Vincular contas"
                    onClick={() => open({ type: 'manager', id: a.member?.id })}
                  >
                    <Pencil />
                  </button>
                )}
              </div>
            ),
            'stickyCell',
          ],
        ]}
      />
    </div>,
    <Table
      title="Últimos lançamentos"
      search={false}
      exp={false}
      rows={[...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)}
      tools={
        <Link className="textBtn" href="/lancamentos">
          Ver todos <ArrowRight />
        </Link>
      }
      cols={shortCols({ s, fmt, open, date }, !s.manager)}
    />,
  ]
  return (
    <>
      <details className="layoutMenu">
        <summary className="textBtn">Personalizar painel</summary>
        <div className="card block">
          {layout.map(({ name, visible }, i) => (
            <div className="between" key={name}>
              <label className="check">
                <input type="checkbox" checked={visible} onChange={() => update(i, 0)} />
                {name}
              </label>
              <div className="row">
                <button
                  className="btn"
                  aria-label={'Subir ' + name}
                  disabled={!i}
                  onClick={() => update(i, -1)}
                >
                  ↑
                </button>
                <button
                  className="btn"
                  aria-label={'Descer ' + name}
                  disabled={i === layout.length - 1}
                  onClick={() => update(i, 1)}
                >
                  ↓
                </button>
              </div>
            </div>
          ))}
        </div>
      </details>
      {layout
        .filter((x) => x.visible)
        .map((x) => (
          <Fragment key={x.name}>{sections[names.indexOf(x.name)]}</Fragment>
        ))}
    </>
  )
}
type Helpers = Pick<ReturnType<typeof usePanel>, 's' | 'fmt' | 'open' | 'date'>
export function shortCols(
  { s, date, fmt, open }: Helpers,
  manager = false,
): import('./shared').Col<Expense>[] {
  return [
    [
      'Data',
      (x) => x.date,
      (x) => (x.granularity === 'monthly_snapshot' ? x.date.slice(0, 7) : date(x.date)),
    ],
    ...(manager
      ? ([
          [
            'Gestor',
            (x) => find(s.members, find(s.accounts, x.account_id)?.manager_id)?.name || 'Sem gestor',
            (x) => <ManagerName member={find(s.members, find(s.accounts, x.account_id)?.manager_id)} />,
          ],
        ] as import('./shared').Col<Expense>[])
      : []),
    ['Conta', (x) => accountName(s, x.account_id)],
    ['Plataforma', (x) => platformName(s, x.account_id)],
    [
      'Categoria',
      (x) => find(s.categories, x.category_id)!.name,
      (x) => <Category id={x.category_id} />,
    ],
    ['Origem', (x) => origins[x.source]],
    ['Valor', (x) => x.amount_minor / 100, (x) => fmt(x.amount_minor, x.currency), 'num'],
    [
      'Ações',
      () => '',
      (x) => (
        <button title="Ver lançamento" onClick={() => open({ type: 'expense', id: x.id })}>
          <ArrowUpRight />
        </button>
      ),
    ],
  ]
}
function percentCSS(n: number, total: number) {
  return (total ? (n / total) * 100 : 0) + '%'
}
export function Logo({ code }: { code: string }) {
  return (
    <svg width="23" height="22" viewBox="0 0 24 24" aria-hidden>
      {code === 'meta_ads' ? (
        <path
          d="M12 12C9 7 8 6 6 6 2 6 -1 18 4 18S12 6 17 6C21 6 25 18 20 18 17 18 16 17 12 12"
          stroke="#0879ff"
          strokeWidth="2.8"
          fill="none"
        />
      ) : code === 'google_ads' ? (
        <g strokeWidth="7" strokeLinecap="round">
          <path stroke="#fbbc04" d="M5 19 12 6" />
          <path stroke="#4285f4" d="M12 6 19 19" />
          <circle cx="5" cy="19" r="3.5" fill="#34a853" />
        </g>
      ) : code === 'tiktok_ads' ? (
        ['#25f4ee', '#fe2c55', '#111'].map((c, i) => (
          <path
            key={c}
            transform={['translate(-1 -1)', 'translate(1 1)', ''][i]}
            d="M14 3v12a4.5 4.5 0 1 1-4.5-4.5M14 3q1 6 7 6"
            fill="none"
            stroke={c}
            strokeWidth="3.4"
          />
        ))
      ) : (
        <circle cx="12" cy="12" r="9" fill={brand.accent} />
      )}
    </svg>
  )
}
function bins(period: Range, unit: string, rows: Expense[]) {
  const dates: string[] = []
  const start = (d: string) =>
    unit === 'Mensal' ? month(d) : unit === 'Anual' ? d.slice(0, 4) + '-01-01' : d
  if (period.from < '1901-01-01' || period.to > '2198-12-31')
    return [...new Set(rows.map((x) => start(x.date)))].sort()
  for (
    let d = start(period.from);
    d <= period.to && dates.length < 400;
    d =
      unit === 'Mensal'
        ? month(d, 1)
        : unit === 'Anual'
          ? month(d, 12)
          : shift(d, unit === 'Semanal' ? 7 : 1)
  )
    dates.push(d)
  return dates
}
export function Evolution({
  rows,
  prev,
  compare,
  forced,
}: {
  rows: Expense[]
  prev: Expense[]
  compare?: Range
  forced?: string
}) {
  const { s, f, fmt } = usePanel()
  const [unit, setUnit] = useState(forced === 'Mensal' || forced === 'Anual' ? forced : 'Diário'),
    [group, setGroup] = useState('Total'),
    bar = s.settings.chart === 'Barras',
    [hidden, hide] = useState<string[]>([])
  const otherRange = compare || previous(f)
  const count =
    Math.max(
      Date.parse(f.to) - Date.parse(f.from),
      Date.parse(otherRange.to) - Date.parse(otherRange.from),
    ) / 86400000
  const units = ['Diário', 'Semanal', 'Mensal', 'Anual'].slice(
    count > 9000
      ? 3
      : count > 1800 || [...rows, ...prev].some((x) => x.granularity === 'monthly_snapshot')
        ? 2
        : count > 365
          ? 1
          : 0,
  )
  const u = units.includes(unit) ? unit : units[0],
    g = forced === 'Mensal' || forced === 'Anual' ? 'Total' : forced || group
  const days = bins(f, u, rows),
    prior = bins(compare || previous(f), u, prev)
  const names =
    g === 'Total' || !rows.length
      ? ['Período atual', 'Período anterior']
      : [...new Set(rows.map((x) => groupName(s, x, g)))]
  const get = (items: Expense[], ds: string[], i: number) =>
    items.filter((x) => x.date >= ds[i] && (!ds[i + 1] || x.date < ds[i + 1]))
  const data = Array.from({ length: Math.max(days.length, prior.length) }, (_, i) => {
    const d = days[i] || prior[i]
    const current = get(rows, days, i)
    return {
      date: d,
      label:
        u === 'Anual'
          ? d.slice(0, 4)
          : u === 'Mensal'
            ? d.slice(5, 7) + '/' + d.slice(2, 4)
            : d.slice(8, 10) + '/' + d.slice(5, 7),
      ...Object.fromEntries(
        names.map((name, j) => [
          'v' + j,
          g === 'Total' || !rows.length
            ? j
              ? prior[i]
                ? sum(get(prev, prior, i))
                : null
              : days[i]
                ? sum(current)
                : null
            : sum(current.filter((x) => groupName(s, x, g) === name)),
        ]),
      ),
    }
  })
  const empty = !rows.length && !prev.length
  const colors = ['var(--primary)', 'var(--chart-blue)', ...brand.palette.slice(1)]
  return (
    <section className="card chart">
      <div className="heading">
        <h2>Evolução dos investimentos</h2>
        <div className="tools">
          {!forced && (
            <Choice value={group} items={['Total', 'Categoria', 'Plataforma']} onChange={setGroup} />
          )}
          <Choice value={u} items={units} onChange={setUnit} />
        </div>
      </div>
      <div className="legend">
        {names.map((n, i) => (
          <button
            key={n}
            className={hidden.includes(n) ? 'muted' : ''}
            onClick={() => hide(hidden.includes(n) ? hidden.filter((x) => x !== n) : [...hidden, n])}
          >
            <i style={{ background: colors[i % colors.length] }} />
            {n}
          </button>
        ))}
      </div>
      <div className="plot">
        {empty ? (
          <>
            <div className="gridLines">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} />
              ))}
            </div>
            <div className="emptyChart">
              <span>
                <ChartNoAxesCombined />
              </span>
              <b>Sem investimentos neste período</b>
              <p>Registre um gasto ou conecte o Claude.</p>
              <Link className="btn" href="/integracoes">
                <Plug />
                Configurar integração
              </Link>
            </div>
            <div className="axis">
              {data
                .filter((_, i) => i % Math.max(1, Math.ceil(data.length / 7)) === 0)
                .map((d) => (
                  <span key={d.label + d.date}>{d.label}</span>
                ))}
            </div>
          </>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ right: 16, top: 12 }}>
              <CartesianGrid vertical={false} strokeDasharray="4 4" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis
                tickFormatter={(v) =>
                  (v / 100).toLocaleString('pt-BR', {
                    notation: 'compact',
                    style: 'currency',
                    currency: f.currency,
                  })
                }
                tickLine={false}
                axisLine={false}
                width={75}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--card)',
                  borderColor: 'var(--line)',
                  borderRadius: 10,
                }}
                cursor={{ fill: 'var(--soft)', stroke: 'var(--line)' }}
                labelFormatter={(_, payload) => {
                  const index = data.findIndex((x) => x.date === payload[0]?.payload.date)
                  return [days[index], prior[index]]
                    .filter(Boolean)
                    .map((v) => v.split('-').reverse().join('/'))
                    .join(' × ')
                }}
                formatter={(v) => fmt(Number(v))}
              />
              {names.map((name, i) => {
                const color = colors[i % colors.length]
                return bar || data.length === 1 ? (
                  <Bar
                    maxBarSize={58}
                    animationDuration={220}
                    key={name}
                    hide={hidden.includes(name)}
                    fill={color}
                    name={name}
                    dataKey={'v' + i}
                    radius={[4, 4, 0, 0]}
                  />
                ) : (
                  <Area
                    animationDuration={220}
                    key={name}
                    hide={hidden.includes(name)}
                    type="monotone"
                    stroke={color}
                    fill={color}
                    fillOpacity={0.045}
                    strokeWidth={2.4}
                    name={name}
                    dataKey={'v' + i}
                    dot={data.length === 1}
                  />
                )
              })}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  )
}
function Distribution({ rows }: { rows: Expense[] }) {
  const { s, f, fmt, filter } = usePanel()
  const total = sum(rows)
  const [zero, setZero] = useState(false)
  const all = s.categories
    .map((c) => ({ ...c, value: sum(rows.filter((x) => x.category_id === c.id)) }))
    .filter(
      (c) => (!c.archived_at || c.value) && (!f.category_id?.length || f.category_id.includes(c.id)),
    )
  const data = all.filter((c) => zero || c.value || f.category_id?.includes(c.id))
  const pick = (id: string) =>
    filter({ ...f, category_id: f.category_id?.length === 1 && f.category_id[0] === id ? [] : [id] })
  const [hover, set] = useState('')
  const highlighted = data.find((x) => x.id === hover)
  return (
    <section className="card distribution">
      <div className="heading">
        <h2>Distribuição dos gastos</h2>
        <span title="Clique em uma categoria para filtrar o painel">
          <Info />
        </span>
      </div>
      <div className="distributionBody">
        <div className="donut">
          {total ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  animationDuration={220}
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="74%"
                  outerRadius="99%"
                  paddingAngle={2}
                  onMouseLeave={() => set('')}
                  onMouseEnter={(_, i) => set(data[i].id)}
                  onClick={(_, i) => pick(data[i].id)}
                >
                  {data.map((c) => (
                    <Cell key={c.id} fill={c.color} opacity={!hover || hover === c.id ? 1 : 0.5} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="zeroRing" />
          )}
          <div className="ringCenter">
            <small>{highlighted?.name || 'Total'}</small>
            <b>{fmt(highlighted?.value ?? total)}</b>
          </div>
        </div>
        <div className="categoryList">
          {!data.length && <small>Sem gastos no período</small>}
          {all.some((c) => !c.value) && (
            <label className="check">
              <input type="checkbox" checked={zero} onChange={(e) => setZero(e.target.checked)} />
              Mostrar zeradas
            </label>
          )}
          {data.map((c) => (
            <button
              key={c.id}
              title={c.name + ' • ' + fmt(c.value)}
              onClick={() => pick(c.id)}
              onMouseEnter={() => set(c.id)}
              onMouseLeave={() => set('')}
            >
              <i style={{ background: c.color }} />
              <span>{c.role === 'pending' ? 'Pendentes' : c.name}</span>
              <b>{percent(c.value, total)}</b>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
