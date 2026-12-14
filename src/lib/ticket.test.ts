import { describe, expect, it } from 'vitest'
import { parseTicket, readPasted, ticketPrompt } from './ticket'

const ctx = {
  products: [{ id: 'p-leche', name: 'Leche semidesnatada' }, { id: 'p-pan', name: 'Barra de pan' }],
  stores: [{ id: 's-merca', name: 'Mercadona' }],
  today: '2026-12-14',
}

describe('instrucciones para Claude', () => {
  it('llevan los productos y tiendas de casa para que use esos nombres', () => {
    const p = ticketPrompt(ctx.products, ctx.stores)
    expect(p).toContain('Leche semidesnatada')
    expect(p).toContain('Barra de pan')
    expect(p).toContain('Mercadona')
    expect(p).toMatch(/JSON/)
  })
  it('sirven guardadas en un proyecto de Claude: valen para cada foto que llegue', () => {
    expect(ticketPrompt(ctx.products, ctx.stores)).toMatch(/^Cada vez que te mande la foto de un ticket/)
  })
})

describe('ticket pegado desde Claude', () => {
  it('empareja tienda y productos por nombre, sin importar tildes ni mayúsculas', () => {
    const t = parseTicket({
      store: 'MERCADONA', date: '2026-12-13', total: 4.35,
      lines: [
        { text: 'LECHE SEMI 1L', name: 'leche semidesnatada', qty: 3, line_total: 2.85 },
        { text: 'TOMATE PERA', name: 'Tomate pera', qty: 1, line_total: 1.5 },
      ],
    }, ctx)
    expect(t).toEqual({
      store_id: 's-merca', date: '2026-12-13', total: 4.35,
      lines: [
        { text: 'LECHE SEMI 1L', name: 'leche semidesnatada', product_id: 'p-leche', qty: 3, line_total: 2.85 },
        { text: 'TOMATE PERA', name: 'Tomate pera', product_id: null, qty: 1, line_total: 1.5 },
      ],
    })
  })

  it('una tienda que no está en casa se queda sin indicar', () => {
    expect(parseTicket({ store: 'Carrefour', lines: [] }, ctx).store_id).toBeNull()
  })

  it('descarta líneas sin nombre o importe y corrige cantidades imposibles', () => {
    const t = parseTicket({
      lines: [
        { text: 'X', name: '  ', qty: 1, line_total: 1 },
        { text: 'AGUA', name: 'Agua', qty: 1, line_total: 'dos' },
        { text: 'HUEVOS', name: 'Huevos', qty: 0, line_total: 2.1 },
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

  it('algo que no es un ticket da un ticket vacío', () => {
    expect(parseTicket(null, ctx)).toEqual({ store_id: null, date: null, total: null, lines: [] })
    expect(parseTicket({ lines: 'no' }, ctx).lines).toEqual([])
  })
})

describe('leer lo pegado', () => {
  const json = '{"store":"Mercadona","date":null,"total":1.5,"lines":[{"text":"PAN","name":"Barra de pan","qty":1,"line_total":1.5}]}'
  it('acepta el JSON solo, con bloque de código o con texto alrededor', () => {
    for (const pasted of [json, '```json\n' + json + '\n```', 'Aquí tienes el ticket:\n\n' + json + '\n\n¿Algo más?']) {
      const t = readPasted(pasted, ctx)
      expect(t?.lines[0].product_id).toBe('p-pan')
      expect(t?.store_id).toBe('s-merca')
    }
  })
  it('si no hay un ticket dentro devuelve null', () => {
    expect(readPasted('No veo bien la foto', ctx)).toBeNull()
    expect(readPasted('{roto', ctx)).toBeNull()
    expect(readPasted('{"store":"x","lines":[]}', ctx)).toBeNull()
  })
})
