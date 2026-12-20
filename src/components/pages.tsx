'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import {
  Plus,
  Archive,
  ArchiveRestore,
  Pencil,
  History,
  Merge,
  Eye,
  Trash2,
  Copy,
  Download,
  Upload,
  Printer,
  FlaskConical,
  ArrowRight,
  RefreshCw,
} from 'lucide-react'
import { toast } from 'sonner'
import { Entity, find, origins, statuses, currencies, State, type Member } from '@/lib/domain'
import {
  today,
  shift,
  active,
  filterRows,
  periods,
  previous,
  sum,
  groups,
  variation,
  Range,
} from '@/lib/finance'
import {
  usePanel,
  Table,
  Col,
  Choice,
  api,
  download,
  Pill,
  Category,
  categoryName,
  accountName,
  platformName,
} from './shared'
import { ManagerName, TeamSettings } from './team'
import { Closings } from './closings'
import { Evolution } from './dashboard'
export function Records() {
  const { s, f, fmt, date, time, open, save, busy } = usePanel()
  const [tab, set] = useState('Ativos'),
    [ids, select] = useState<string[]>([])
  const rows = filterRows(s, s.expenses, f).filter((x) =>
    tab === 'Arquivados' ? x.archived_at : tab === 'Rascunhos' ? x.draft && !x.archived_at : active(x),
  )
  const selected = rows.filter((x) => ids.includes(x.id)).map((x) => x.id)
  async function bulk(data: object, items = selected) {
    if (!confirm('Aplicar alteração a ' + items.length + ' lançamento(s)?')) return
    if (await save({ action: 'bulk', ids: items, ...data }, false)) select([])
  }
  const archived = tab === 'Arquivados'
  return (
    <>
      <div className="toolbar">
        <div className="segments">
          {['Ativos', 'Rascunhos', 'Arquivados'].map((v) => (
            <button
              key={v}
              className={v === tab ? 'on' : ''}
              onClick={() => {
                set(v)
                select([])
              }}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="row">
          <details className="more">
            <summary className="btn">Mais ações</summary>
            <button className="btn" onClick={() => open({ type: 'copy' })}>
              <Copy />
              Duplicar mês
            </button>
          </details>
          <button className="btn" onClick={() => open({ type: 'import' })}>
            <Upload />
            Importar arquivo
          </button>
        </div>
      </div>
      {selected.length > 0 && (
        <div className="row toolbar">
          <b>{selected.length} selecionados</b>
          {!archived && (
            <>
              <select value="" onChange={(e) => bulk({ category_id: e.target.value })}>
                <option disabled value="">
                  Alterar categoria
                </option>
                {s.categories
                  .filter((x) => !x.archived_at)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </>
          )}
          <button className="btn" disabled={busy} onClick={() => bulk({ archive: !archived })}>
            {archived ? 'Restaurar' : 'Arquivar'}
          </button>
        </div>
      )}
      <Table
        key={tab + JSON.stringify(f)}
        title={tab + ' · ' + rows.length}
        rows={rows}
        tools={
          rows.length ? (
            <button
              className="btn"
              onClick={() => select(selected.length === rows.length ? [] : rows.map((x) => x.id))}
            >
              {selected.length === rows.length ? 'Desmarcar' : 'Selecionar todos'}
            </button>
          ) : null
        }
        cols={[
          [
            '',
            () => '',
            (x) => (
              <input
                type="checkbox"
                aria-label={'Selecionar ' + x.campaign_name}
                checked={ids.includes(x.id)}
                onChange={(e) =>
                  select(e.target.checked ? [...ids, x.id] : ids.filter((id) => id !== x.id))
                }
              />
            ),
          ],
          [
            'Data',
            (x) => x.date,
            (x) => (x.granularity === 'monthly_snapshot' ? x.date.slice(0, 7) : date(x.date)),
          ],
          ['Conta', (x) => accountName(s, x.account_id)],
          ['Campanha', (x) => x.campaign_name],
          ['Categoria', (x) => categoryName(s, x.category_id), (x) => <Category id={x.category_id} />],
          ['Valor', (x) => x.amount_minor / 100, (x) => fmt(x.amount_minor), 'num'],
          ['Plataforma', (x) => platformName(s, x.account_id)],
          ['ID da campanha', (x) => x.campaign_external_id || '—'],
          ['ID da conta', (x) => find(s.accounts, x.account_id)!.external_id],
          ['Tags', (x) => x.tag_ids.map((id) => find(s.tags, id)?.name).join(', ')],
          ['Moeda', (x) => x.currency],
          ['Origem', (x) => origins[x.source]],
          ['Atualização', (x) => time(x.updated_at)],
          [
            'Ações',
            () => '',
            (x) => (
              <div className="row">
                {!archived && (
                  <button title="Editar" onClick={() => open({ type: 'expense', id: x.id })}>
                    <Pencil />
                  </button>
                )}
                <button title="Histórico" onClick={() => open({ type: 'history', id: x.id })}>
                  <History />
                </button>
                <button
                  title={archived ? 'Restaurar' : 'Arquivar'}
                  onClick={() => bulk({ archive: !archived }, [x.id])}
                >
                  {archived ? <ArchiveRestore /> : <Archive />}
                </button>
              </div>
            ),
            'stickyCell',
          ],
        ]}
      />
    </>
  )
}
export const titles = {
  categories: 'Categoria',
  tags: 'Tag',
  rules: 'Regra',
  accounts: 'Conta',
  platforms: 'Plataforma',
}
export function Catalogs({ initial }: { initial: Entity }) {
  const { s, save, open, fmt, time } = usePanel()
  const [key, choose] = useState(initial),
    [status, set] = useState('Todos'),
    [platform, setPlatform] = useState('Todas as plataformas')
  const items = s[key].filter(
    (v) =>
      (status === 'Todos' ||
        (status === 'Arquivados'
          ? v.archived_at
          : !v.archived_at && (status === 'Ativos' || ('status' in v && v.status === status)))) &&
      (key !== 'accounts' ||
        platform === 'Todas as plataformas' ||
        ('platform_id' in v && find(s.platforms, v.platform_id)?.name === platform)),
  )
  const rows = items.map((v) => ({ ...v, rows: linked(s, key, v.id) }))
  type Row = (typeof rows)[number]
  const editable = (v: Row) => !s.manager || key === 'accounts' || v.owner_id === s.manager.id
  const name = titles[key]
  const columns: Col<Row>[] = [
    [
      'Nome',
      (v) => ('name' in v ? v.name : v.pattern),
      (v) => <Pill color={'color' in v ? v.color : undefined}>{'name' in v ? v.name : v.pattern}</Pill>,
    ],
  ]
  if (key === 'accounts' && !s.manager)
    columns.push([
      'Gestor',
      (v) => find(s.members, find(s.accounts, v.id)?.manager_id)?.name || 'Sem gestor',
    ])
  if (key === 'accounts')
    columns.push(
      ['Portfólio', (v) => find(s.portfolios, find(s.accounts, v.id)?.portfolio_id)?.name || '—'],
      ['Plataforma', (v) => platformName(s, v.id)],
      ['ID externo', (v) => ('external_id' in v ? v.external_id : '')],
      ['Moeda', (v) => ('currency' in v ? v.currency : '')],
    )
  if (key === 'rules')
    columns.push(
      ['Condição', (v) => ('mode' in v ? v.mode : '')],
      ['Destino', (v) => ('category_id' in v ? categoryName(s, v.category_id) : '')],
      ['Prioridade', (v) => ('priority' in v ? v.priority : 0)],
    )
  else
    columns.push(
      ['Lançamentos', (v) => v.rows.length],
      [
        'Investimento acumulado',
        (v) =>
          currencies
            .filter((c) => v.rows.some((x) => x.currency === c))
            .map((c) => fmt(sum(v.rows.filter((x) => x.currency === c)), c))
            .join(' · ') || fmt(0, s.settings.currency),
      ],
    )
  columns.push(
    [
      'Status',
      (v) =>
        v.archived_at
          ? 'Arquivado'
          : 'status' in v
            ? v.status
            : 'enabled' in v && !v.enabled
              ? 'Inativa'
              : 'Ativo',
    ],
    ['Criação', (v) => time(v.created_at)],
    [
      'Ações',
      () => '',
      (v) => (
        <div className="row">
          {key !== 'rules' && (
            <button title="Detalhes" onClick={() => open({ type: 'detail', id: v.id, key })}>
              <Eye />
            </button>
          )}
          {editable(v) ? (
            <button title="Editar" onClick={() => open({ type: key, id: v.id })}>
              <Pencil />
            </button>
          ) : (
            <small>Somente leitura</small>
          )}
          {editable(v) && key === 'categories' && !v.role && !v.archived_at && (
            <button title="Mesclar" onClick={() => open({ type: 'merge', id: v.id })}>
              <Merge />
            </button>
          )}
          {editable(v) && v.role !== 'pending' && (
            <button
              title={v.archived_at ? 'Restaurar' : 'Arquivar'}
              onClick={() => {
                if (v.archived_at || confirm('Arquivar este cadastro e manter seu histórico?'))
                  save({ action: 'archive', key, id: v.id, archive: !v.archived_at }, false)
              }}
            >
              {v.archived_at ? <ArchiveRestore /> : <Archive />}
            </button>
          )}
        </div>
      ),
      key === 'accounts' ? 'accountActions' : 'stickyCell',
    ],
  )
  return (
    <>
      {initial === 'categories' && (
        <div className="segments tabs">
          {(['categories', 'tags', 'rules'] as const).map((k) => (
            <button
              key={k}
              className={key === k ? 'on' : ''}
              onClick={() => {
                choose(k)
                set('Todos')
              }}
            >
              {k === 'rules' ? 'Regras de classificação' : titles[k] + 's'}
            </button>
          ))}
        </div>
      )}
      <Table
        key={key + status + platform}
        responsiveRows
        title={
          key === 'accounts'
            ? 'Contas de anúncios'
            : key === 'rules'
              ? 'Regras de classificação'
              : name + 's'
        }
        rows={rows}
        cols={columns}
        tools={
          <>
            {key === 'accounts' && (
              <Choice
                value={platform}
                items={['Todas as plataformas', ...s.platforms.map((p) => p.name)]}
                onChange={setPlatform}
              />
            )}
            <Choice
              items={['Todos', 'Ativos', 'Arquivados', ...(key === 'accounts' ? statuses : [])]}
              value={status}
              onChange={set}
            />
            {key === 'rules' && (
              <button className="btn" onClick={() => open({ type: 'rulesTest' })}>
                <FlaskConical />
                Testar
              </button>
            )}
            <button className="btn primary" onClick={() => open({ type: key })}>
              <Plus />
              Nova {name.toLowerCase()}
            </button>
          </>
        }
      />
    </>
  )
}
export function linked(s: State, key: Entity, id: string) {
  return s.expenses.filter(
    (x) =>
      active(x) &&
      (key === 'categories'
        ? x.category_id === id
        : key === 'accounts'
          ? x.account_id === id
          : key === 'platforms'
            ? find(s.accounts, x.account_id)?.platform_id === id
            : x.tag_ids.includes(id)),
  )
}
export function Reports() {
  const { s, f, fmt, date } = usePanel()
  const [g, set] = useState('Mensal'),
    [custom, compare] = useState<Range>()
  const b = g === 'Comparativo' && custom ? custom : previous(f)
  const select = (r: Range) =>
    filterRows(s, s.expenses.filter(active), { ...f, ...r }).filter((x) =>
      g === 'Pendências'
        ? find(s.categories, x.category_id)?.role === 'pending'
        : g === 'Operacionais'
          ? find(s.categories, x.category_id)?.role !== 'sales'
          : true,
    )
  const rows = select(f),
    other = select(b)
  const a = sum(rows),
    old = sum(other)
  const valid = b.from && b.to && b.from <= b.to
  return (
    <div className="reports">
      <div className="toolbar">
        <Choice value={g} onChange={set} items={[...groups]} />
        <div className="row">
          <button className="btn" onClick={() => window.print()}>
            <Printer />
            Imprimir / PDF
          </button>
        </div>
      </div>
      {g === 'Comparativo' && (
        <div className="row custom">
          Comparar com
          <input type="date" value={b.from} onChange={(e) => compare({ ...b, from: e.target.value })} />
          até
          <input type="date" value={b.to} onChange={(e) => compare({ ...b, to: e.target.value })} />
        </div>
      )}
      {g === 'Operacionais' && <p>Inclui os gastos de todas as categorias exceto vendas.</p>}
      <div className="card summary">
        <h2>
          {g} · {date(f.from)} – {date(f.to)}
        </h2>
        <strong>{fmt(a)}</strong>
        {g === 'Comparativo' && (
          <p>
            {valid
              ? fmt(old) + ' no intervalo de comparação · ' + variation(a, old)
              : 'Confira as datas.'}
          </p>
        )}
      </div>
      <Evolution
        key={g}
        rows={rows}
        prev={other}
        compare={b}
        forced={['Mensal', 'Anual', 'Conta', 'Categoria', 'Plataforma'].includes(g) ? g : 'Total'}
      />
      {!s.manager && <Closings key={JSON.stringify(f)} />}
    </div>
  )
}
export function Syncs() {
  const { s, open, time, date, fmt } = usePanel()
  return (
    <Table
      title="Importações"
      rows={s.batches}
      empty="Nenhuma importação realizada."
      cols={[
        [
          'Data',
          (v) => v.created_at,
          (v) => (
            <button className="textBtn" onClick={() => open({ type: 'batch', id: v.id })}>
              {time(v.created_at)}
            </button>
          ),
        ],
        ['Origem', (v) => origins[v.source]],
        ['Status', (v) => v.status],
        ['Período', (v) => date(v.period_start) + ' – ' + date(v.period_end)],
        ['Plataforma', (v) => v.platform],
        ['Recebidos', (v) => v.summary.received],
        ['Novos', (v) => v.summary.created],
        ['Atualizados', (v) => v.summary.updated],
        ['Iguais', (v) => v.summary.unchanged],
        ['Pendentes', (v) => v.summary.pending_classification],
        [
          'Totais',
          (v) =>
            Object.entries(v.summary.totals)
              .map(([c, n]) => fmt(n, c))
              .join(' · '),
        ],
        ['Duração', (v) => v.duration + ' ms'],
        [
          'Ações',
          () => '',
          (v) => (
            <div className="row">
              <button title="Detalhes" onClick={() => open({ type: 'batch', id: v.id })}>
                <Eye />
              </button>
              {v.editable && (
                <button
                  className="deleteSync"
                  title="Excluir sincronização"
                  aria-label="Excluir sincronização"
                  disabled={v.status === 'Processando'}
                  onClick={() => open({ type: 'deleteSync', id: v.id })}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          ),
          'stickyCell',
        ],
      ]}
    />
  )
}
export function Integrations() {
  const { s } = usePanel()
  const [tab, setTab] = useState('Claude')

  return (
    <>
      <div className="segments tabs" role="group" aria-label="Integrações">
        {['Claude', ...(!s.manager ? ['Gestores vinculados', 'Anúncios'] : []), 'Sincronizações'].map(
          (name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              className={tab === name ? 'on' : ''}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ),
        )}
      </div>
      {tab === 'Claude' ? (
        <ClaudeIntegration />
      ) : tab === 'Anúncios' ? (
        <Ads />
      ) : tab === 'Sincronizações' ? (
        <Syncs />
      ) : (
        <ManagerConnections />
      )}
    </>
  )
}

function Ads() {
  const { s, save, busy, fmt } = usePanel()
  const [ready, set] = useState<Record<string, boolean>>({})
  const [pending, wait] = useState(false)
  const [preview, show] = useState<{
    validation_id: string
    created: number
    updated: number
    unchanged: number
    errors: number
    totals: Record<string, number>
    items: { error?: string; index: number; previous?: number; amount_minor?: number; status: string }[]
  }>()
  const [match, found] = useState<{
    name: string
    external_id: string
    platform_id: string
    provider_status: string
    currency: string
    timezone: string
    status: string
  }>()
  const existing =
    match &&
    s.accounts.find(
      (a) =>
        a.platform_id === match.platform_id &&
        a.external_id.replace(/^act_/, '').replaceAll('-', '') === match.external_id,
    )
  const yesterday = shift(today(s.settings.timezone), -1)
  useEffect(() => {
    api({ action: 'providers' })
      .then(set)
      .catch((e) => toast.error(e.message))
  }, [])
  return (
    <section className="card block">
      <h2>Importar campanhas por dia</h2>
      {s.platforms.map((p) => (
        <p key={p.id}>
          {p.name} ·{' '}
          {ready[p.code] ? 'Credenciais configuradas' : 'Aguardando configuração no servidor'}
        </p>
      ))}
      <details>
        <summary className="textBtn">Consultar status ou importar conta</summary>
        <form
          onChange={() => found(undefined)}
          onSubmit={async (e) => {
            e.preventDefault()
            const d = new FormData(e.currentTarget)
            wait(true)
            found(undefined)
            try {
              found(await api({ action: 'lookupAccount', ...Object.fromEntries(d) }))
            } catch (e) {
              toast.error((e as Error).message)
            } finally {
              wait(false)
            }
          }}
        >
          <fieldset className="row" disabled={pending || busy}>
            <label>
              Plataforma
              <select name="platform" required>
                <option value="">Selecione</option>
                {s.platforms
                  .filter((p) => ready[p.code])
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              ID externo
              <input name="external" required />
            </label>
            <button className="btn">Consultar conta</button>
          </fieldset>
        </form>
        {match && (
          <>
            <p>
              {match.name} · {match.currency} · {match.timezone} · Status na plataforma{' '}
              {match.provider_status}
            </p>
            {existing ? (
              <p>Já cadastrada · {existing.status}</p>
            ) : (
              <button
                className="btn"
                disabled={busy}
                onClick={async () => {
                  if (await save({ action: 'save', key: 'accounts', data: match }, false))
                    found(undefined)
                }}
              >
                Importar conta
              </button>
            )}
          </>
        )}
      </details>
      <form
        onChange={() => show(undefined)}
        onSubmit={async (e) => {
          e.preventDefault()
          const d = new FormData(e.currentTarget)
          wait(true)
          show(undefined)
          try {
            show(await api({ action: 'previewAds', ...Object.fromEntries(d) }))
          } catch (e) {
            toast.error((e as Error).message)
          } finally {
            wait(false)
          }
        }}
      >
        <fieldset className="row" disabled={busy || pending}>
          <label>
            Conta
            <select name="id" required>
              <option value="">Selecione</option>
              {s.accounts
                .filter((a) => !a.archived_at)
                .map((a) => (
                  <option
                    key={a.id}
                    value={a.id}
                    disabled={!ready[find(s.platforms, a.platform_id)!.code]}
                  >
                    {a.name} · {a.external_id}
                  </option>
                ))}
            </select>
          </label>
          <label>
            De
            <input name="from" type="date" required defaultValue={yesterday} />
          </label>
          <label>
            Até
            <input name="to" type="date" required defaultValue={yesterday} />
          </label>
          <button className="btn">{pending ? 'Consultando…' : 'Consultar plataforma'}</button>
        </fieldset>
      </form>
      {preview && (
        <>
          <p>
            {preview.created} novos · {preview.updated} atualizados · {preview.unchanged} inalterados ·{' '}
            {preview.errors} erros
          </p>
          {Object.entries(preview.totals).map(([c, n]) => (
            <b key={c}>{fmt(n, c)}</b>
          ))}
          {preview.items
            .filter((i) => i.status === 'updated')
            .map((i) => (
              <p key={i.index}>
                Registro {i.index} · {fmt(i.previous || 0, Object.keys(preview.totals)[0])} →{' '}
                {fmt(i.amount_minor || 0, Object.keys(preview.totals)[0])}
              </p>
            ))}
          {preview.items
            .filter((i) => i.error)
            .slice(0, 5)
            .map((i, k) => (
              <p key={k}>{i.error}</p>
            ))}
          <button
            className="btn primary"
            disabled={busy || !!preview.errors}
            onClick={async () => {
              if (await save({ action: 'commitAds', id: preview.validation_id }, false)) show(undefined)
            }}
          >
            Confirmar importação
          </button>
        </>
      )}
    </section>
  )
}
type ManagerConnection = Member & { authorized_at: string; last_call: string | null }

function ManagerConnections() {
  const { s, time } = usePanel()
  const [rows, setRows] = useState<ManagerConnection[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    let loading = false
    async function refresh() {
      if (loading || document.hidden) return
      loading = true
      try {
        const result = await api({ action: 'managerConnections' })
        if (active) {
          setRows(result)
          setFailed(false)
        }
      } catch {
        if (active) setFailed(true)
      } finally {
        loading = false
      }
    }
    refresh()
    const timer = setInterval(refresh, 10000)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [s])
  if (failed)
    return (
      <div className="card emptyRow" role="alert">
        Não foi possível consultar os vínculos. Tentando novamente…
      </div>
    )
  if (!rows)
    return (
      <div className="card emptyRow" role="status">
        Consultando vínculos…
      </div>
    )
  return (
    <Table
      title={`Gestores vinculados ao Claude (${rows.length})`}
      rows={rows}
      exp={false}
      responsiveRows
      search={rows.length > 0}
      empty={
        rows.length ? 'Nenhum gestor encontrado.' : 'Nenhum gestor tem uma autorização ativa do Claude.'
      }
      cols={[
        ['Gestor', (m) => m.name, (m) => <ManagerName member={m} />],
        ['E-mail', (m) => m.email],
        ['Plataforma', (m) => find(s.platforms, m.platform_id)?.name || '—'],
        ['Vinculado em', (m) => m.authorized_at, (m) => time(m.authorized_at)],
        [
          'Último uso',
          (m) => m.last_call || '',
          (m) => (m.last_call ? time(m.last_call) : 'Ainda sem uso'),
        ],
      ]}
    />
  )
}

function ClaudeIntegration() {
  const { s, open, time, save } = usePanel()
  const { url, configured, last, revoked } = s.integration
  const imports = s.batches.filter((b) => b.source === 'claude_mcp' && b.status.startsWith('Concluído'))
  const [test, set] = useState('Disponibilidade não testada')
  async function check() {
    set('Testando…')
    try {
      const response = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(7000) })
      set(
        response.status === 401
          ? 'Servidor disponível'
          : response.status === 503
            ? configured
              ? 'Servidor indisponível'
              : 'Servidor disponível, OAuth não configurado'
            : 'Erro na integração • HTTP ' + response.status,
      )
    } catch {
      set('Servidor indisponível')
    }
  }
  return (
    <section className="card block">
      <div className="heading">
        <h2>Claude</h2>
        <Pill color={last && !revoked ? 'green' : 'orange'}>
          {revoked && configured
            ? 'Acesso revogado'
            : !configured
              ? 'Não configurado'
              : last
                ? 'Autorizado'
                : 'Aguardando autorização'}
        </Pill>
      </div>
      {s.manager && (
        <p>
          Esta conexão acessa apenas suas contas.{' '}
          {configured && revoked && 'Ative o acesso pessoal antes de configurar o conector no Claude.'}
        </p>
      )}
      <p>
        {s.manager ? 'Consulte e envie seus gastos' : 'Consulte relatórios e envie gastos'} com o
        conector MCP do {brand.name}.
      </p>
      <label>
        URL do servidor MCP
        <div className="row">
          <input value={url} readOnly />
          <button
            className="btn"
            onClick={() =>
              navigator.clipboard
                .writeText(url)
                .then(() => toast.success('URL copiada.'))
                .catch(() => toast.error('Copie a URL manualmente.'))
            }
          >
            <Copy />
            Copiar
          </button>
        </div>
      </label>
      <div className="row">
        {!(s.manager && configured && revoked) && (
          <button className="btn primary" onClick={() => open({ type: 'setup' })}>
            Configurar integração
          </button>
        )}
        <button className="btn" onClick={check}>
          <RefreshCw />
          Testar servidor
        </button>
        {configured && (
          <button
            className="btn"
            onClick={() => {
              if (confirm('Alterar o acesso do conector?'))
                save({ action: 'revoke', value: !revoked }, false)
            }}
          >
            {revoked ? (s.manager ? 'Ativar acesso pessoal' : 'Reativar acesso') : 'Revogar acesso'}
          </button>
        )}
      </div>
      <p>{test}</p>
      <hr />
      <p>Última chamada autenticada • {last ? time(last) : 'Nenhuma'}</p>
      <p>Última importação • {imports[0] ? time(imports[0].created_at) : 'Nenhuma'}</p>
      <p>Registros recebidos • {imports.reduce((n, b) => n + b.summary.received, 0)}</p>
      <Link className="textBtn" href="/sincronizacoes">
        Histórico de sincronizações
        <ArrowRight />
      </Link>
    </section>
  )
}
import { brand } from '@/config/brand'

export function Settings() {
  const { s, save, busy } = usePanel()
  const { register, handleSubmit } = useForm({ defaultValues: s.settings })
  return (
    <>
      <form
        className="card block"
        onSubmit={handleSubmit((data) => save({ action: 'settings', data }, false))}
      >
        <h2>Preferências</h2>
        <div className="formGrid">
          <label>
            Nome do workspace
            <input required {...register('name')} />
          </label>
          <label>
            Fuso horário
            <input required {...register('timezone')} />
          </label>
          <label>
            Moeda principal
            <select {...register('currency')}>
              {currencies.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Formato de data
            <select {...register('date_format')}>
              <option>DD/MM/AAAA</option>
              <option>AAAA-MM-DD</option>
            </select>
          </label>
          <label>
            Período inicial
            <select {...register('period')}>
              {periods
                .filter((p) => p !== 'Personalizado')
                .map((p) => (
                  <option key={p}>{p}</option>
                ))}
            </select>
          </label>
          <label>
            Gráfico inicial
            <select {...register('chart')}>
              <option>Linha</option>
              <option>Barras</option>
            </select>
          </label>
          <label>
            Registros por página
            <input
              type="number"
              min={5}
              max={100}
              required
              {...register('page_size', { valueAsNumber: true })}
            />
          </label>
          <label className="check">
            <input type="checkbox" {...register('auto_classify')} />
            Classificação automática
          </label>
          <label className="check">
            <input type="checkbox" {...register('compact')} />
            Tabelas compactas
          </label>
        </div>
        <div className="row">
          <button disabled={busy} className="btn primary">
            Salvar preferências
          </button>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              try {
                download(new Blob([JSON.stringify(await api({ action: 'backup' }))]), 'backup.json')
              } catch {
                toast.error('Falha no backup.')
              }
            }}
          >
            <Download />
            Exportar backup
          </button>
        </div>
      </form>
      <TeamSettings />
    </>
  )
}
