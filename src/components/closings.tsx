'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { api, usePanel } from './shared'
import { money } from '@/lib/finance'
type Summary = {
  total_minor: number
  change: string
  currency: string
  pending_minor: number
  from: string
  to: string
  managers: { name: string; total_minor: number; change: string }[]
}
type Jobs = {
  list: string[]
  jobs: { key: string; status: string; created_at: string; result?: Summary }[]
}
export function Closings() {
  const { s, save, busy, time, date } = usePanel()
  const [data, set] = useState<Jobs>()
  useEffect(() => {
    let live = true
    api({ action: 'jobs' })
      .then((v) => {
        if (live) set(v)
      })
      .catch((e) => toast.error(e.message))
    return () => {
      live = false
    }
  }, [s.version])
  return (
    <details className="card block schedule">
      <summary className="textBtn">Fechamentos automáticos</summary>
      <p>
        Períodos encerrados, por moeda e gestor, sem os filtros da tela. A instalação local verifica a
        cada hora enquanto estiver ligada. Na nuvem, configure o agendador do servidor.
      </p>
      {data && (
        <form
          key={data.list.join()}
          onSubmit={async (e) => {
            e.preventDefault()
            const list = new FormData(e.currentTarget).getAll('frequency')
            if (await save({ action: 'schedule', list }, false))
              await save({ action: 'runJobs' }, false)
          }}
        >
          <div className="row">
            {['Diário', 'Semanal', 'Mensal'].map((freq) => (
              <label className="check" key={freq}>
                <input
                  type="checkbox"
                  name="frequency"
                  value={freq}
                  defaultChecked={data.list.includes(freq)}
                />
                {freq}
              </label>
            ))}
            <button className="btn" disabled={busy}>
              Salvar e gerar fechamentos
            </button>
          </div>
        </form>
      )}
      {data?.jobs.map(({ key, status, result: r, created_at }) => (
        <details className="block" key={key}>
          <summary>
            {key} · {status} · {time(created_at)}
          </summary>
          {r?.currency && (
            <>
              <h2>
                {s.settings.name} · {date(r.from)} – {date(r.to)}
              </h2>
              <p>
                {money(r.total_minor, r.currency)} · {r.change} no comparativo ·{' '}
                {money(r.pending_minor, r.currency)} a classificar
              </p>
              {r.managers.map((m, i) => (
                <p key={i}>
                  {m.name} · {money(m.total_minor, r.currency)} · {m.change}
                </p>
              ))}
              <button
                className="btn"
                onClick={(e) => {
                  const el = e.currentTarget.closest('details')!
                  el.classList.add('printing')
                  try {
                    window.print()
                  } finally {
                    el.classList.remove('printing')
                  }
                }}
              >
                Salvar fechamento em PDF
              </button>
            </>
          )}
        </details>
      ))}
    </details>
  )
}
