import { db, read, workspace, write } from './db'
import { saveLinks } from './team'
import { mutate } from './expenses'
import { validate, commit, undo, deleteSync } from './imports'
import { ensure, text, uuid } from '@/lib/domain'
export async function detail(id: string) {
  const [row] =
    await db()`select b.*,v.preview,v.payload from fluxo.batches b join fluxo.validations v on b.validation_id=v.id and b.workspace_id=v.workspace_id where b.id=${id} and b.workspace_id=${workspace}`
  ensure(row, 'Importação inexistente.')
  return row
}
export async function admin(body: Record<string, unknown>) {
  const action = text.parse(body.action)
  switch (action) {
    case 'manager':
    case 'portfolio':
      return write('admin', action, (c) => saveLinks(c, body))
    case 'history':
      return db()`select * from fluxo.revisions where workspace_id=${workspace} and expense_id=${uuid.parse(body.id)} order by created_at desc`
    case 'detail':
      return detail(uuid.parse(body.id))
    case 'backup':
      return db().begin('isolation level repeatable read read only', async (tx) => {
        const data: Record<string, unknown> = {}
        for (const key of [
          'workspaces',
          'platforms',
          'products',
          'members',
          'portfolios',
          'accounts',
          'categories',
          'rules',
          'tags',
          'expenses',
          'batches',
          'validations',
          'revisions',
          'events',
        ])
          data[key] =
            await tx`select * from fluxo.${tx(key)} where ${tx(key === 'workspaces' ? 'id' : 'workspace_id')}=${workspace}`
        return data
      })
    case 'validate':
      return write('admin', action, (c) => validate(c, body.data))
    case 'commit':
      return write('admin', action, (c) => commit(c, uuid.parse(body.id), text.parse(body.key)))
    case 'undo':
      return write('admin', action, (c) => undo(c, uuid.parse(body.id)))
    case 'deleteSync':
      return write('admin', action, (c) => deleteSync(c, uuid.parse(body.id)))
    default:
      return write('admin', action, (c) => mutate(c, body))
  }
}
export async function state(version: string | null) {
  if (version) {
    const [w] = await db()`select version,last_call from fluxo.workspaces where id=${workspace}`
    if (String(w.version) + '-' + (w.last_call ? Date.parse(w.last_call) : 0) === version) return null
  }
  return read()
}
export async function limitedBody(req: Request) {
  ensure(req.headers.get('content-type')?.toLowerCase().startsWith('application/json'), 'Envie JSON.')
  const reader = req.body?.getReader()
  ensure(reader, 'Corpo ausente.')
  const parts: Uint8Array[] = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > 1048576) {
      await reader.cancel()
      throw new RangeError()
    }
    parts.push(value)
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'))
}
