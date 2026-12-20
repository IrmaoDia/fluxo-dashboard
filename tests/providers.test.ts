import { expect, test, vi, afterEach } from 'vitest'
import { campaigns } from '@/services/providers'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
for (const [code, body] of Object.entries({
  meta_ads: {
    data: [
      {
        date_start: '2026-12-01',
        campaign_id: '7',
        campaign_name: 'A',
        spend: '12.34',
        account_currency: 'BRL',
      },
    ],
  },
  google_ads: [
    {
      results: [
        {
          segments: { date: '2026-12-01' },
          campaign: { id: '7', name: 'A' },
          metrics: { costMicros: '12340000' },
          customer: { currencyCode: 'BRL' },
        },
      ],
    },
  ],
  tiktok_ads: {
    code: 0,
    data: {
      page_info: { total_page: 1 },
      list: [
        {
          dimensions: { stat_time_day: '2026-12-01 00:00:00', campaign_id: '7' },
          metrics: { campaign_name: 'A', spend: '12.34', currency: 'BRL' },
        },
      ],
    },
  },
}))
  test(code + ' mantém centavos e recusa moeda divergente', async () => {
    for (const key of [
      'META_ADS_TOKEN',
      'GOOGLE_ADS_TOKEN',
      'GOOGLE_ADS_DEVELOPER_TOKEN',
      'TIKTOK_ADS_TOKEN',
    ])
      vi.stubEnv(key, 'test')
    vi.stubEnv('META_ADS_VERSION', 'v23.0')
    vi.stubEnv('GOOGLE_ADS_VERSION', 'v23')
    vi.stubGlobal('fetch', async () => Response.json(body))
    const run = (currency: string) =>
      campaigns({ code, external_id: '123', currency } as any, '2026-12-01', '2026-12-01')
    expect(await run('BRL')).toMatchObject([{ amount_minor: 1234, campaign_external_id: '7' }])
    await expect(run('EUR')).rejects.toThrow(/Moeda/)
  })
