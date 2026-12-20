'use client'
import Link from './panel-link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, useMemo, Fragment, useImperativeHandle, type Ref } from 'react'
import { Toaster, toast } from 'sonner'
import * as Dialog from '@radix-ui/react-dialog'
import {
  PanelLeft,
  Bell,
  Sun,
  Moon,
  Search,
  Plus,
  CalendarDays,
  SlidersHorizontal,
  X,
  UserRound,
  Menu,
  Clock3,
  Building2,
} from 'lucide-react'
import { alerts } from '@/lib/alerts'
import { pages } from '@/config/pages'
import { brand } from '@/config/brand'
import { State, origins } from '@/lib/domain'
import { Filter, today, range, periods, money, active } from '@/lib/finance'
import { api, Context, Modal, Choice, usePanel } from './shared'
import { TeamSettings, Activities } from './team'
import { Ledger } from './ledger'
import { Dashboard } from './dashboard'
import { Records, Reports, Catalogs, Syncs, Integrations, Settings } from './pages'
import { Forms } from './forms'
import { SignOut } from './access'
import avatars from '../../public/avatars/avatars.json'
import { AvatarSettings } from './avatar-picker'
const subtitles: Record<string, string> = {
  '/financeiro': 'Compare receitas, investimento em mídia e despesas adicionais.',
  '/gestores': 'Selecione o nome do gestor para consultar contas, acessos e atividade.',
  '/atividades': 'Histórico de ações da equipe e do Claude.',
  '/lancamentos': 'Consulte, classifique e organize os investimentos.',
  '/relatorios': 'Analise e compare seus investimentos em anúncios.',
  '/contas': 'Gerencie as contas usadas nas suas campanhas.',
  '/tags': 'Organize categorias, tags adicionais e regras de classificação.',
  '/integracoes': 'Gerencie a conexão do Claude com o seu workspace.',
  '/sincronizacoes': 'Acompanhe as importações e confira cada alteração.',
  '/configuracoes': 'Personalize seu workspace e as preferências do painel.',
}
type Pref = { f: Filter; period: string }
type DialogActions = { open: (modal: Modal) => void; close: () => void }
export default function Panel({
  authenticated,
  managerName,
  managerId,
}: {
  authenticated: boolean
  managerName?: string
  managerId?: string
}) {
  const [dark, setDark] = useState(false)
  const notifications = useRef<HTMLDetailsElement>(null)
  const profileKey = 'fluxo:profile:' + (managerId || 'admin')
  const [localPhoto, photo] = useState('')
  async function saveAvatar(src: string, id?: string) {
    if (!managerId && (id || s?.adminAvatar)) {
      const result = await save({ action: 'avatar', id: id ?? null }, false)
      if (!result?.ok) return
    }
    try {
      if (src) localStorage.setItem(profileKey, src)
      else localStorage.removeItem(profileKey)
      photo(src)
    } catch {
      toast.error('Não foi possível salvar a foto neste navegador.')
    }
  }
  function changeTheme(enabled: boolean) {
    setDark(enabled)
    localStorage.setItem(profileKey + ':dark', enabled ? '1' : '0')
  }
  useEffect(() => {
    setDark(localStorage.getItem(profileKey + ':dark') === '1')
    photo(localStorage.getItem(profileKey) || '')
  }, [profileKey])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    return () => document.documentElement.classList.remove('dark')
  }, [dark])
  const pathname = usePathname()
  const page = pages.find((p) => p.path === pathname && (!p.admin || !managerId)) || pages[0]
  const path = page.path
  const selectedManager = useSearchParams().get('id') || ''
  const lastPath = useRef(path)
  const dialogs = useRef<DialogActions>(null)
  const [s, setState] = useState<State>(),
    [pref, setPref] = useState<Pref>(),
    [small, collapse] = useState(false),
    [mobile, show] = useState(false),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  const current = avatars.find((a) => (managerId ? a.src === localPhoto : a.id === s?.adminAvatar))
  const avatar = current?.src || localPhoto
  const lock = useRef(false),
    version = useRef(''),
    isLoading = useRef(false),
    polling = useRef(false),
    seq = useRef(0)
  const open = (m: Modal) => dialogs.current?.open(m),
    close = () => dialogs.current?.close()
  function defaults(state: State, p = state.settings.period) {
    return {
      period: p,
      f: { ...range(p, today(state.settings.timezone)), currency: state.settings.currency },
    }
  }
  const filterKey = (state?: State) =>
    state?.manager ? `fluxo:filters:${state.manager.id}` : 'fluxo:filters'
  function change(v: Pref) {
    setPref(v)
    sessionStorage.setItem(filterKey(s), JSON.stringify(v))
  }
  async function load(poll = false, reset = false) {
    if (poll && (polling.current || isLoading.current)) return
    if (!poll) isLoading.current = true
    if (poll) polling.current = true
    const id = ++seq.current
    try {
      const state: State = await api(undefined, poll ? version.current : '')
      if (id !== seq.current) return
      fail('')
      if (!state) return
      if (state.manager?.id !== managerId) {
        window.location.reload()
        return
      }
      version.current =
        (managerId ? managerId + '-' : '') +
        state.version +
        '-' +
        (state.integration.last ? Date.parse(state.integration.last) : 0)
      setState(state)
      if (reset) change(defaults(state))
      else
        setPref((cur) => {
          if (cur) return cur
          try {
            const saved: Pref | null = JSON.parse(sessionStorage.getItem(filterKey(state)) || 'null')
            if (!saved) return defaults(state)
            if (saved.period !== 'Personalizado')
              Object.assign(saved.f, range(saved.period, today(state.settings.timezone)))
            return saved
          } catch {
            return defaults(state)
          }
        })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      if (poll) polling.current = false
      if (!poll && id === seq.current) isLoading.current = false
    }
  }
  useEffect(() => {
    collapse(localStorage.getItem('fluxo:small') === '1')
    load()
    const tick = setInterval(() => {
      if (!document.hidden && !lock.current && !isLoading.current) load(true)
    }, 30000)
    function refresh() {
      if (!lock.current) load(true)
    }
    window.addEventListener('focus', refresh)
    function dismissOutside(event: Event) {
      const panel = notifications.current
      if (panel?.open && !event.composedPath().includes(panel)) panel.open = false
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('focusin', dismissOutside, true)
    function key(e: KeyboardEvent) {
      const panel = notifications.current
      if (e.key === 'Escape' && panel?.open) {
        panel.open = false
        panel.querySelector('summary')?.focus()
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        open({ type: 'search' })
      }
      if (e.key === 'Escape') show(false)
    }
    window.addEventListener('keydown', key)
    return () => {
      clearInterval(tick)
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('focusin', dismissOutside, true)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    if (lastPath.current === path) return
    lastPath.current = path
    if (notifications.current) notifications.current.open = false
    show(false)
    if (authenticated && !lock.current) load(true)
  }, [path])
  async function save(data: object, dismiss = true) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      const r = await api(data)
      await load(false, 'action' in data && data.action === 'settings')
      if (dismiss) close()
      if (r?.success === false)
        toast.error(r.error || 'Importação não concluída. Consulte o histórico.')
      else
        toast.success(
          'action' in data && data.action === 'deleteSync'
            ? 'Sincronização excluída.'
            : 'Alterações salvas.',
        )
      return r
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  const f = pref?.f,
    period = pref?.period || ''
  const toggle = () => {
    collapse(!small)
    localStorage.setItem('fluxo:small', small ? '0' : '1')
  }
  const time = (v: string) =>
    new Date(v).toLocaleString('pt-BR', {
      timeZone: s?.settings.timezone,
      dateStyle: 'short',
      timeStyle: 'short',
    })
  const date = (v: string) =>
    s?.settings.date_format === 'AAAA-MM-DD' ? v : v.split('-').reverse().join('/')
  const last = s?.batches.find((b) => b.status.startsWith('Concluído'))
  const status = last
    ? 'Última importação via ' + origins[last.source] + ' em ' + time(last.created_at)
    : 'Nenhuma importação realizada.'
  const pendingId = s?.categories.find((c) => c.role === 'pending')?.id
  const unclassified = useMemo(
    () => s?.expenses.filter((x) => active(x) && x.category_id === pendingId).length,
    [s, pendingId],
  )
  const currency = f?.currency
  const notices = useMemo(() => (s && currency ? alerts(s, currency) : []), [s, currency])
  const financial = ['/', '/lancamentos', '/relatorios', '/gestores'].includes(path)
  return (
    <div
      className={`shell ${small ? 'collapsed' : ''} ${mobile ? 'mobileOpen' : ''} ${s?.settings.compact ? 'compact' : ''}`}
    >
      <Toaster theme={dark ? 'dark' : 'light'} richColors position="top-center" closeButton />
      {mobile && <button aria-label="Fechar menu" className="backdrop" onClick={() => show(false)} />}
      <aside>
        <div className="logo">
          <Link href="/">
            <img src={brand.logo} alt="" />
            <strong>{brand.name}</strong>
          </Link>
          <button className="icon" aria-label="Recolher menu" onClick={toggle}>
            <PanelLeft />
          </button>
        </div>
        <div className="workspace">
          <span>
            <Building2 />
          </span>
          <div>
            <small>Workspace</small>
            <b>{s?.settings.name || brand.name}</b>
          </div>
        </div>
        <nav>
          {pages
            .filter((p) => p.path !== '/sincronizacoes' && (!p.admin || !managerId))
            .map(({ path: href, name, icon: Icon, group }) => (
              <Fragment key={href}>
                {group && <h3>{group}</h3>}
                <Link
                  aria-label={name}
                  aria-current={path === href ? 'page' : undefined}
                  href={href}
                  title={name}
                  className={path === href ? 'active' : ''}
                  onClick={() => show(false)}
                >
                  <Icon />
                  <span>
                    {name}
                    {href === '/lancamentos' && !!unclassified && (
                      <b
                        className="rank"
                        style={{ padding: '2px 7px', marginLeft: 8 }}
                        title="Pendências de classificação"
                      >
                        {unclassified}
                      </b>
                    )}
                  </span>
                </Link>
              </Fragment>
            ))}
        </nav>
        <div className="user">
          <span>{avatar ? <img className="avatar" src={avatar} alt="" /> : <UserRound />}</span>
          <div>
            <b title={managerName}>{managerName || 'Administrador'}</b>
            {managerName && <small>Gestor · {s?.platforms[0]?.name}</small>}
            {authenticated ? <SignOut /> : <small>Modo local</small>}
          </div>
          <button
            type="button"
            role="switch"
            className="themeSwitch"
            aria-label="Tema escuro"
            aria-checked={dark}
            title={dark ? 'Ativar modo claro' : 'Ativar modo escuro'}
            onClick={() => changeTheme(!dark)}
          >
            <Sun aria-hidden="true" />
            <Moon aria-hidden="true" />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <button className="icon mobile" aria-label="Menu" onClick={() => show(true)}>
            <Menu />
          </button>
          {small && (
            <button className="icon desktop" aria-label="Expandir menu" onClick={toggle}>
              <PanelLeft />
            </button>
          )}
          <button className="quick" onClick={() => open({ type: 'search' })}>
            <Search />
            <span>Buscar no {brand.name}...</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="row">
            <details ref={notifications} className="more notices">
              <summary className="btn square" aria-label={'Notificações · ' + notices.length}>
                <Bell />
                {!!notices.length && <b>{notices.length}</b>}
              </summary>
              <div className="card stack">
                <h2>Notificações</h2>
                {!notices.length && <p>Nenhuma pendência.</p>}
                {notices.map(({ text, href }, i) => (
                  <Link
                    key={i}
                    className="result"
                    href={href}
                    onClick={(e) => e.currentTarget.closest('details')?.removeAttribute('open')}
                  >
                    {text}
                  </Link>
                ))}
              </div>
            </details>
            {s?.manager && !s.manager.read_only && (
              <button className="btn primary" onClick={() => open({ type: 'expense' })}>
                <Plus />
                Novo lançamento
              </button>
            )}
          </div>
        </header>
        {error && (
          <div className="notice">
            {error} <button onClick={() => load()}>Tentar novamente</button>
          </div>
        )}
        {!s || !f ? (
          <div className="skeleton" />
        ) : (
          <Context.Provider
            value={{
              s,
              f,
              period,
              open,
              close,
              busy,
              save,
              filter: (v) => change({ period, f: v }),
              setPeriod: (p) =>
                change({
                  period: p,
                  f: { ...f, ...(p === 'Personalizado' ? {} : range(p, today(s.settings.timezone))) },
                }),
              date,
              time,
              fmt: (v, c = f.currency) => money(v, c),
            }}
          >
            <div className="content" key={path}>
              <div className="pageTitle">
                <div>
                  <h1 aria-live="polite">{page.name}</h1>
                  <p>
                    {path === '/' && <Clock3 size={14} />}
                    {subtitles[path] || status}
                  </p>
                </div>
                {financial && (
                  <div className="row">
                    <Choice
                      value={period}
                      items={periods}
                      label="Período"
                      onChange={(p) =>
                        change({
                          period: p,
                          f: {
                            ...f,
                            ...(p === 'Personalizado' ? {} : range(p, today(s.settings.timezone))),
                          },
                        })
                      }
                      icon={<CalendarDays />}
                    />
                    <button className="btn" onClick={() => open({ type: 'filter' })}>
                      <SlidersHorizontal />
                      Filtros
                    </button>
                  </div>
                )}
              </div>
              {path === '/' && s.manager && !s.accounts.length && (
                <div className="card toolbar managerStart">
                  <p>
                    Cadastre sua primeira conta ou informe o identificador{' '}
                    <b>{s.manager.id.slice(0, 8).toUpperCase()}</b> ao administrador para vincular
                    contas existentes.
                  </p>
                  <button className="btn primary" onClick={() => open({ type: 'accounts' })}>
                    <Plus />
                    Nova conta
                  </button>
                </div>
              )}
              {s.manager?.read_only && (
                <p className="notice">
                  Seu perfil tem acesso de leitura. Para editar, fale com o administrador.
                </p>
              )}
              {financial && <Filters clear={() => change(defaults(s))} />}
              {path === '/' ? (
                <Dashboard />
              ) : path === '/lancamentos' ? (
                <Records />
              ) : path === '/relatorios' && !managerId ? (
                <Reports />
              ) : path === '/financeiro' && !managerId ? (
                <Ledger />
              ) : path === '/gestores' && !managerId ? (
                <TeamSettings key={selectedManager} directory initialManager={selectedManager} />
              ) : path === '/atividades' && !managerId ? (
                <Activities />
              ) : path === '/configuracoes' ? (
                <>
                  <Settings />
                  <section className="card block">
                    <h2>Meu perfil</h2>
                    <AvatarSettings
                      key={current?.id || (localPhoto ? 'photo' : 'blank')}
                      current={current?.id}
                      photo={localPhoto}
                      busy={busy}
                      onSave={(id) =>
                        saveAvatar(managerId ? avatars.find((a) => a.id === id)!.src : '', id)
                      }
                    />
                    <p className="avatarNote">
                      {managerId
                        ? 'As preferências do perfil ficam neste navegador.'
                        : 'O avatar acompanha sua conta. A foto enviada e o tema ficam neste navegador.'}
                    </p>
                    <div className="row">
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={dark}
                          onChange={(e) => changeTheme(e.target.checked)}
                        />
                        Modo escuro
                      </label>
                      <label>
                        Foto do perfil{' '}
                        <input
                          type="file"
                          disabled={busy}
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (!file) return
                            if (
                              file.size > 250000 ||
                              !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
                            )
                              return void toast.error('Use PNG, JPG ou WebP de até 250 KB.')
                            const reader = new FileReader()
                            reader.onload = () => saveAvatar(String(reader.result))
                            reader.onerror = () => toast.error('Não foi possível ler a imagem.')
                            reader.readAsDataURL(file)
                          }}
                        />
                      </label>
                      {avatar && (
                        <button className="btn" disabled={busy} onClick={() => saveAvatar('')}>
                          Remover foto
                        </button>
                      )}
                    </div>
                  </section>
                </>
              ) : path === '/integracoes' ? (
                <Integrations />
              ) : path === '/sincronizacoes' ? (
                <Syncs />
              ) : (
                <Catalogs key={path} initial={path === '/contas' ? 'accounts' : 'categories'} />
              )}
            </div>
            <PanelDialogs key={'dialogs:' + path} ref={dialogs} />
          </Context.Provider>
        )}
      </main>
    </div>
  )
}

