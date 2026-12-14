import { describe, expect, it } from 'vitest'
import { tabFromHash, visibleTabs } from './tabs'
import { listSections } from './listGroups'
import type { Category, Product, ShoppingItem, Store } from './types'

describe('modo sencillo', () => {
  it('solo enseña Lista, Menú, En casa y Cuenta', () => {
    expect(visibleTabs(true).map((t) => t.label)).toEqual(['Lista', 'Menú', 'En casa', 'Cuenta'])
  })
  it('en modo normal están las seis pestañas', () => {
    expect(visibleTabs(false).map((t) => t.label)).toEqual(['Inicio', 'Lista', 'Menú', 'En casa', 'Gastos', 'Más'])
  })
  it('abre en Lista y no deja entrar en una pestaña oculta', () => {
    expect(tabFromHash('', true)).toBe('lista')
    expect(tabFromHash('#/gastos', true)).toBe('lista')
    expect(tabFromHash('#/casa', true)).toBe('casa')
    expect(tabFromHash('#/gastos', false)).toBe('gastos')
    expect(tabFromHash('', false)).toBe('inicio')
  })
})

describe('secciones de la lista', () => {
  const cat = (id: string, name: string, sort: number) => ({ id, name, sort }) as Category
  const prod = (id: string, name: string, category_id: string | null, usual_store_id: string | null = null) => ({ id, name, category_id, usual_store_id }) as Product
  const item = (id: string, product_id: string, checked = false, store_id: string | null = null) => ({ id, product_id, checked, store_id }) as ShoppingItem
  const categories = [cat('c1', 'Fruta', 1), cat('c2', 'Limpieza', 2)]
  const stores = [{ id: 's1', name: 'Mercadona', sort: 1 }] as Store[]
  const products = new Map([prod('p1', 'Lechuga', 'c1'), prod('p2', 'Cebolla', 'c1'), prod('p3', 'Lejía', 'c2', 's1'), prod('p4', 'Sal', null)].map((p) => [p.id, p]))

  it('lo marcado sale de su grupo y va a «En el carro»', () => {
    const items = [item('i1', 'p1'), item('i2', 'p2', true), item('i3', 'p3', true)]
    const { groups, cart } = listSections(items, products, categories, stores, 'categoria')
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([['Fruta', ['i1']]])
    expect(cart.map((i) => i.id)).toEqual(['i2', 'i3'])
  })
  it('ordena grupos por su orden y productos por nombre; sin categoría al final', () => {
    const items = [item('i4', 'p4'), item('i3', 'p3'), item('i1', 'p1'), item('i2', 'p2')]
    const { groups } = listSections(items, products, categories, stores, 'categoria')
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([['Fruta', ['i2', 'i1']], ['Limpieza', ['i3']], ['Sin categoría', ['i4']]])
  })
  it('por tienda usa la tienda de la línea o la habitual del producto', () => {
    const items = [item('i1', 'p1', false, 's1'), item('i3', 'p3'), item('i2', 'p2')]
    const { groups } = listSections(items, products, categories, stores, 'tienda')
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([['Mercadona', ['i1', 'i3']], ['Cualquier tienda', ['i2']]])
  })
})
