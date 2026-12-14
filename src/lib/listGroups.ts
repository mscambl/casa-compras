import type { Category, Product, ShoppingItem, Store } from './types'

export type GroupBy = 'categoria' | 'tienda'
export interface ListGroup { name: string; sort: number; items: ShoppingItem[] }

/** Lo pendiente, agrupado por categoría o tienda; lo marcado, aparte en «En el carro». */
export function listSections(items: ShoppingItem[], products: Map<string, Product>, categories: Category[], stores: Store[], groupBy: GroupBy) {
  const byName = (a: ShoppingItem, b: ShoppingItem) => (products.get(a.product_id)?.name ?? '').localeCompare(products.get(b.product_id)?.name ?? '', 'es')
  const groupOf = (i: ShoppingItem): { key: string; name: string; sort: number } => {
    const p = products.get(i.product_id)
    if (groupBy === 'tienda') {
      const s = stores.find((x) => x.id === (i.store_id ?? p?.usual_store_id))
      return { key: s?.id ?? '_', name: s?.name ?? 'Cualquier tienda', sort: s?.sort ?? 999 }
    }
    const c = categories.find((x) => x.id === p?.category_id)
    return { key: c?.id ?? '_', name: c?.name ?? 'Sin categoría', sort: c?.sort ?? 999 }
  }
  const g = new Map<string, ListGroup>()
  for (const i of items.filter((x) => !x.checked)) {
    const { key, name, sort } = groupOf(i)
    if (!g.has(key)) g.set(key, { name, sort, items: [] })
    g.get(key)!.items.push(i)
  }
  const groups = [...g.values()].sort((a, b) => a.sort - b.sort)
  for (const grp of groups) grp.items.sort(byName)
  return { groups, cart: items.filter((x) => x.checked).sort(byName) }
}
