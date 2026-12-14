import { describe, expect, it } from 'vitest'
import { parseTicket } from './ticket'

const ctx = { productIds: new Set(['p-leche', 'p-pan']), storeIds: new Set(['s-merca']), today: '2026-12-14' }

describe('ticket leído de una foto', () => {
  it('se queda con tienda, fecha, total y líneas conocidas', () => {
    const t = parseTicket({
      store_id: 's-merca', date: '2026-12-13', total: 4.35,
      lines: [
        { text: 'LECHE SEMI 1L', name: 'Leche semidesnatada', product_id: 'p-leche', qty: 3, line_total: 2.85 },
        { text: 'PAN BARRA', name: 'Pan', product_id: 'p-pan', qty: 1, line_total: 1.5 },
      ],
    }, ctx)
    expect(t).toEqual({
      store_id: 's-merca', date: '2026-12-13', total: 4.35,
      lines: [
        { text: 'LECHE SEMI 1L', name: 'Leche semidesnatada', product_id: 'p-leche', qty: 3, line_total: 2.85 },
        { text: 'PAN BARRA', name: 'Pan', product_id: 'p-pan', qty: 1, line_total: 1.5 },
      ],
    })
  })

  it('un producto o tienda que no existe en casa pasa a ser nuevo', () => {
    const t = parseTicket({
      store_id: 'inventada', date: null, total: null,
      lines: [{ text: 'TOMATE PERA', name: 'Tomate pera', product_id: 'p-otro', qty: 1, line_total: 1.2 }],
    }, ctx)
    expect(t.store_id).toBeNull()
    expect(t.lines[0].product_id).toBeNull()
    expect(t.lines[0].name).toBe('Tomate pera')
  })

  it('descarta líneas sin nombre o importe y corrige cantidades imposibles', () => {
    const t = parseTicket({
      store_id: null, date: null, total: 3,
      lines: [
        { text: 'X', name: '  ', product_id: null, qty: 1, line_total: 1 },
        { text: 'AGUA', name: 'Agua', product_id: null, qty: 1, line_total: 'dos' },
        { text: 'HUEVOS', name: 'Huevos', product_id: null, qty: 0, line_total: 2.1 },
        'basura',
      ],
    }, ctx)
    expect(t.lines).toEqual([{ text: 'HUEVOS', name: 'Huevos', product_id: null, qty: 1, line_total: 2.1 }])
  })

  it('no acepta fechas futuras ni mal escritas', () => {
    expect(parseTicket({ date: '2027-01-01', lines: [] }, ctx).date).toBeNull()
    expect(parseTicket({ date: '13/12/2026', lines: [] }, ctx).date).toBeNull()
  })

  it('redondea importes a céntimos y no acepta totales negativos', () => {
    const t = parseTicket({ total: -5, lines: [{ text: 'a', name: 'Arroz', qty: 2, line_total: 1.239 }] }, ctx)
    expect(t.total).toBeNull()
    expect(t.lines[0].line_total).toBe(1.24)
  })

  it('una respuesta que no es un ticket da un ticket vacío', () => {
    expect(parseTicket(null, ctx)).toEqual({ store_id: null, date: null, total: null, lines: [] })
    expect(parseTicket({ lines: 'no' }, ctx).lines).toEqual([])
  })
})
