import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, MedicineDetail } from '../api'
import { useFamilyPath } from '../auth'
import { fmtDate, fmtQty } from '../format'
import { Sheet, useToast } from './ui'

export function QuickStockSheet({ medicineId, onClose }: { medicineId: number; onClose: () => void }) {
  const fam = useFamilyPath()
  const qc = useQueryClient()
  const toast = useToast()
  const path = fam(`/medicines/${medicineId}`)
  const key = ['medicine', fam(''), String(medicineId)]
  const { data, error, isFetching } = useQuery({
    queryKey: key, queryFn: () => api<MedicineDetail>(path), refetchOnMount: 'always', refetchOnWindowFocus: false,
  })
  const [selected, setSelected] = useState<number | null>(null)
  const packs = data?.packages.filter(p => !p.expired) ?? []
  const pack = selected === null && packs.length === 1 ? packs[0] : packs.find(p => p.id === selected)
  const save = useMutation({
    mutationFn: ({ id, quantity }: { id: number; quantity: number }) =>
      api<MedicineDetail>(`${path}/packages/${id}`, { method: 'PATCH', body: { quantity } }),
    onSuccess: updated => {
      qc.setQueryData(key, updated)
      qc.invalidateQueries({ queryKey: ['overview'] })
      qc.invalidateQueries({ queryKey: ['medicines'] })
      toast('Остаток обновлён')
      onClose()
    },
  })
  return (
    <Sheet title={`Исправить остаток: ${data?.name ?? '…'}`} onClose={() => { if (!save.isPending) onClose() }}>
      {isFetching ? <p>Загрузка…</p> : error ? <p role="alert">{error.message}</p> :
        !packs.length ? <p>Нет годных упаковок для правки.</p> : (
          <form className="stack" onSubmit={e => {
            e.preventDefault()
            if (pack && !save.isPending) save.mutate({ id: pack.id, quantity: Number(new FormData(e.currentTarget).get('quantity')) })
          }}>
            {packs.length > 1 && <label className="field">Упаковка
              <select value={selected ?? ''} disabled={save.isPending} onChange={e => setSelected(Number(e.target.value))}>
                <option disabled value="">Выберите упаковку</option>
                {packs.map(p => <option key={p.id} value={p.id}>№{p.id} · {fmtDate(p.expiry_date)} · {p.batch} · {fmtQty(p.quantity)} {data?.unit}</option>)}
              </select>
            </label>}
            {pack && <label className="field">Осталось в упаковке, {data?.unit}
              <input key={pack.id} autoFocus onFocus={e => e.target.select()} className="input" type="number" inputMode="decimal"
                name="quantity" disabled={save.isPending} required min={0} max={1000000} step="any" defaultValue={pack.quantity} />
            </label>}
            {save.error && <p role="alert">{save.error.message}</p>}
            <button className="btn primary" disabled={!pack || save.isPending}>Сохранить</button>
          </form>
        )}
    </Sheet>
  )
}
