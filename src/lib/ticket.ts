import { round2 } from './format'

// ---------------------------------------------------------------------------
// Ticket leído de una foto. La lectura la hace la función «leer-ticket» con la API de Claude;
// aquí se comprueba lo que devuelve antes de que entre en la app.
// ---------------------------------------------------------------------------

/** Una línea del ticket: lo impreso, el nombre limpio y, si ya existe en casa, su producto. */
export interface TicketLine { text: string; name: string; product_id: string | null; qty: number; line_total: number }
export interface Ticket { store_id: string | null; date: string | null; total: number | null; lines: TicketLine[] }

export interface TicketContext { productIds: Set<string>; storeIds: Set<string>; today: string }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const known = (v: unknown, ids: Set<string>) => (typeof v === 'string' && ids.has(v) ? v : null)

function parseLine(raw: unknown, ctx: TicketContext): TicketLine | null {
  const l = obj(raw)
  const name = str(l.name)
  const total = num(l.line_total)
  if (!name || total == null || total < 0) return null
  const qty = num(l.qty)
  return {
    text: str(l.text) || name,
    name,
    product_id: known(l.product_id, ctx.productIds),
    qty: qty != null && qty > 0 ? qty : 1,
    line_total: round2(total),
  }
}

function parseDate(v: unknown, today: string): string | null {
  const d = str(v)
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && d <= today ? d : null
}

/** Lo que devuelve la lectura, comprobado: ids que no existen se olvidan y lo ilegible se descarta. */
export function parseTicket(raw: unknown, ctx: TicketContext): Ticket {
  const t = obj(raw)
  const total = num(t.total)
  const lines = Array.isArray(t.lines) ? t.lines.map((l) => parseLine(l, ctx)).filter((l): l is TicketLine => l !== null) : []
  return {
    store_id: known(t.store_id, ctx.storeIds),
    date: parseDate(t.date, ctx.today),
    total: total != null && total >= 0 ? round2(total) : null,
    lines,
  }
}
