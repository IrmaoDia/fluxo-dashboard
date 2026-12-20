'use client'
import { useState, useEffect } from 'react'
import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { find, type Member } from '@/lib/domain'
import { Logo } from './dashboard'
import { active, filterRows, previous, pace, today, sum } from '@/lib/finance'
import { Evolution } from './dashboard'
import { api, Table, usePanel, type Modal } from './shared'
import avatars from '../../public/avatars/avatars.json'

export function ManagerName({ member, showAvatar = false }: { member?: Member; showAvatar?: boolean }) {
  const { s } = usePanel()
  const p = find(s.platforms, member?.platform_id)
  const avatar = showAvatar && avatars.find((a) => a.id === member?.avatar)
  return (
    <span className="memberName">
      {showAvatar && member ? (
        <span className="managerAvatar" aria-hidden="true">
          {avatar ? (
            <img src={avatar.src} alt="" />
          ) : (
            member.name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => Array.from(part)[0])
              .join('')
              .toUpperCase()
          )}
          {p && (
            <span title={p.name}>
              <Logo code={p.code} />
            </span>
          )}
        </span>
      ) : (
        p && <Logo code={p.code} />
      )}
      {member?.name || 'Sem gestor'}
    </span>
  )
}

export function ManagerFilter() {
  const { s, f } = usePanel()
  const managers = s.members.filter((m) => m.kind === 'gestor')
  const [id, choose] = useState(f.manager_id?.[0] || '')
  const selected = find(managers, id)
  return (
    <fieldset>
      <legend>Gestor</legend>
      <details className="memberPicker">
        <summary>
          {id ? <ManagerName member={selected} /> : 'Todos os gestores'}
          <ChevronDown size={16} />
        </summary>
        <div>
          {['', ...managers.map((m) => m.id), 'unassigned'].map((k) => {
            const member = find(managers, k)
            return (
              <label key={k} className="check">
                <input
                  type="radio"
                  name="manager_id"
                  value={k}
                  onChange={() => choose(k)}
                  checked={id === k}
                />
                {k ? <ManagerName member={member} /> : 'Todos os gestores'}
                {member && <small>{member.id.slice(0, 8).toUpperCase()}</small>}
              </label>
            )
          })}
        </div>
      </details>
    </fieldset>
  )
}

