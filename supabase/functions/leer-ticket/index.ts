// Lee la foto de un ticket de compra con la API de Claude y devuelve sus líneas.
//
// Secreto necesario en Supabase (Edge Functions → Secrets): ANTHROPIC_API_KEY.
// Solo la pueden llamar usuarios con sesión iniciada (Supabase comprueba el JWT antes de llegar aquí).
// No escribe nada en la base de datos: la app enseña el resultado y la persona lo revisa antes de guardar.
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0'

const MODEL = 'claude-opus-5-5'
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
type MediaType = typeof MEDIA_TYPES[number]

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

interface Named { id: string; name: string }
interface Input { image: string; media_type: MediaType; products: Named[]; stores: Named[] }

const nullable = (type: string) => ({ type: [type, 'null'] })

/** Lo que Claude tiene que devolver. La app lo vuelve a comprobar (src/lib/ticket.ts). */
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['store_id', 'date', 'total', 'lines'],
  properties: {
    store_id: nullable('string'),
    date: nullable('string'),
    total: nullable('number'),
    lines: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'name', 'product_id', 'qty', 'line_total'],
        properties: {
          text: { type: 'string' },
          name: { type: 'string' },
          product_id: nullable('string'),
          qty: { type: 'number' },
          line_total: { type: 'number' },
        },
      },
    },
  },
}

const SYSTEM = `Lees tickets de supermercado españoles a partir de una foto y devuelves sus datos.

- store_id: el id de la tienda de la lista que corresponde al ticket, o null si no está.
- date: fecha de compra en formato AAAA-MM-DD, o null si no se lee.
- total: importe total pagado en euros, o null si no se lee.
- lines: una entrada por producto comprado, en el orden del ticket.
  - text: el texto tal como aparece impreso.
  - name: un nombre claro en español para ese producto (por ejemplo "LECHE SEMI HDO 1L" → "Leche semidesnatada").
  - product_id: el id del producto de la lista de productos de casa que es el mismo artículo, o null si ninguno lo es. No elijas uno parecido pero distinto.
  - qty: unidades compradas (para productos al peso, los kilos).
  - line_total: lo pagado por esa línea en euros, ya con sus descuentos aplicados.
Los descuentos, cupones y promociones que van en líneas aparte se restan de la línea del producto al que se aplican. No incluyas líneas de bolsas solo si no se cobran; si se cobran, son una línea más. No inventes nada que no se vea en la foto.`

function parseInput(raw: unknown): Input | string {
  const b = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  if (typeof b.image !== 'string' || !b.image) return 'falta la imagen'
  if (b.image.length * 0.75 > MAX_IMAGE_BYTES) return 'la imagen es demasiado grande'
  if (!MEDIA_TYPES.includes(b.media_type as MediaType)) return 'formato de imagen no admitido'
  const named = (v: unknown, max: number): Named[] =>
    (Array.isArray(v) ? v : [])
      .filter((x): x is Named => !!x && typeof x.id === 'string' && typeof x.name === 'string')
      .slice(0, max)
      .map((x) => ({ id: x.id.slice(0, 64), name: x.name.slice(0, 120) }))
  return { image: b.image, media_type: b.media_type as MediaType, products: named(b.products, 3000), stores: named(b.stores, 100) }
}

async function handle(req: Request, client: Anthropic | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json(405, { error: 'usa POST' })
  if (!client) return json(503, { error: 'sin_clave', message: 'Falta ANTHROPIC_API_KEY en los secretos de la función' })

  let raw: unknown
  try { raw = await req.json() } catch { return json(400, { error: 'el cuerpo no es JSON' }) }
  const input = parseInput(raw)
  if (typeof input === 'string') return json(400, { error: input })

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: input.media_type, data: input.image } },
          { type: 'text', text: `Tiendas:\n${JSON.stringify(input.stores)}\n\nProductos de casa:\n${JSON.stringify(input.products)}` },
        ],
      }],
    // deno-lint-ignore no-explicit-any
    } as any)
    if (response.stop_reason === 'refusal') return json(422, { error: 'no_leido', message: 'No se ha podido leer el ticket' })
    if (response.stop_reason === 'max_tokens') return json(422, { error: 'no_leido', message: 'El ticket es demasiado largo' })
    const text = response.content.find((b: { type: string }) => b.type === 'text') as { text: string } | undefined
    if (!text) return json(502, { error: 'no_leido', message: 'Respuesta vacía' })
    return json(200, { ticket: JSON.parse(text.text), usage: response.usage })
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json(503, { error: 'clave_no_valida', message: 'La clave de la API de Claude no es válida' })
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: 'limite', message: 'Límite de uso alcanzado; prueba en un rato' })
    if (e instanceof Anthropic.APIError) return json(502, { error: 'api', message: `Error ${e.status} de la API de Claude` })
    return json(500, { error: 'interno', message: (e as Error).message })
  }
}

const key = Deno.env.get('ANTHROPIC_API_KEY')
const client = key ? new Anthropic({ apiKey: key }) : null
Deno.serve((req) => handle(req, client))
