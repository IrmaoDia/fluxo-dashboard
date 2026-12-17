'use client'
import { useRouter } from 'next/navigation'
import { useState, useEffect } from 'react'
import type { personalView } from '@/services/team'
import { brand } from '@/config/brand'
import { money, periods, range, today } from '@/lib/finance'
import { SignOut } from './access'
import { Logo } from './dashboard'

export function Personal({ profile, expenses }: NonNullable<Awaited<ReturnType<typeof personalView>>>) {
  const router = useRouter()
  useEffect(() => {
    function refresh() {
      if (!document.hidden) router.refresh()
    }
    const timer = setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [router])
  const [period, choose] = useState('Mês atual')
  const { from, to } = range(period, today(profile.timezone))
  const rows = expenses.filter((x) => x.date >= from && x.date <= to)
  const totals = Array.from(new Set(rows.map((x) => x.currency)), (currency) =>
    money(
      rows.reduce((n, x) => (x.currency === currency ? n + x.amount_minor : n), 0),
      currency,
    ),
  )
  return (
    <main className="personal">
      <div className="toolbar">
        <div className="accessBrand">
          <img src={brand.logo} alt="" />
          {brand.name}
        </div>
        <SignOut />
      </div>
      <section className="card block">
        <div className="toolbar">
          <div>
            <h1>{profile.name}</h1>
            <span className="memberName">
              <Logo code={profile.code} />
              {profile.platform} · {profile.kind === 'gestor' ? 'Gestor' : 'Outro'}
            </span>
          </div>
          {profile.kind === 'gestor' && (
            <select aria-label="Período" value={period} onChange={(e) => choose(e.target.value)}>
              {periods
                .filter(
                  (p) =>
                    !['Personalizado', 'Hoje', 'Ontem', 'Últimos 7 dias', 'Últimos 30 dias'].includes(
                      p,
                    ),
                )
                .map((p) => (
                  <option key={p}>{p}</option>
                ))}
            </select>
          )}
        </div>
        <p>
          Identificador do perfil · <b>{profile.id.slice(0, 8).toUpperCase()}</b>
        </p>
        {profile.kind === 'gestor' ? (
          <>
            <p>Meu investimento</p>
            <h2>{totals.join(' · ') || money(0)}</h2>
            {!rows.length && (
              <p>
                {expenses.length
                  ? 'Nenhum lançamento neste período.'
                  : 'Sem gastos disponíveis. Informe o identificador ao administrador para conferir o vínculo das suas contas.'}
              </p>
            )}
          </>
        ) : (
          <p>Seu cadastro foi concluído. O perfil Outro não tem acesso a gastos.</p>
        )}
      </section>
      {!!rows.length && (
        <section className="card tableCard">
          <div className="heading">
            <h2>Meus lançamentos</h2>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {['Data', 'Conta', 'Campanha', 'Valor'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((x, i) => (
                  <tr key={i}>
                    <td>
                      {(x.granularity === 'monthly_snapshot' ? x.date.slice(0, 7) : x.date)
                        .split('-')
                        .reverse()
                        .join('/')}
                    </td>
                    <td>{x.account}</td>
                    <td>{x.campaign}</td>
                    <td className="num">{money(x.amount_minor, x.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  )
}
