import { FunctionsHttpError } from '@supabase/supabase-js'
import { getState, supabase } from './store'
import { shrink } from './photos'
import { todayISO } from './format'
import { parseTicket, type Ticket } from './ticket'

/** Lado más largo que aprovecha la lectura de imágenes de Claude: más grande solo cuesta más. */
const MAX_SIDE = 1568

const MESSAGES: Record<string, string> = {
  sin_clave: 'La lectura de tickets aún no está activada: falta la clave de la API de Claude en Supabase.',
  clave_no_valida: 'La clave de la API de Claude no es válida. Revísala en Supabase.',
  limite: 'Se ha alcanzado el límite de uso de la API de Claude. Prueba más tarde.',
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(new Error('No se pudo leer la foto'))
    r.readAsDataURL(blob)
  })
}

/** Manda la foto a la función «leer-ticket» y devuelve el ticket ya comprobado. */
export async function readTicket(file: File): Promise<Ticket> {
  const s = getState()
  const products = s.products.filter((p) => !p.archived)
  const image = await toBase64(await shrink(file, MAX_SIDE, 0.85))
  const { data, error } = await supabase.functions.invoke('leer-ticket', {
    body: {
      image,
      media_type: 'image/jpeg',
      products: products.map((p) => ({ id: p.id, name: p.name })),
      stores: s.stores.map((x) => ({ id: x.id, name: x.name })),
    },
  })
  if (error) {
    let body: { error?: string; message?: string } = {}
    if (error instanceof FunctionsHttpError) body = await error.context.json().catch(() => ({}))
    const status = error instanceof FunctionsHttpError ? (error.context as Response).status : 0
    if (status === 404) throw new Error(MESSAGES.sin_clave)
    throw new Error(MESSAGES[body.error ?? ''] ?? body.message ?? 'No se pudo leer el ticket. Comprueba la conexión.')
  }
  return parseTicket((data as { ticket?: unknown })?.ticket, {
    productIds: new Set(products.map((p) => p.id)),
    storeIds: new Set(s.stores.map((x) => x.id)),
    today: todayISO(),
  })
}
