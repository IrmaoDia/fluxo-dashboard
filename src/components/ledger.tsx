'use client'
import { useEffect, useState } from 'react'
import { currencies, find } from '@/lib/domain'
import { active, filterRows, range, money, percent, sum, today } from '@/lib/finance'
import { result, type LedgerEntry } from '@/lib/ledger'
import { api, Table, usePanel } from './shared'
import { toast } from 'sonner'

export function Ledger() {
  const { s, save, busy, date } = usePanel()
  const day = today(s.settings.timezone)
  const [period, set] = useState(range('Mês atual', day)),
    [currency, change] = useState<string>(s.settings.currency),
    [manager, choose] = useState(''),
    [account, select] = useState(''),
    [kind, type] = useState('Faturamento')
  const [data, load] = useState<LedgerEntry[]>(),
    [error, fail] = useState('')
  const [products, map] = useState<Record<string, string>>({}),
    [product, setProduct] = useState('')
  useEffect(() => {
    let live = true
    api({ action: 'productMap' })
      .then((rows: { id: string; name: string }[]) => {
        if (live) map(Object.fromEntries(rows.map((x) => [x.id, x.name])))
      })
      .catch((e) => toast.error(e.message))
    return () => {
      live = false
    }
  }, [s.version])
  const valid = period.from && period.to && period.from <= period.to
  useEffect(() => {
    let live = true
    load(undefined)
    fail('')
    if (valid)
      api({ action: 'ledger', ...period, currency })
        .then((rows) => {
          if (live) load(rows)
        })
        .catch((e) => {
          if (live) fail(e.message)
        })
    return () => {
      live = false
    }
  }, [period, valid, currency, s.version])
  const accounts = s.accounts.filter(
    (a) => (!product || products[a.id] === product) && (!manager || a.manager_id === manager),
  )
  const accountIds = new Set(accounts.map((a) => a.id))
  const scope = (id: string | null) =>
    account
      ? id === account && accountIds.has(id)
      : (!manager && !product) || (id != null && accountIds.has(id))
  const rows = (data || []).filter((r) => scope(r.account_id))
  const ads = valid
    ? filterRows(
        s,
        s.expenses.filter((r) => active(r) && scope(r.account_id)),
        { ...period, currency },
      )
    : []
  const r = result(rows, sum(ads))
  const fmt = (n: number) => money(Math.round(n), currency)
  const stats = [
    ['Faturamento', fmt(r.income)],
    ['Anúncios', fmt(r.ads)],
    ['Outras despesas', fmt(r.expenses)],
    ['Resultado', fmt(r.profit)],
    ['Margem', r.income ? percent(r.profit, r.income) : '—'],
    ['ROAS (receita informada / mídia)', r.ads ? (r.income / r.ads).toFixed(2) + '×' : '—'],
    ['ROI sobre custos', r.ads + r.expenses ? percent(r.profit, r.ads + r.expenses) : '—'],
    ['Vendas', r.sales],
    ['Ticket médio', r.sales ? fmt(r.income / r.sales) : '—'],
    ['CPA por venda', r.sales ? fmt(r.ads / r.sales) : '—'],
    ['CAC de mídia', r.customers ? fmt(r.ads / r.customers) : '—'],
    ['Conversão', r.visits ? percent(r.sales, r.visits) : '—'],
  ]
  return (
    <>
      <section className="card block">
        <div className="row">
          <label>
            De
            <input
              type="date"
              value={period.from}
              onChange={(e) => set({ ...period, from: e.target.value })}
            />
          </label>
          <label>
            Até
            <input
              type="date"
              value={period.to}
              onChange={(e) => set({ ...period, to: e.target.value })}
            />
          </label>
          <label>
            Moeda
            <select value={currency} onChange={(e) => change(e.target.value)}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Gestor
            <select
              value={manager}
              onChange={(e) => {
                choose(e.target.value)
                select('')
              }}
            >
              <option value="">Todos</option>
              {s.members
                .filter((m) => m.kind === 'gestor')
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Produto
            <select
              value={product}
              onChange={(e) => {
                setProduct(e.target.value)
                select('')
              }}
            >
              <option value="">Todos</option>
              {Array.from(new Set(Object.values(products))).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Conta
            <select value={account} onChange={(e) => select(e.target.value)}>
              <option value="">Todas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {account && (
          <form
            key={account + (products[account] || '')}
            onSubmit={async (e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('product')).trim()
              if (
                confirm('Aplicar o vínculo de produto a todo o histórico desta conta?') &&
                (await save({ action: 'productLink', id: account, name }, false))
              )
                setProduct('')
            }}
          >
            <div className="row">
              <label>
                Produto da conta
                <input
                  name="product"
                  maxLength={160}
                  defaultValue={products[account]}
                  placeholder="Vazio remove o vínculo"
                />
              </label>
              <button disabled={busy} className="btn">
                Salvar vínculo
              </button>
            </div>
          </form>
        )}
        <p>
          Inclui anúncios ativos e valores informados nesta página. Acumulados mensais só entram em
          meses completos. A atribuição segue o gestor e o produto atuais da conta. Selecione uma conta
          para associar o produto. Valores gerais entram apenas no consolidado.
        </p>
      </section>
      {!valid || error || !data ? (
        <p>{!valid ? 'Confira as datas.' : error || 'Calculando…'}</p>
      ) : (
        <>
          <div className="stats">
            {stats.map(([label, value]) => (
              <div key={label} className="card block">
                <small>{label}</small>
                <h2>{value}</h2>
              </div>
            ))}
          </div>
          <details className="card block">
            <summary className="textBtn">Registrar faturamento ou despesa</summary>
            <form
              key={JSON.stringify([account, manager, product, currency, period])}
              onSubmit={async (e) => {
                e.preventDefault()
                const form = e.currentTarget,
                  d = new FormData(form)
                const value = String(d.get('amount')).trim().replace(',', '.')
                if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value) <= 0)
                  return toast.error('Informe um valor positivo sem separador de milhar.')
                const ok = await save(
                  {
                    action: 'ledgerAdd',
                    data: {
                      date: d.get('date'),
                      currency,
                      kind,
                      description: d.get('description'),
                      amount_minor: Math.round(Number(value) * 100),
                      account_id: d.get('account') || null,
                      sales: Number(d.get('sales')),
                      customers: Number(d.get('customers')),
                      visits: Number(d.get('visits')),
                    },
                  },
                  false,
                )
                if (ok) form.reset()
              }}
            >
              <div className="formGrid">
                <label>
                  Tipo
                  <select value={kind} onChange={(e) => type(e.target.value)}>
                    <option>Faturamento</option>
                    <option>Despesa</option>
                  </select>
                </label>
                <label>
                  Descrição
                  <input name="description" required maxLength={160} />
                </label>
                <label>
                  Data
                  <input
                    name="date"
                    type="date"
                    min={period.from}
                    max={period.to}
                    defaultValue={day < period.from ? period.from : day > period.to ? period.to : day}
                    required
                  />
                </label>
                <label>
                  Valor em {currency}
                  <input inputMode="decimal" name="amount" placeholder="0,00" required />
                </label>
                <label>
                  Conta associada
                  <select
                    name="account"
                    defaultValue={account}
                    required={!!manager || !!product || !!account}
                  >
                    {!account && <option value="">{manager || product ? 'Selecione' : 'Geral'}</option>}
                    {accounts
                      .filter((a) => !account || account === a.id)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                  </select>
                </label>
                {kind === 'Faturamento' ? (
                  [
                    ['sales', 'Vendas'],
                    ['customers', 'Novos clientes'],
                    ['visits', 'Visitas'],
                  ].map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input name={key} type="number" min="0" defaultValue={0} />
                    </label>
                  ))
                ) : (
                  <p>Inclua apenas custos que ainda não foram registrados em Lançamentos.</p>
                )}
              </div>
              <button className="btn primary" disabled={busy}>
                Salvar registro
              </button>
            </form>
          </details>
          <Table
            title="Receitas e despesas adicionais"
            rows={rows}
            cols={[
              ['Data', (x) => x.date, (x) => date(x.date)],
              ['Tipo', (x) => x.kind],
              ['Descrição', (x) => x.description],
              ['Conta', (x) => find(s.accounts, x.account_id)?.name || 'Geral'],
              ['Valor', (x) => x.amount_minor / 100, (x) => fmt(x.amount_minor)],
              ['Situação', (x) => (x.archived_at ? 'Arquivado' : 'Ativo')],
              [
                'Ações',
                () => '',
                (x) => (
                  <button
                    className="textBtn"
                    disabled={busy}
                    onClick={() => {
                      if (confirm('Alterar a situação deste registro?'))
                        save({ action: 'ledgerArchive', id: x.id }, false)
                    }}
                  >
                    {x.archived_at ? 'Restaurar' : 'Arquivar'}
                  </button>
                ),
              ],
            ]}
          />
        </>
      )}
    </>
  )
}
