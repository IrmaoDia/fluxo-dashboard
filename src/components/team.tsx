'use client'
import { useState } from 'react'
import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { find, type Member } from '@/lib/domain'
import { Logo } from './dashboard'
import { Table, usePanel, type Modal } from './shared'

export function ManagerName({ member }: { member?: Member }) {
  const { s } = usePanel()
  const p = find(s.platforms, member?.platform_id)
  return (
    <span className="memberName">
      {p && <Logo code={p.code} />}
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

export function TeamSettings() {
  const { s, open } = usePanel()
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
      {(!s.manager || s.platforms[0]?.code === 'meta_ads') && (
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
      {!s.manager && (
        <Table
          title="Gestores e usuários"
          rows={s.members}
          exp={false}
          empty="Os novos cadastros aparecerão aqui."
          cols={[
            ['Nome', (m) => m.name, (m) => <ManagerName member={m} />],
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
