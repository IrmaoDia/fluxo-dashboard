import {
  LayoutGrid,
  ArrowLeftRight,
  ChartNoAxesCombined,
  WalletCards,
  Box,
  Tags,
  Blocks,
  History,
  Settings2,
} from 'lucide-react'
export const pages = [
  { path: '/', name: 'Visão geral', icon: LayoutGrid, group: 'Principal' },
  { path: '/lancamentos', name: 'Lançamentos', icon: ArrowLeftRight },
  { path: '/relatorios', name: 'Relatórios', icon: ChartNoAxesCombined },
  { path: '/contas', name: 'Contas de anúncios', icon: WalletCards, group: 'Gerenciamento' },
  { path: '/produtos', name: 'Produtos', icon: Box },
  { path: '/tags', name: 'Tags', icon: Tags },
  { path: '/integracoes', name: 'Integrações', icon: Blocks, group: 'Sistema' },
  { path: '/sincronizacoes', name: 'Histórico de sincronizações', icon: History },
  { path: '/configuracoes', name: 'Configurações', icon: Settings2 },
]
