'use client'
import * as Dialog from '@radix-ui/react-dialog'
import { useState, FormEvent } from 'react'
import { Plus, ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import Link from './panel-link'
import { currencies, modes, statuses, entities, Entity, find, classify } from '@/lib/domain'
import { month, today, report } from '@/lib/finance'
import { Modal, Table, usePanel, categoryName } from './shared'
import { linked, titles } from './pages'
import { shortCols } from './dashboard'
import { ManagerFilter, LinksForm } from './team'
import { options } from './panel'
import { pages } from '@/config/pages'
import { ImportForm, HistoryDrawer } from './import'
import { ExpenseDate } from './expense-date'
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
}
function Submit({ label = 'Salvar' }: { label?: string }) {
  const { busy, close } = usePanel()
  return (
    <footer>
      <button type="button" className="btn" disabled={busy} onClick={close}>
        Cancelar
      </button>
      <button className="btn primary" disabled={busy}>
        {busy ? 'Salvando…' : label}
      </button>
    </footer>
  )
}
function Select({
  name,
  items,
  value,
  blank,
  required = false,
  change,
}: {
  name: string
  items: readonly string[] | { id: string; name: string; archived_at?: string | null }[]
  value?: string | null
  blank?: string
  required?: boolean
  change?: (id: string) => void
}) {
  return (
    <select
      name={name}
      required={required}
      defaultValue={value ?? ''}
      onChange={(e) => change?.(e.target.value)}
    >
      {blank && <option value="">{blank}</option>}
      {items.map((v) =>
        typeof v === 'string' ? (
          <option key={v}>{v}</option>
        ) : (
          (!v.archived_at || value === v.id) && (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          )
        ),
      )}
    </select>
  )
}
function EntityForm({ modal: m }: { modal: Modal }) {
  const { s, save } = usePanel(),
    key = m.type as Entity
  const old = s[key].find((x) => x.id === m.id)
  const v: Record<string, any> = old || {}
  const rule = key === 'rules',
    account = key === 'accounts'
  return (
    <form
      onSubmit={async (e) => {
        const d = fields(e)
        const data = {
          ...d,
          platform_id: d.platform_id || null,
          priority: Number(d.priority),
          enabled: !!d.enabled,
          ignore_case: !!d.ignore_case,
        }
        const result = await save({ action: 'save', key, id: m.id, data })
        if (result) m.done?.(result.id)
      }}
    >
      <label>
        {rule ? 'Texto da campanha' : 'Nome'}
        <input
          name={rule ? 'pattern' : 'name'}
          required
          maxLength={160}
          defaultValue={rule ? v.pattern : v.name}
        />
      </label>
      {key === 'platforms' && (
        <label>
          Código para importação
          <input
            required
            name="code"
            pattern="[a-z][a-z0-9_]+"
            placeholder="exemplo_ads"
            defaultValue={v.code}
          />
        </label>
      )}
      {account && (
        <label>
          ID externo da conta
          <input required name="external_id" defaultValue={v.external_id} />
        </label>
      )}
      {(account || rule) && (
        <>
          <label>
            Plataforma
            <Select
              items={s.platforms}
              name="platform_id"
              required={account}
              blank={rule ? 'Todas' : undefined}
              value={v.platform_id}
            />
          </label>
        </>
      )}
      {account ? (
        <>
          <div className="formGrid">
            <label>
              Moeda
              <Select name="currency" items={currencies} value={v.currency || s.settings.currency} />
            </label>
            <label>
              Status
              <Select name="status" items={statuses} value={v.status} />
            </label>
          </div>
          <label>
            Fuso horário
            <input required name="timezone" defaultValue={v.timezone || s.settings.timezone} />
          </label>
          <label>
            Fornecedor
            <input name="provider" defaultValue={v.provider} />
          </label>
          <label>
            Observações
            <textarea name="notes" defaultValue={v.notes} placeholder="Não insira credenciais." />
          </label>
        </>
      ) : rule ? (
        <>
          <label>
            Categoria de destino
            <Select required name="category_id" items={s.categories} value={v.category_id} />
          </label>
          <div className="formGrid">
            <label>
              Condição
              <Select name="mode" items={modes} value={v.mode} />
            </label>
            <label>
              Prioridade
              <input
                type="number"
                min={0}
                max={9999}
                required
                name="priority"
                defaultValue={v.priority ?? 0}
              />
            </label>
          </div>
          <p>O maior número tem prioridade. Empates entre categorias geram uma pendência.</p>
          <label className="check">
            <input type="checkbox" name="enabled" defaultChecked={v.enabled ?? true} />
            Ativa
          </label>
          <label className="check">
            <input type="checkbox" name="ignore_case" defaultChecked={v.ignore_case ?? true} />
            Ignorar maiúsculas e minúsculas
          </label>
        </>
      ) : (
        key !== 'platforms' && (
          <>
            <label>
              Cor
              <input type="color" name="color" defaultValue={v.color || '#8114ed'} />
            </label>
            <label>
              Descrição
              <textarea name="description" defaultValue={v.description} />
            </label>
          </>
        )
      )}
      <Submit />
    </form>
  )
}
function ExpenseForm({ id }: { id?: string }) {
  const { s, save, f, open, fmt } = usePanel(),
    old = find(s.expenses, id)
  const [account, choose] = useState(old?.account_id || ''),
    [tags, tag] = useState(old?.tag_ids || []),
    [currency, change] = useState<string>(old?.currency || f.currency)
  const [value, amount] = useState(old?.amount_minor || 0),
    [monthly, gran] = useState(old?.granularity === 'monthly_snapshot'),
    [draft, setDraft] = useState(!!old?.draft)
  const now = today(s.settings.timezone)
  const accountChange = (id: string) => {
    choose(id)
    const a = find(s.accounts, id)
    change(a?.currency || f.currency)
  }
  const add = (type: 'accounts' | 'tags', done: (id: string) => void) => (
    <button type="button" className="textBtn" onClick={() => open({ type, done })}>
      <Plus />
      {titles[type]}
    </button>
  )
  return (
    <form
      onSubmit={(e) => {
        const d = fields(e)
        if (!account) return toast.error('Cadastre ou selecione uma conta.')
        if (!value && !draft) return toast.error('Informe o valor investido.')
        save({
          action: 'expense',
          id,
          version: old?.version,
          data: {
            ...d,
            campaign_external_id: d.campaign_external_id || null,
            date: monthly ? d.date + '-01' : d.date,
            granularity: monthly ? 'monthly_snapshot' : 'daily_campaign',
            account_id: account,
            category_id: d.category_id || null,
            tag_ids: tags,
            amount_minor: value,
            currency,
            draft,
          },
        })
      }}
    >
      <div className="formGrid">
        <label>
          Granularidade
          <select value={monthly ? 'm' : 'd'} onChange={(e) => gran(e.target.value === 'm')}>
            <option value="d">Diária</option>
            <option value="m">Mensal</option>
          </select>
        </label>
        <ExpenseDate monthly={monthly} initial={old?.date || now} today={now} />
      </div>
      <div>
        <div className="between">Conta de anúncios{add('accounts', accountChange)}</div>
        <select
          aria-label="Conta de anúncios"
          value={account}
          required
          onChange={(e) => accountChange(e.target.value)}
        >
          <option value="">Selecione a conta</option>
          {s.accounts
            .filter((a) => !a.archived_at || a.id === account)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {find(s.platforms, a.platform_id)?.name} · {a.external_id}
              </option>
            ))}
        </select>
      </div>
      <label>
        Nome da campanha
        <input name="campaign_name" required defaultValue={old?.campaign_name} />
      </label>
      <label>
        ID da campanha
        <input
          name="campaign_external_id"
          defaultValue={old?.campaign_external_id || ''}
          placeholder="Opcional"
        />
      </label>
      <label>
        Categoria principal
        <Select
          name="category_id"
          value={old?.category_id}
          items={s.categories}
          blank="Classificar automaticamente"
        />
      </label>
      <div>
        <div className="between">Tags adicionais{add('tags', (id) => tag([...tags, id]))}</div>
        <div className="row">
          {s.tags
            .filter((t) => !t.archived_at || tags.includes(t.id))
            .map((t) => (
              <label className="check" key={t.id}>
                <input
                  type="checkbox"
                  checked={tags.includes(t.id)}
                  onChange={(e) =>
                    tag(e.target.checked ? [...tags, t.id] : tags.filter((v) => v !== t.id))
                  }
                />
                {t.name}
              </label>
            ))}
        </div>
      </div>
      <div className="formGrid">
        <label>
          Valor investido
          <input
            inputMode="numeric"
            value={fmt(value, currency)}
            onChange={(e) => amount(Number(e.target.value.replace(/\D/g, '').slice(-12)))}
          />
        </label>
        <label>
          Moeda
          <Select name="currency" value={currency} key={currency} change={change} items={currencies} />
        </label>
      </div>
      <label>
        Observações
        <textarea name="notes" defaultValue={old?.notes} />
      </label>
      {(!old || old.source === 'manual') && (
        <label className="check">
          <input type="checkbox" checked={draft} onChange={(e) => setDraft(e.target.checked)} />
          Salvar como rascunho
        </label>
      )}
      <Submit label={draft ? 'Salvar rascunho' : 'Salvar lançamento'} />
    </form>
  )
}
function FilterForm() {
  const { s, f, filter, close } = usePanel()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        filter({
          ...f,
          currency: String(data.get('currency')),
          ...Object.fromEntries(
            Object.keys(options(s)).map((k) => [k, data.getAll(k).filter(Boolean)]),
          ),
        })
        close()
      }}
    >
      <label>
        Moeda
        <Select name="currency" items={currencies} value={f.currency} />
      </label>
      {!s.manager && <ManagerFilter />}
      {Object.entries(options(s))
        .filter(([key]) => key !== 'manager_id')
        .map(([k, [label, items]]) => (
          <fieldset key={k}>
            <legend>{label}</legend>
            <div className="row">
              {items.length ? (
                items.map((v) => (
                  <label key={v.id} className="check">
                    <input
                      type="checkbox"
                      name={k}
                      value={v.id}
                      defaultChecked={(f as any)[k]?.includes(v.id)}
                    />
                    {v.name}
                  </label>
                ))
              ) : (
                <p>Sem cadastros</p>
              )}
            </div>
          </fieldset>
        ))}
      <Submit label="Aplicar filtros" />
    </form>
  )
}
function Details({ modal: m }: { modal: Modal }) {
  const ctx = usePanel(),
    { s, fmt } = ctx
  const rows = m.rows || linked(s, m.key!, m.id!)
  return (
    <div className="stack">
      {m.type === 'detail' &&
        currencies
          .filter((c) => rows.some((x) => x.currency === c))
          .map((c) => (
            <div className="card block" key={c}>
              {['Mensal', 'Categoria'].map((g) => (
                <div key={g}>
                  <h2>{g}</h2>
                  {report(
                    s,
                    rows.filter((x) => x.currency === c),
                    g,
                  ).map((v) => (
                    <p key={v.name}>
                      {v.name} · {fmt(v.amount_minor, c)}
                    </p>
                  ))}
                </div>
              ))}
            </div>
          ))}
      <Table
        title="Lançamentos"
        rows={rows}
        cols={[['Campanha', (x) => x.campaign_name], ...shortCols(ctx)]}
      />
    </div>
  )
}
function SearchForm() {
  const { s, open, close } = usePanel()
  const [q, set] = useState('')
  const matches = (n: string) => n.toLowerCase().includes(q.toLowerCase())
  return (
    <div className="stack">
      <input
        autoFocus
        placeholder="Páginas, campanhas, contas..."
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      {pages
        .filter((p) => (!p.admin || !s.manager) && matches(p.name))
        .map((p) => (
          <Link className="result" href={p.path} key={p.path} onClick={close}>
            {p.name}
            <ArrowRight />
          </Link>
        ))}
      {q &&
        (['accounts', 'tags', 'categories', 'expense'] as const).flatMap((k) =>
          (k === 'expense' ? s.expenses : s[k])
            .filter((v) => !v.archived_at && matches('name' in v ? v.name : v.campaign_name))
            .slice(0, 6)
            .map((v) => (
              <button
                className="result"
                key={v.id}
                onClick={() =>
                  open(
                    s.manager &&
                      (k === 'categories' || k === 'tags') &&
                      find(s[k], v.id)?.owner_id !== s.manager.id
                      ? { type: 'detail', key: k, id: v.id }
                      : { type: k, id: v.id },
                  )
                }
              >
                {'name' in v ? v.name : v.campaign_name}
                <small>{k === 'expense' ? 'Lançamento' : titles[k]}</small>
              </button>
            )),
        )}
    </div>
  )
}
function DeleteSync({ id }: { id?: string }) {
  const { s, save, close, busy, time, date } = usePanel()
  const batch = find(s.batches, id)
  if (!batch) return <p>Esta sincronização já foi excluída.</p>
  const { created, updated } = batch.summary
  return (
    <div className="stack">
      <p>
        <strong>{batch.platform}</strong> · {time(batch.created_at)}
      </p>
      <p>
        Período de {date(batch.period_start)} a {date(batch.period_end)}.
      </p>
      <p>O Fluxo vai apagar esta sincronização e sua prévia do banco de dados.</p>
      {!!created && (
        <p>
          Lançamentos criados pelo lote que serão excluídos: <strong>{created}</strong>
        </p>
      )}
      {!!updated && (
        <p>
          Lançamentos que voltarão aos valores anteriores: <strong>{updated}</strong>
        </p>
      )}
      <p>Contas, tags e lançamentos inalterados serão mantidos. Esta exclusão é permanente.</p>
      <footer className="row">
        <button className="btn" disabled={busy} onClick={close}>
          Cancelar
        </button>
        <button
          className="btn destructive"
          disabled={busy}
          onClick={() => save({ action: 'deleteSync', id })}
        >
          {busy ? 'Excluindo…' : 'Excluir sincronização'}
        </button>
      </footer>
    </div>
  )
}
export function Forms({ modal: m }: { modal: Modal }) {
  const { s, save } = usePanel()
  const [test, set] = useState('')
  const now = today(s.settings.timezone),
    key = m.type
  const titlesMap = {
    manager: 'Vincular contas ao gestor',
    portfolio: m.id ? 'Editar portfólio' : 'Novo portfólio',
    expense: m.id ? 'Editar lançamento' : 'Novo lançamento',
    search: 'Busca rápida',
    list: m.title,
    filter: 'Filtros',
    merge: 'Mesclar categorias',
    copy: 'Duplicar estrutura mensal',
    setup: 'Configurar o Claude',
    batch: 'Detalhes da importação',
    deleteSync: 'Excluir sincronização?',
    history: 'Histórico de alterações',
    import: 'Importar lançamentos',
    detail: m.key
      ? s[m.key]
          .map((x) => ({ id: x.id, name: 'name' in x ? x.name : x.pattern }))
          .find((x) => x.id === m.id)?.name
      : 'Detalhes',
    rulesTest: 'Testar regras',
  }
  return (
    <>
      <Dialog.Title>
        {key in titlesMap
          ? titlesMap[key as keyof typeof titlesMap]
          : (m.id ? 'Editar ' : 'Nova ') + titles[key as Entity].toLowerCase()}
      </Dialog.Title>
      {key in entities ? (
        <EntityForm modal={m} />
      ) : key === 'manager' || key === 'portfolio' ? (
        <LinksForm modal={m} />
      ) : key === 'expense' ? (
        <ExpenseForm id={m.id} />
      ) : key === 'filter' ? (
        <FilterForm />
      ) : key === 'search' ? (
        <SearchForm />
      ) : key === 'list' || key === 'detail' ? (
        <Details modal={m} />
      ) : key === 'import' ? (
        <ImportForm />
      ) : key === 'deleteSync' ? (
        <DeleteSync id={m.id} />
      ) : key === 'history' || key === 'batch' ? (
        <HistoryDrawer modal={m} />
      ) : key === 'setup' ? (
        <div className="stack">
          <p>
            1. No Claude, abra Conectores, escolha Adicionar conector personalizado e informe a URL
            abaixo.
          </p>
          <input
            aria-label="URL do servidor MCP"
            readOnly
            value={s.integration.url}
            onFocus={(e) => e.target.select()}
          />
          <p>
            2. Selecione OAuth e depois <strong>Seu próprio cliente OAuth</strong>.
          </p>
          {s.integration.clientId ? (
            <label>
              ID do cliente
              <input readOnly value={s.integration.clientId} onFocus={(e) => e.target.select()} />
              <small>Deixe o segredo do cliente em branco.</small>
            </label>
          ) : (
            <p>Consulte o administrador para obter o ID do cliente.</p>
          )}
          <p>
            3. Entre no Fluxo, confira as permissões e escolha <strong>Autorizar Claude</strong>.
          </p>
          <p>
            4. Peça ao Claude para executar consultar_estrutura. A primeira chamada autenticada será
            registrada aqui.
          </p>
        </div>
      ) : key === 'copy' ? (
        <form
          onSubmit={(e) => {
            const d = fields(e)
            if (confirm('Criar os rascunhos com valor zero?'))
              save({ action: 'copy', from: d.from + '-01', to: d.to + '-01' })
          }}
        >
          <p>
            As campanhas do mês de origem serão copiadas como rascunhos de valor zero nas datas
            equivalentes do mês de destino.
          </p>
          <label>
            Origem
            <input required name="from" type="month" defaultValue={month(now, -1).slice(0, 7)} />
          </label>
          <label>
            Destino
            <input required name="to" type="month" defaultValue={now.slice(0, 7)} />
          </label>
          <Submit label="Duplicar" />
        </form>
      ) : key === 'merge' ? (
        <form
          onSubmit={(e) => {
            const d = fields(e)
            if (confirm('Reclassificar os lançamentos e arquivar a categoria anterior?'))
              save({ action: 'merge', id: m.id, target: d.target })
          }}
        >
          <label>
            Transferir {categoryName(s, m.id!)} para
            <Select name="target" items={s.categories.filter((x) => x.id !== m.id)} required />
          </label>
          <Submit label="Mesclar" />
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            const d = fields(e)
            set(categoryName(s, classify(s, d.name, d.platform, s.manager?.id)))
          }}
        >
          <label>
            Campanha
            <input name="name" required />
          </label>
          <label>
            Plataforma
            <Select name="platform" items={s.platforms} />
          </label>
          <button className="btn primary">Testar classificação</button>
          {test && <h2>{test}</h2>}
        </form>
      )}
    </>
  )
}
