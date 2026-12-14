import { round2 } from './format'
import { norm } from './text'

// ---------------------------------------------------------------------------
// Ticket leído de una foto con la app de Claude: la app da las instrucciones para copiar,
// Claude devuelve un JSON y se pega aquí. Se comprueba una vez al entrar y dentro se confía.
// ---------------------------------------------------------------------------

/** Una línea del ticket: lo impreso, el nombre limpio y, si ya existe en casa, su producto. */
export interface TicketLine { text: string; name: string; product_id: string | null; qty: number; line_total: number }
export interface Ticket { store_id: string | null; date: string | null; total: number | null; lines: TicketLine[] }

interface Named { id: string; name: string }
export interface TicketContext { products: Named[]; stores: Named[]; today: string }

/**
 * Instrucciones para Claude. Valen pegadas junto a una foto o guardadas una vez en un proyecto
 * «Tickets». Llevan los nombres de casa para que los reutilice.
 */
export function ticketPrompt(products: Named[], stores: Named[]): string {
  return `Cada vez que te mande la foto de un ticket de compra, léela y responde SOLO con un JSON así, sin nada más:

{"store": "…", "date": "AAAA-MM-DD", "total": 0.00, "lines": [{"text": "…", "name": "…", "qty": 1, "line_total": 0.00}]}

- store: el supermercado. Si es uno de estos, escríbelo igual: ${stores.map((s) => s.name).join(', ') || '(ninguno)'}.
- date: fecha de compra, o null si no se lee.
- total: importe total pagado en euros, o null si no se lee.
- lines: una por producto, en el orden del ticket.
  - text: el texto tal como aparece impreso.
  - name: si es uno de mis productos (lista de abajo), su nombre exacto; si no, un nombre claro en español (p. ej. "LECHE SEMI HDO 1L" → "Leche semidesnatada"). No elijas uno parecido pero distinto.
  - qty: unidades compradas (kilos si va al peso).
  - line_total: lo pagado por esa línea en euros, ya restados los descuentos que le correspondan.
No inventes nada que no se vea en la foto.

Si no te llega una foto de un ticket, dímelo en una frase.

Mis productos:
${products.map((p) => p.name).join('\n')}`
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const byName = (items: Named[], name: string) => (name ? items.find((x) => norm(x.name) === norm(name))?.id ?? null : null)

function parseLine(raw: unknown, ctx: TicketContext): TicketLine | null {
  const l = obj(raw)
  const name = str(l.name)
  const total = num(l.line_total)
  if (!name || total == null || total < 0) return null
  const qty = num(l.qty)
  return {
    text: str(l.text) || name,
    name,
    product_id: byName(ctx.products, name),
    qty: qty != null && qty > 0 ? qty : 1,
    line_total: round2(total),
  }
}

function parseDate(v: unknown, today: string): string | null {
  const d = str(v)
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && d <= today ? d : null
}

/** El JSON de Claude, comprobado: tienda y productos se emparejan por nombre; lo ilegible se descarta. */
export function parseTicket(raw: unknown, ctx: TicketContext): Ticket {
  const t = obj(raw)
  const total = num(t.total)
  const lines = Array.isArray(t.lines) ? t.lines.map((l) => parseLine(l, ctx)).filter((l): l is TicketLine => l !== null) : []
  return {
    store_id: byName(ctx.stores, str(t.store)),
    date: parseDate(t.date, ctx.today),
    total: total != null && total >= 0 ? round2(total) : null,
    lines,
  }
}

/** Lo que se pega: el JSON solo, en un bloque de código o con texto alrededor. null si no hay ticket. */
export function readPasted(text: string, ctx: TicketContext): Ticket | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  let raw: unknown
  try { raw = JSON.parse(text.slice(start, end + 1)) } catch { return null }
  const t = parseTicket(raw, ctx)
  return t.lines.length || t.total != null ? t : null
}
