'use client'

import Link from 'next/link'
import type { ComponentProps } from 'react'
import { pages } from '@/config/pages'

type Props = Omit<ComponentProps<typeof Link>, 'href' | 'onNavigate'> & { href: string }

// As seções compartilham o mesmo painel e os dados da sessão atual.
export default function PanelLink({ href, ...props }: Props) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        const url = new URL(href, window.location.href)
        if (url.origin !== location.origin || !pages.some((p) => p.path === url.pathname)) return
        event.preventDefault()
        if (url.href !== location.href) window.history.pushState(null, '', href)
        window.scrollTo({ top: 0, behavior: 'instant' })
      }}
    />
  )
}
