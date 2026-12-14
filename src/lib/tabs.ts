export type Tab = 'inicio' | 'lista' | 'menu' | 'casa' | 'gastos' | 'mas'
interface TabDef { id: Tab; label: string; icon: string; simpleLabel?: string }

/** simpleLabel: la pestaña sigue en el modo sencillo, con ese nombre. Sin él, se oculta. */
const TABS: TabDef[] = [
  { id: 'inicio', label: 'Inicio', icon: 'home' },
  { id: 'lista', label: 'Lista', icon: 'list', simpleLabel: 'Lista' },
  { id: 'menu', label: 'Menú', icon: 'food', simpleLabel: 'Menú' },
  { id: 'casa', label: 'En casa', icon: 'box', simpleLabel: 'En casa' },
  { id: 'gastos', label: 'Gastos', icon: 'euro' },
  { id: 'mas', label: 'Más', icon: 'more', simpleLabel: 'Cuenta' },
]

export function visibleTabs(simple: boolean): { id: Tab; label: string; icon: string }[] {
  if (!simple) return TABS
  return TABS.flatMap((t) => (t.simpleLabel ? [{ ...t, label: t.simpleLabel }] : []))
}

/** La pestaña del enlace (#/lista); si no existe o está oculta, la primera visible. */
export function tabFromHash(hash: string, simple: boolean): Tab {
  const tabs = visibleTabs(simple)
  const h = hash.replace('#/', '')
  return tabs.find((t) => t.id === h)?.id ?? tabs[0].id
}
