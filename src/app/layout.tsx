import { GeistSans } from 'geist/font/sans'
import { brand } from '@/config/brand'
import './global.css'
export const metadata = {
  title: brand.name + ' • Gestão de investimentos',
  icons: { icon: brand.logo },
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={GeistSans.className}>
      <body>{children}</body>
    </html>
  )
}
