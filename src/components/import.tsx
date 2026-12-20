import { useEffect, useState } from 'react'
import { api, download, Table, Modal, usePanel, Choice } from './shared'
import { toast } from 'sonner'
import { currencies } from '@/lib/domain'

export function ImportForm() {
  const { s, f, save, busy } = usePanel()
  const [currency, set] = useState(f.currency),
    [unit, choose] = useState('Diária'),
    [preview, show] = useState<any>(),
    [loading, start] = useState(false)
  async function load(file: File) {
    start(true)
    try {
      if (file.size > 2097152) throw Error('Limite de 2 MB por arquivo.')
      let lines: string[][]
      if (file.name.toLowerCase().endsWith('.xlsx')) {
        const { readSheet } = await import('read-excel-file/browser')
        lines = (await readSheet(file)).map((row) =>
          row.map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? ''))),
        )
      } else {
        const { parse } = await import('papaparse')
        lines = parse<string[]>(await file.text(), { skipEmptyLines: 'greedy' }).data
      }
      const header = lines.shift()!.map((s) => s.trim())
      const records = lines.map((row) => {
        const v = Object.fromEntries(header.map((k, i) => [k, row[i]?.trim() || undefined]))
        return {
          ...v,
          currency: v.currency || currency,
          tags: v.tags?.split('|').filter(Boolean),
          amount_minor: v.amount_minor ? Number(v.amount_minor) : undefined,
        }
      })
      const dates = records.map((x) => String((x as any).date)).sort()
      if (!records.length || records.length > 2000) throw Error('Envie entre 1 e 2000 linhas.')
      const data = {
        source: 'arquivo',
        external_source: 'arquivo',
        currency,
        timezone: s.settings.timezone,
        period_start: dates[0],
        period_end: dates.at(-1),
        records,
        granularity: unit === 'Diária' ? 'daily_campaign' : 'monthly_snapshot',
      }
      show(await api({ action: 'validate', data }))
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      start(false)
    }
  }
  return (
    <div className="stack">
      {!preview ? (
        <>
          <p>
            Envie um CSV ou XLSX com até 2000 linhas de uma única moeda. Use datas AAAA-MM-DD, IDs em
            texto, valor em centavos e tags separadas por |.
          </p>
          <button
            className="btn"
            onClick={() =>
              download(
                new Blob([
                  'date;platform;account_external_id;account_name;campaign_external_id;campaign_name;category;amount_minor;currency;tags\r\n',
                ]),
                'modelo.csv',
              )
            }
          >
            Baixar modelo CSV
          </button>
          <div className="row">
            <Choice value={unit} onChange={choose} items={['Diária', 'Mensal acumulada']} />
            <Choice value={currency} onChange={set} items={[...currencies]} />
          </div>
          <input
            type="file"
            accept=".csv,.xlsx"
            disabled={loading}
            onChange={(e) => {
              if (e.target.files?.[0]) load(e.target.files[0])
            }}
          />
          {loading && <p>Validando…</p>}
        </>
      ) : (
        <>
          <h2>Prévia · {preview.received} registros</h2>
          <p>
            {preview.created} novos · {preview.updated} atualizados · {preview.unchanged} inalterados ·{' '}
            {preview.errors} erros · {preview.pending_classification} pendências
          </p>
          {Object.entries(preview.totals).map(([c, n]) => (
            <strong key={c}>
              {(Number(n) / 100).toLocaleString('pt-BR', { style: 'currency', currency: c })}
            </strong>
          ))}
          {preview.items
            .filter((x: any) => x.error)
            .map((x: any) => (
              <p key={x.index}>
                Linha {x.index + 1} • {x.error}
              </p>
            ))}
          <button className="btn" onClick={() => show(null)}>
            Outro arquivo
          </button>
          <button
            className="btn primary"
            disabled={busy || !!preview.errors}
            onClick={() =>
              save({ action: 'commit', key: preview.validation_id, id: preview.validation_id })
            }
          >
            Confirmar importação
          </button>
        </>
      )}
    </div>
  )
}
export function HistoryDrawer({ modal: m }: { modal: Modal }) {
  const { save, fmt, time, s } = usePanel()
  const [result, show] = useState<any>()
  useEffect(() => {
    api({ action: m.type === 'history' ? 'history' : 'detail', id: m.id })
      .then(show)
      .catch((e) => toast.error(e.message))
  }, [m])
  if (!result) return <p>Carregando…</p>
  if (m.type === 'history')
    return (
      <div className="stack">
        {result.map((r: any) => (
          <div className="card block" key={r.id}>
            <b>
              {time(r.created_at)} · Versão {r.after_data.version}
            </b>
            <p>
              {r.before_data ? fmt(r.before_data.amount_minor, r.before_data.currency) + ' → ' : ''}
              {fmt(r.after_data.amount_minor, r.after_data.currency)} · {r.after_data.campaign_name} ·{' '}
              {s.categories.find((x) => x.id === r.after_data.category_id)?.name}
            </p>
            <details>
              <summary>Ver alterações</summary>
              <pre>{JSON.stringify({ anterior: r.before_data, atual: r.after_data }, null, 2)}</pre>
            </details>
          </div>
        ))}
      </div>
    )
  const status: Record<string, string> =
    result.status === 'Falha' || result.status === 'Aguardando revisão'
      ? { created: 'Não gravado', updated: 'Não gravado', unchanged: 'Não gravado', error: 'Erro' }
      : { created: 'Novo', updated: 'Atualizado', unchanged: 'Inalterado', error: 'Erro' }
  const items = result.preview.items.map((x: any) => ({ ...result.payload.records[x.index - 1], ...x }))
  return (
    <div className="stack">
      {result.preview.error && <p className="notice">{result.preview.error}</p>}
      <p>
        {result.status} · {result.summary.duplicates} duplicidades · {result.summary.errors} erros
      </p>
      <Table<any>
        title="Registros recebidos"
        rows={items}
        cols={[
          ['Campanha', (x) => String(x.campaign_name || '—')],
          ['Data', (x) => String(x.date || '—')],
          ['Conta', (x) => String(x.account_external_id || '—')],
          ['Resultado', (x) => status[x.status]],
          ['Anterior', (x) => (x.previous == null ? '—' : fmt(x.previous, x.currency))],
          ['Atual', (x) => (x.error ? '—' : fmt(x.amount_minor, x.currency))],
          ['Pendente', (x) => (x.pending ? 'Sim' : 'Não')],
          ['Erro', (x) => x.error || '—'],
        ]}
      />
      {result.editable &&
        result.status.startsWith('Concluído') &&
        !!(result.summary.created + result.summary.updated) && (
          <button
            className="btn"
            onClick={() => {
              if (confirm('Desfazer os valores desta importação? Novos lançamentos serão arquivados.'))
                save({ action: 'undo', id: m.id })
            }}
          >
            Desfazer importação
          </button>
        )}
    </div>
  )
}