export function TeamSettings({
  directory = false,
  initialManager = '',
}: {
  directory?: boolean
  initialManager?: string
}) {
  const [selected, pick] = useState(initialManager)
  const { s, open, save, busy, f, fmt, time } = usePanel()
  const member = s.members.find((m) => m.id === selected)
  const accounts = s.accounts.filter((a) => a.manager_id === selected)
  const rows = member ? filterRows(s, s.expenses.filter(active), { ...f, manager_id: [selected] }) : []
  const avg = pace(f, rows, today(s.settings.timezone))
  return (
    <>
      {s.manager && (
        <section className="card block">
          <h2>Meu perfil</h2>
          <ManagerName member={s.manager} />
          <p>
            Gestor · {find(s.platforms, s.manager.platform_id)?.name} · {s.manager.email}
          </p>
          <p>
            Identificador do perfil · <b>{s.manager.id.slice(0, 8).toUpperCase()}</b>
          </p>
        </section>
      )}
      {!directory && (!s.manager || s.platforms[0]?.code === 'meta_ads') && (
        <Table
          title="Seus portfólios empresariais"
          rows={s.portfolios}
          exp={false}
          empty="Cadastre o nome e o ID da BM para vincular suas contas da Meta."
          tools={
            <button className="btn primary" onClick={() => open({ type: 'portfolio' })}>
              <Plus />
              Novo portfólio
            </button>
          }
          cols={[
            ['Nome da BM', (b) => b.name],
            ['ID da BM', (b) => b.external_id || 'Não informado'],
            ['Contas conectadas', (b) => s.accounts.filter((a) => a.portfolio_id === b.id).length],
            [
              'Ações',
              () => '',
              (b) =>
                s.manager && b.owner_id !== s.manager.id ? (
                  'Somente leitura'
                ) : (
                  <button
                    title="Editar portfólio"
                    onClick={() => open({ type: 'portfolio', id: b.id })}
                  >
                    <Pencil />
                  </button>
                ),
              'stickyCell',
            ],
          ]}
        />
      )}
      {directory && member && (
        <section className="card block">
          <div className="between">
            <h2>
              <ManagerName member={member} showAvatar />
            </h2>
            <button className="textBtn" onClick={() => pick('')}>
              Fechar detalhes
            </button>
          </div>
          <p>
            {member.email} · {accounts.length} contas · {fmt(sum(rows))} no período{' '}
            {avg && ' · ' + fmt(avg.daily) + '/dia'}
          </p>
          <p>
            Claude ·{' '}
            {member.revoked
              ? 'Acesso revogado'
              : member.last_call
                ? 'Última chamada em ' + time(member.last_call)
                : 'Sem chamadas registradas'}
          </p>
          <div className="row">
            {accounts.map((a) => (
              <button
                key={a.id}
                className="btn"
                onClick={() => open({ type: 'detail', key: 'accounts', id: a.id })}
              >
                {a.name} · {find(s.portfolios, a.portfolio_id)?.name || 'Sem BM'}
              </button>
            ))}
          </div>
          <div className="row">
            <button className="btn" onClick={() => open({ type: 'list', title: member.name, rows })}>
              Ver lançamentos
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                if (
                  confirm(
                    'Alterar o acesso de ' +
                      member.name +
                      ' no painel e no Claude para ' +
                      (member.read_only ? 'edição?' : 'somente leitura?'),
                  )
                )
                  save({ action: 'permission', id: member.id, readOnly: !member.read_only }, false)
              }}
            >
              {member.read_only ? 'Permitir edição' : 'Restringir à leitura'}
            </button>
          </div>
          <Evolution
            rows={rows}
            prev={filterRows(s, s.expenses.filter(active), {
              ...f,
              ...previous(f),
              manager_id: [selected],
            })}
            forced="Total"
          />
          <Activities key={selected} id={selected} />
        </section>
      )}
      {directory && !s.manager && (
        <Table
          title="Gestores e usuários"
          rows={s.members}
          exp={false}
          empty="Os novos cadastros aparecerão aqui."
          cols={[
            [
              'Nome',
              (m) => m.name,
              (m) =>
                m.kind === 'gestor' ? (
                  <button className="textBtn" onClick={() => pick(m.id)}>
                    <ManagerName member={m} showAvatar />
                  </button>
                ) : (
                  m.name
                ),
            ],
            [
              'Acesso',
              (m) =>
                m.kind !== 'gestor' ? 'Sem dados financeiros' : m.read_only ? 'Leitura' : 'Edição',
            ],
            ['Perfil', (m) => (m.kind === 'gestor' ? 'Gestor' : 'Outro')],
            ['E-mail de cadastro', (m) => m.email],
            ['Identificador', (m) => m.id.slice(0, 8).toUpperCase()],
            ['Contas', (m) => s.accounts.filter((a) => a.manager_id === m.id).length],
            [
              'Ações',
              () => '',
              (m) =>
                m.kind === 'gestor' && (
                  <button title="Vincular contas" onClick={() => open({ type: 'manager', id: m.id })}>
                    <Pencil />
                  </button>
                ),
              'stickyCell',
            ],
          ]}
        />
      )}
    </>
  )
}
const actions: Record<string, string> = {
  ledgerAdd: 'Registro financeiro incluído',
  ledgerArchive: 'Situação financeira alterada',
  syncAds: 'Campanhas sincronizadas',
  schedule: 'Fechamentos configurados',
  productLink: 'Produto vinculado à conta',
  mcp: 'Chamada do Claude',
  save: 'Cadastro atualizado',
  expense: 'Lançamento salvo',
  manager: 'Vínculo de gestor',
  portfolio: 'Portfólio alterado',
  bulk: 'Alteração em massa',
  archive: 'Arquivamento ou restauração',
  copy: 'Mês duplicado',
  permission: 'Permissão alterada',
  settings: 'Preferências alteradas',
  avatar: 'Avatar do perfil alterado',
  commit: 'Importação confirmada',
  validate: 'Prévia de importação',
  undo: 'Importação desfeita',
  deleteSync: 'Sincronização excluída',
  revoke: 'Acesso do Claude alterado',
  merge: 'Categorias mescladas',
}
export function Activities({ id }: { id?: string }) {
  const { s, time } = usePanel()
  const [offset, page] = useState(0),
    [rows, set] = useState<{ actor: string; action: string; created_at: string }[]>([]),
    [error, fail] = useState('')
  useEffect(() => {
    let live = true
    fail('')
    set([])
    api({ action: 'activities', offset, id })
      .then((r) => {
        if (live) set(r)
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
    return () => {
      live = false
    }
  }, [id, offset, s.version])
  return (
    <Table
      title={'Atividades · página ' + (offset / 50 + 1)}
      limit={50}
      rows={rows.slice(0, 50)}
      empty={error || 'Sem atividades registradas'}
      tools={
        <>
          <button className="btn" disabled={!offset} onClick={() => page(offset - 50)}>
            Anterior
          </button>
          <button className="btn" disabled={rows.length <= 50} onClick={() => page(offset + 50)}>
            Próxima
          </button>
        </>
      }
      cols={[
        ['Quando', (r) => time(r.created_at)],
        [
          'Usuário',
          (r) =>
            r.actor === 'admin'
              ? 'Administrador'
              : (r.actor.startsWith('oauth:') ? 'Claude · ' : '') +
                (s.members.find((m) => r.actor.endsWith(m.id))?.name || 'Sistema'),
        ],
        ['Ação', (r) => actions[r.action] || r.action.replaceAll('_', ' ')],
      ]}
    />
  )
}
export function LinksForm({ modal }: { modal: Modal }) {
  const { s, save, busy, close } = usePanel()
  const manager = modal.type === 'manager'
  const field = manager ? 'manager_id' : 'portfolio_id'
  const profile = manager ? find(s.members, modal.id) : undefined
  const bm = manager ? undefined : find(s.portfolios, modal.id)
  const platform = manager ? profile?.platform_id : s.platforms.find((p) => p.code === 'meta_ads')?.id
  const [previous] = useState(() =>
    s.accounts.filter((a) => modal.id && a[field] === modal.id).map((a) => a.id),
  )
  const [selected, set] = useState(previous)
  const items = s.accounts.filter(
    (a) => a.platform_id === platform && (!a.archived_at || previous.includes(a.id)),
  )
  items.sort(
    (a, b) =>
      Number(previous.includes(b.id)) - Number(previous.includes(a.id)) ||
      Number(!!a[field]) - Number(!!b[field]) ||
      a.name.localeCompare(b.name, 'pt-BR', { numeric: true }),
  )
  const adding = manager && selected.some((id) => !previous.includes(id))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        save({
          action: modal.type,
          id: modal.id,
          accounts: selected,
          previous,
          name: data.get('name'),
          external_id: String(data.get('external_id') || '').trim() || null,
        })
      }}
    >
      {profile ? (
        <div className="profileNote">
          <b>
            <ManagerName member={profile} />
          </b>
          <p>{profile.email}</p>
          <p>
            Identificador · <b>{profile.id.slice(0, 8).toUpperCase()}</b>
          </p>
          <p>
            Confira o identificador diretamente com o gestor. Ele poderá consultar e editar todos os
            gastos das contas selecionadas, inclusive os anteriores ao vínculo.
          </p>
        </div>
      ) : (
        <>
          <label>
            Nome da BM
            <input name="name" required maxLength={160} defaultValue={bm?.name} />
          </label>
          <label>
            ID da BM
            <input
              name="external_id"
              inputMode="numeric"
              pattern="[0-9]+"
              maxLength={160}
              placeholder="Informe o ID empresarial"
              defaultValue={bm?.external_id || ''}
            />
          </label>
        </>
      )}
      <fieldset>
        <legend>
          Contas de anúncios · {selected.length}{' '}
          {selected.length === 1 ? 'selecionada' : 'selecionadas'}
        </legend>
        <div className="linkList">
          {!items.length && <p>Nenhuma conta cadastrada nesta plataforma.</p>}
          {items.map((a) => {
            const other = a[field] && a[field] !== modal.id
            const owner = manager ? find(s.members, a.manager_id) : find(s.portfolios, a.portfolio_id)
            return (
              <label className="check" key={a.id}>
                <input
                  type="checkbox"
                  disabled={!!other}
                  checked={selected.includes(a.id)}
                  onChange={(e) =>
                    set(e.target.checked ? [...selected, a.id] : selected.filter((x) => x !== a.id))
                  }
                />
                <span>
                  {a.name}
                  <small>
                    {a.external_id}
                    {other ? ' · Vinculada a ' + owner?.name : ''}
                  </small>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
      <p>
        {manager
          ? 'Ao desmarcar, o gestor perde acesso à conta.'
          : 'Desmarcar remove a conta deste portfólio e mantém os lançamentos e o gestor.'}
      </p>
      {adding && (
        <label className="check">
          <input type="checkbox" required />
          Conferi a identidade do gestor e autorizo o acesso ao histórico.
        </label>
      )}
      <footer>
        <button type="button" className="btn" disabled={busy} onClick={close}>
          Cancelar
        </button>
        <button className="btn primary" disabled={busy}>
          Salvar
        </button>
      </footer>
    </form>
  )
}
