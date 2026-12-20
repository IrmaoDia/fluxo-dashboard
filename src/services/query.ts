import { db, workspace } from './db'
import { Filter } from '@/lib/finance'
import { ensure } from '@/lib/domain'
export async function queryExpenses(
  f: Filter,
  managerId?: string,
  pending = false,
  page?: { page: number; page_size: number },
) {
  ensure(f.from <= f.to, 'Período inválido.')
  const sql = db()
  const scope = sql`from fluxo.expenses e join fluxo.accounts a on a.workspace_id=e.workspace_id and a.id=e.account_id
 join fluxo.categories c on c.workspace_id=e.workspace_id and c.id=e.category_id
 where e.workspace_id=${workspace} and not e.draft and e.archived_at is null
 and e.date between ${f.from} and ${f.to} and e.currency=${f.currency}
 and (e.granularity<>'monthly_snapshot' or (e.date+interval '1 month - 1 day')::date<=${f.to})
 ${managerId ? sql`and a.manager_id=${managerId}` : sql``}
 ${pending ? sql`and c.role='pending'` : sql``}
 ${f.account_id?.length ? sql`and e.account_id=any(${f.account_id}::uuid[])` : sql``}
 ${f.platform?.length ? sql`and a.platform_id=any(${f.platform}::uuid[])` : sql``}
 ${f.category_id?.length ? sql`and e.category_id=any(${f.category_id}::uuid[])` : sql``}
 ${f.source?.length ? sql`and e.source=any(${f.source}::text[])` : sql``}
 ${f.tag?.length ? sql`and e.tag_ids && ${f.tag}::uuid[]` : sql``}`
  return sql.begin('isolation level repeatable read read only', async (tx) => {
    const [r] =
      await tx`select count(*)::int as count,coalesce(sum(e.amount_minor),0)::text as total ${scope}`
    const total = Number(r.total)
    ensure(Number.isSafeInteger(total), 'Reduza o período.')
    const records = page
      ? await tx`select e.* ${scope} order by e.date desc,e.created_at desc,e.id limit ${page.page_size} offset ${(page.page - 1) * page.page_size}`
      : []
    return { records, count: r.count, total }
  })
}
