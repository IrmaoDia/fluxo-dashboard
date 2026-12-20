import { ensure } from '@/lib/domain'
export async function deliver(channel: string, key: string, body: string) {
  const e = process.env
  let url: string, token: string, payload: object
  if (channel === 'email') {
    ensure(e.RESEND_API_KEY && e.REPORT_FROM && e.REPORT_EMAIL, 'Configure o envio de e-mail.')
    url = 'https://api.resend.com/emails'
    token = e.RESEND_API_KEY
    payload = { from: e.REPORT_FROM, to: [e.REPORT_EMAIL], subject: 'Fluxo · ' + key, text: body }
  } else {
    ensure(
      e.WHATSAPP_TOKEN &&
        e.WHATSAPP_TEMPLATE &&
        e.WHATSAPP_TO &&
        /^\d+$/.test(e.WHATSAPP_PHONE_ID || '') &&
        /^v\d+\.\d+$/.test(e.WHATSAPP_VERSION || ''),
      'Configure o WhatsApp.',
    )
    token = e.WHATSAPP_TOKEN
    url = 'https://graph.facebook.com/' + e.WHATSAPP_VERSION + '/' + e.WHATSAPP_PHONE_ID + '/messages'
    payload = {
      messaging_product: 'whatsapp',
      to: e.WHATSAPP_TO,
      type: 'template',
      template: {
        name: e.WHATSAPP_TEMPLATE,
        language: { code: 'pt_BR' },
        components: [{ type: 'body', parameters: [{ type: 'text', text: body.replace(/\s+/g, ' ') }] }],
      },
    }
  }
  const r = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
      ...(channel === 'email' ? { 'Idempotency-Key': encodeURIComponent(key) } : {}),
    },
    body: JSON.stringify(payload),
  })
  ensure(r.ok, 'Falha no envio.')
  return { accepted: true }
}