function PanelDialogs({ ref }: { ref: Ref<DialogActions> }) {
  const { busy } = usePanel()
  const [stack, modal] = useState<Modal[]>([])
  const close = () => modal((v) => v.slice(0, -1))
  useImperativeHandle(ref, () => ({ open: (m) => modal((v) => [...v, m]), close }), [])
  return stack.map((m, i) => (
    <Dialog.Root
      key={i}
      open
      onOpenChange={(v) => {
        if (!v && !busy) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={
            'drawer ' + (['list', 'detail', 'batch', 'history'].includes(m.type) ? 'wide' : '')
          }
          aria-describedby={undefined}
        >
          <Dialog.Close aria-label="Fechar" className="icon close">
            <X />
          </Dialog.Close>
          <Forms modal={m} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  ))
}
export function options(s: State) {
  return {
    ...(!s.manager && {
      manager_id: [
        'Gestor',
        [...s.members.filter((m) => m.kind === 'gestor'), { id: 'unassigned', name: 'Sem gestor' }],
      ],
    }),
    category_id: ['Categoria', s.categories],
    source: ['Origem', Object.entries(origins).map(([id, name]) => ({ id, name }))],
    tag: ['Tag', s.tags],
  } as Record<string, [string, { id: string; name: string }[]]>
}
function Filters({ clear }: { clear: () => void }) {
  const { s, f, period, filter } = usePanel()
  // Permite limpar seleções feitas pelo gráfico ou salvas antes da mudança no formulário.
  const chipOptions = options(s)
  chipOptions.platform = ['Plataforma', s.platforms]
  chipOptions.account_id = ['Conta', s.accounts]
  const chips = Object.entries(chipOptions).flatMap(([k, [, items]]) =>
    items
      .filter((v) => ((f as any)[k] || []).includes(v.id))
      .map((v) => (
        <button
          key={v.id}
          onClick={() => filter({ ...f, [k]: (f as any)[k].filter((id: string) => id !== v.id) })}
        >
          {v.name}
          <X />
        </button>
      )),
  )
  if (f.currency !== s.settings.currency)
    chips.push(
      <button key="currency" onClick={() => filter({ ...f, currency: s.settings.currency })}>
        {f.currency}
        <X />
      </button>,
    )
  return (
    <>
      {period === 'Personalizado' && (
        <div className="row custom">
          <input
            type="date"
            value={f.from}
            max={f.to}
            onChange={(e) => e.target.value && filter({ ...f, from: e.target.value })}
          />
          até
          <input
            type="date"
            value={f.to}
            min={f.from}
            onChange={(e) => e.target.value && filter({ ...f, to: e.target.value })}
          />
        </div>
      )}
      {chips.length > 0 && (
        <div className="chips">
          {chips}
          <button onClick={clear}>Limpar filtros</button>
        </div>
      )}
      {s.expenses.some(
        (x) =>
          active(x) &&
          x.currency === f.currency &&
          x.granularity === 'monthly_snapshot' &&
          x.date.slice(0, 7) >= f.from.slice(0, 7) &&
          x.date.slice(0, 7) <= f.to.slice(0, 7) &&
          (x.date < f.from ||
            new Date(Date.UTC(+x.date.slice(0, 4), +x.date.slice(5, 7), 0)).toISOString().slice(0, 10) >
              f.to),
      ) && <div className="notice">Acumulados mensais só aparecem em meses completos.</div>}
    </>
  )
}
