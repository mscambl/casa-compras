import { useMemo, useState } from 'react'
import { getState, useStore } from '../lib/store'
import { todayISO } from '../lib/format'
import { readPasted, ticketPrompt, type Ticket } from '../lib/ticket'
import { Sheet, toast } from './ui'

/** Leer un ticket con la app de Claude: copiar instrucciones, hacer la foto allí y pegar la respuesta. */
export function TicketPaste({ onTicket, onClose }: { onTicket: (t: Ticket) => void; onClose: () => void }) {
  const products = useStore((s) => s.products)
  const stores = useStore((s) => s.stores)
  const prompt = useMemo(() => ticketPrompt(products.filter((p) => !p.archived), stores), [products, stores])
  const [answer, setAnswer] = useState('')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      toast('Instrucciones copiadas')
    } catch {
      toast('No se pudo copiar: mantén pulsado el texto de las instrucciones y cópialo', 'error')
    }
  }
  const paste = async () => {
    try {
      setAnswer(await navigator.clipboard.readText())
    } catch {
      toast('No se pudo pegar: mantén pulsado el cuadro y elige Pegar', 'error')
    }
  }
  const review = () => {
    const s = getState()
    const t = readPasted(answer, { products: s.products.filter((p) => !p.archived), stores: s.stores, today: todayISO() })
    if (!t) return toast('No encuentro un ticket en lo pegado. Copia la respuesta entera de Claude.', 'error')
    onTicket(t)
  }

  return (
    <Sheet title="Ticket con Claude" onClose={onClose}>
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>Usa la app de Claude que ya tienes: no cuesta nada extra.</p>
        <h2>1 · Copia las instrucciones</h2>
        <button className="btn block" onClick={copy}>Copiar instrucciones</button>
        <details>
          <summary className="small muted">Ver instrucciones</summary>
          <textarea className="input" readOnly rows={6} value={prompt} aria-label="Instrucciones para Claude" />
        </details>
        <h2>2 · En Claude, haz la foto del ticket</h2>
        <p className="small muted" style={{ margin: 0 }}>Adjunta la foto, pega las instrucciones en el mismo mensaje y envía. Copia la respuesta.</p>
        <h2>3 · Pega la respuesta</h2>
        <textarea className="input" rows={5} value={answer} placeholder='{"store": …}' aria-label="Respuesta de Claude" onChange={(e) => setAnswer(e.target.value)} />
        <div className="grid2">
          <button className="btn" onClick={paste}>Pegar</button>
          <button className="btn primary" disabled={!answer.trim()} onClick={review}>Revisar ticket</button>
        </div>
      </div>
    </Sheet>
  )
}
