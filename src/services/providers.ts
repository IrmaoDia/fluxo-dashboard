import { ensure, day, recordSchema, uuid, type Catalog } from '@/lib/domain'
import { shift } from '@/lib/finance'
import { db, workspace, write } from './db'
import { commit, validate } from './imports'
type Account = Catalog['accounts'][number] & { code: string }

export function connected() {
  const env = process.env
  return {
    meta_ads: !!(env.META_ADS_TOKEN && env.META_ADS_VERSION),
    google_ads: !!(env.GOOGLE_ADS_TOKEN && env.GOOGLE_ADS_DEVELOPER_TOKEN && env.GOOGLE_ADS_VERSION),
    tiktok_ads: !!env.TIKTOK_ADS_TOKEN,
  }
}
async function request(url: string, headers: Record<string, string>, body?: object) {
  const response = await fetch(url, {
    headers,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
  })
  ensure(
    response.ok,
    'Falha na plataforma (' + response.status + '). Confira o acesso e a versão da API.',
  )
  return response.json()
}
export async function lookupAccount(platform: unknown, input: unknown) {
  const id = String(input).trim().replace(/^act_/, '').replaceAll('-', '')
  ensure(/^\d+$/.test(id), 'Informe o ID numérico da conta.')
  const [p] =
    await db()`select id,code from fluxo.platforms where workspace_id=${workspace} and id=${uuid.parse(platform)} and archived_at is null`
  ensure(
    p &&
      Object.hasOwn(connected(), p.code) &&
      connected()[p.code as keyof ReturnType<typeof connected>],
    'Conector indisponível.',
  )
  const env = process.env
  let data
  if (p.code === 'meta_ads') {
    ensure(/^v\d+\.\d+$/.test(env.META_ADS_VERSION!), 'Versão Meta inválida.')
    const x = await request(
      'https://graph.facebook.com/' +
        env.META_ADS_VERSION +
        '/act_' +
        id +
        '?fields=name,currency,timezone_name,account_status',
      { Authorization: 'Bearer ' + env.META_ADS_TOKEN },
    )
    data = {
      name: x.name,
      currency: x.currency,
      timezone: x.timezone_name,
      provider_status: String(x.account_status),
      status: x.account_status === 1 ? 'Ativa' : x.account_status === 2 ? 'Bloqueada' : 'Em análise',
    }
  } else if (p.code === 'google_ads') {
    ensure(/^v\d+$/.test(env.GOOGLE_ADS_VERSION!), 'Versão Google inválida.')
    const headers: Record<string, string> = {
      Authorization: 'Bearer ' + env.GOOGLE_ADS_TOKEN,
      'developer-token': env.GOOGLE_ADS_DEVELOPER_TOKEN!,
      'Content-Type': 'application/json',
    }
    if (env.GOOGLE_ADS_MANAGER_ID) headers['login-customer-id'] = env.GOOGLE_ADS_MANAGER_ID
    const r = await request(
      'https://googleads.googleapis.com/' +
        env.GOOGLE_ADS_VERSION +
        '/customers/' +
        id +
        '/googleAds:searchStream',
      headers,
      {
        query:
          'SELECT customer.descriptive_name, customer.currency_code, customer.time_zone, customer.status FROM customer LIMIT 1',
      },
    )
    const x = r[0]?.results?.[0]?.customer
    ensure(x, 'Conta indisponível.')
    data = {
      name: x.descriptiveName || id,
      currency: x.currencyCode,
      timezone: x.timeZone,
      provider_status: x.status,
      status: x.status === 'ENABLED' ? 'Ativa' : 'Em análise',
    }
  } else {
    const r = await request(
      'https://business-api.tiktok.com/open_api/v1.3/advertiser/info/?advertiser_ids=' +
        encodeURIComponent(JSON.stringify([id])),
      { 'Access-Token': env.TIKTOK_ADS_TOKEN! },
    )
    const x = r.data?.list?.[0]
    ensure(x && String(x.advertiser_id) === id, 'Conta indisponível.')
    data = {
      name: x.name,
      currency: x.currency,
      timezone: x.timezone,
      provider_status: x.status,
      status: x.status === 'STATUS_ENABLE' ? 'Ativa' : 'Em análise',
    }
  }
  return { ...data, platform_id: p.id, external_id: id }
}
export async function campaigns(account: Account, from: string, to: string) {
  day.parse(from)
  day.parse(to)
  ensure(from <= to && to <= shift(from, 30), 'Selecione entre 1 e 31 dias.')
  const env = process.env,
    code = account.code
  ensure(
    Object.hasOwn(connected(), code) && connected()[code as keyof ReturnType<typeof connected>],
    'Conector sem credenciais.',
  )
  const id = account.external_id.replace(/^act_/, '').replaceAll('-', '')
  ensure(/^\d+$/.test(id), 'ID de conta inválido.')
  const records: ReturnType<typeof recordSchema.parse>[] = []
  function add(
    date: string,
    campaign: string,
    name: string,
    amount: unknown,
    currency: string,
    micros = false,
  ) {
    ensure(currency === account.currency, 'Moeda da plataforma diferente da moeda da conta.')
    ensure(
      typeof amount === 'number' || (typeof amount === 'string' && /^\d+(\.\d+)?$/.test(amount)),
      'Valor inválido.',
    )
    const n = Math.round(Number(amount) * (micros ? 0.0001 : 100))
    ensure(Number.isSafeInteger(n) && n >= 0, 'Valor inválido.')
    const item = recordSchema.parse({
      platform: code,
      date,
      account_external_id: account.external_id,
      campaign_external_id: campaign,
      campaign_name: name,
      currency,
      amount_minor: n,
    })
    ensure(
      item.campaign_external_id && date >= from && date <= to,
      'Registro fora do período ou sem campanha.',
    )
    records.push(item)
    ensure(records.length <= 2000, 'Mais de 2.000 registros. Reduza o período.')
  }
  if (code === 'meta_ads') {
    const version = env.META_ADS_VERSION!
    ensure(/^v\d+\.\d+$/.test(version), 'Versão Meta inválida.')
    const params = new URLSearchParams({
      time_range: JSON.stringify({ since: from, until: to }),
      time_increment: '1',
      level: 'campaign',
      fields: 'date_start,campaign_id,campaign_name,spend,account_currency',
      limit: '500',
    })
    for (let page = 0; page < 20; page++) {
      const r = await request(
        'https://graph.facebook.com/' + version + '/act_' + id + '/insights?' + params,
        { Authorization: 'Bearer ' + env.META_ADS_TOKEN },
      )
      ensure(Array.isArray(r.data), 'Resposta Meta inválida.')
      for (const x of r.data)
        add(x.date_start, x.campaign_id, x.campaign_name, x.spend, x.account_currency)
      if (!r.paging?.next) break
      ensure(page < 19 && r.paging.cursors?.after, 'Reduza o período.')
      params.set('after', r.paging.cursors.after)
    }
  } else if (code === 'google_ads') {
    const version = env.GOOGLE_ADS_VERSION!
    ensure(/^v\d+$/.test(version), 'Versão Google inválida.')
    const headers: Record<string, string> = {
      Authorization: 'Bearer ' + env.GOOGLE_ADS_TOKEN,
      'developer-token': env.GOOGLE_ADS_DEVELOPER_TOKEN!,
      'Content-Type': 'application/json',
    }
    if (env.GOOGLE_ADS_MANAGER_ID) headers['login-customer-id'] = env.GOOGLE_ADS_MANAGER_ID
    const r = await request(
      'https://googleads.googleapis.com/' + version + '/customers/' + id + '/googleAds:searchStream',
      headers,
      {
        query:
          "SELECT segments.date, campaign.id, campaign.name, metrics.cost_micros, customer.currency_code FROM campaign WHERE segments.date BETWEEN '" +
          from +
          "' AND '" +
          to +
          "' LIMIT 2001",
      },
    )
    ensure(Array.isArray(r), 'Resposta Google inválida.')
    for (const chunk of r)
      for (const x of chunk.results || [])
        add(
          x.segments.date,
          x.campaign.id,
          x.campaign.name,
          x.metrics.costMicros ?? '0',
          x.customer.currencyCode,
          true,
        )
  } else {
    for (let page = 1; page <= 20; page++) {
      const params = new URLSearchParams({
        advertiser_id: id,
        report_type: 'BASIC',
        data_level: 'AUCTION_CAMPAIGN',
        dimensions: JSON.stringify(['campaign_id', 'stat_time_day']),
        metrics: JSON.stringify(['campaign_name', 'spend', 'currency']),
        start_date: from,
        end_date: to,
        page: String(page),
        page_size: '500',
      })
      const r = await request(
        'https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/?' + params,
        { 'Access-Token': env.TIKTOK_ADS_TOKEN! },
      )
      ensure(
        r.code === 0 && Array.isArray(r.data?.list),
        'Confira a permissão de relatórios do TikTok.',
      )
      for (const x of r.data.list)
        add(
          x.dimensions.stat_time_day.slice(0, 10),
          x.dimensions.campaign_id,
          x.metrics.campaign_name,
          x.metrics.spend,
          x.metrics.currency,
        )
      if (page >= r.data.page_info?.total_page || !r.data.list.length) break
      ensure(page < 20, 'Reduza o período.')
    }
  }
  return records
}
export async function previewAds(id: unknown, from: unknown, to: unknown) {
  const [a] = await db()<
    Account[]
  >`select a.*,p.code from fluxo.accounts a join fluxo.platforms p on p.id=a.platform_id and p.workspace_id=a.workspace_id where a.workspace_id=${workspace} and a.id=${uuid.parse(id)} and a.archived_at is null`
  ensure(a, 'Conta indisponível.')
  const records = await campaigns(a, day.parse(from), day.parse(to))
  ensure(records.length, 'A plataforma não retornou campanhas para o período.')
  return write('ads', 'validate', (c) => {
    ensure(
      c.s.accounts.some(
        (x) =>
          x.id === a.id &&
          x.external_id === a.external_id &&
          x.platform_id === a.platform_id &&
          !x.archived_at &&
          x.currency === a.currency,
      ),
      'A conta foi alterada. Atualize a página.',
    )
    return validate(c, {
      source: 'ads',
      external_source: a.code,
      currency: a.currency,
      timezone: a.timezone,
      period_start: from,
      period_end: to,
      records,
      granularity: 'daily_campaign',
    })
  })
}
export const commitAds = (id: unknown) =>
  write('ads', 'syncAds', (c) => commit(c, uuid.parse(id), uuid.parse(id)))
