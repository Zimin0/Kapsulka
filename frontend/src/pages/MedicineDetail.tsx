import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Clock, MessageCircle, Heart, MapPin, MessageSquarePlus, Minus, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { CSSProperties, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, Intake, MedicineDetail as Detail, Package, PackageInput, uploadFile } from '../api'
import { ExpiryInput } from '../components/ExpiryInput'
import { CommentSheet, IntakeList } from '../components/IntakeList'
import { useAuth, useFamilyPath } from '../auth'
import { useRequirePlus, usePlan as useFamilyPlan, usePlusSheet } from '../plan'
import { PlaceSheet, PlanEditor, ShelfMap, usePlan } from '../components/ShelfMap'
import { PhotoPicker } from '../components/PhotoPicker'
import { QuantityInput } from '../components/QuantityInput'
import { Empty, MedIcon, PageLoader, Sheet, StatusBadge, useToast } from '../components/ui'
import { daysText, fmtDate, fmtQty, splitTags, subtitle } from '../format'

export interface DetailState { addPackage?: PackageInput }

export function MedicineDetail() {
  const { id } = useParams()
  const { familyId } = useAuth()
  return <MedicinePage key={`${familyId}-${id}`} />
}

function MedicinePage() {
  const { id } = useParams()
  const fam = useFamilyPath()
  const nav = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const initial = (useLocation().state ?? {}) as DetailState
  const key = ['medicine', fam(''), id]
  const { data: m, isLoading, error } = useQuery({ queryKey: key, queryFn: () => api<Detail>(fam(`/medicines/${id}`)) })
  const intakes = useQuery({
    queryKey: ['intakes', fam(''), `medicine_id=${id}&limit=5`],
    queryFn: () => api<Intake[]>(fam(`/intakes?medicine_id=${id}&limit=5`)),
  })

  const [pkgSheet, setPkgSheet] = useState<{ edit?: Package; init?: PackageInput } | null>(
    initial.addPackage ? { init: initial.addPackage } : null,
  )
  const { me, familyId } = useAuth()
  const frozen = me?.families.find(f => f.id === familyId)?.status === 'frozen'
  const [note, setNote] = useState<string | null>(null)
  const { available, loading: planLoading } = useFamilyPlan()
  const openPlus = usePlusSheet()
  const canWriteNote = !frozen && available('personal_note')
  const [dose, setDose] = useState(1)
  const [photoOpen, setPhotoOpen] = useState(false)
  const [commentOpen, setCommentOpen] = useState(false)
  const requirePlus = useRequirePlus()
  const [placeOpen, setPlaceOpen] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const hasPlace = m?.place_x != null && m?.place_y != null && m?.place_r != null
  const plan = usePlan(hasPlace)

  const onSaved = (d: Detail, msg?: string) => {
    qc.setQueryData(key, d)
    qc.invalidateQueries({ queryKey: ['medicines'] })
    qc.invalidateQueries({ queryKey: ['overview'] })
    if (msg) toast(msg)
  }
  const onError = (e: Error) => toast(e.message, 'error')

  const mark = useMutation({
    mutationFn: (body: { is_favorite?: boolean; helps_me?: boolean; personal_note?: string }) => api<Detail>(fam(`/medicines/${id}/mark`), { method: 'PUT', body }),
    onSuccess: (d, body) => {
      onSaved(d)
      if (body.personal_note !== undefined) setNote(null)
    }, onError,
  })
  // Обычно «Принял» — одно нажатие; комментарий пишут только когда хотят (отдельная кнопка рядом).
  const consume = useMutation({
    mutationFn: (comment: string = '') => api<Detail>(fam(`/medicines/${id}/consume`), { body: { amount: dose, comment } }),
    onSuccess: d => {
      qc.invalidateQueries({ queryKey: ['intakes'] })
      setCommentOpen(false)
      onSaved(d, `Списано ${fmtQty(dose)} ${d.unit}. Осталось ${fmtQty(d.stock.total)}`)
    },
    onError,
  })
  const savePhoto = useMutation({
    mutationFn: (b: Blob | null) => b
      ? uploadFile<Detail>(fam(`/medicines/${id}/photo`), b)
      : api<Detail>(fam(`/medicines/${id}/photo`), { method: 'DELETE' }),
    onSuccess: (d, b) => { onSaved(d, b ? 'Фото сохранено' : 'Фото удалено'); setPhotoOpen(false) }, onError,
  })
  const removePkg = useMutation({
    mutationFn: (pid: number) => api<Detail>(fam(`/medicines/${id}/packages/${pid}`), { method: 'DELETE' }),
    onSuccess: d => onSaved(d, 'Упаковка удалена'), onError,
  })
  const remove = useMutation({
    mutationFn: () => api(fam(`/medicines/${id}`), { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['medicines'] })
      qc.invalidateQueries({ queryKey: ['overview'] })
      qc.invalidateQueries({ queryKey: ['categories'] })
      qc.invalidateQueries({ queryKey: ['plan'] })
      toast('Лекарство удалено')
      nav('/medicines', { replace: true })
    },
    onError,
  })

  if (isLoading) return <PageLoader />
  if (error || !m) return <div className="page"><Empty icon="🤷" title="Лекарство не найдено" action={<Link className="btn" to="/medicines">К аптечке</Link>} /></div>

  const s = m.stock
  const good = m.packages.filter(p => !p.expired && p.quantity > 0)
  const tags = splitTags(m.indications)
  const description = subtitle(m) || (m.personal_note?.trim()
    ? `Ваш комментарий: ${m.personal_note.trim()}`
    : !frozen && 'Добавьте комментарий через значок чата в правом верхнем углу.')

  return (
    <div className="page">
      {placeOpen && <PlaceSheet m={m} onClose={() => setPlaceOpen(false)} onSaved={d => onSaved(d, 'Место сохранено')} onEditPlan={() => { setPlaceOpen(false); setPlanOpen(true) }} />}
      {planOpen && <PlanEditor onClose={() => { setPlanOpen(false); setPlaceOpen(true) }} />}
      <div className="row between">
        <button className="btn ghost sm" onClick={() => nav(-1)}><ArrowLeft size={16} />Назад</button>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="icon-btn plus-cta" title="Моя заметка" aria-label="Моя заметка"
            disabled={planLoading || mark.isPending || (frozen && !m.personal_note)}
            onClick={() => canWriteNote || m.personal_note ? setNote(m.personal_note) : openPlus('personal_note')}>
            <MessageCircle size={19} />
          </button>
          <button className={`icon-btn ${m.is_favorite ? 'on-fav' : ''}`} title="Избранное" aria-pressed={m.is_favorite}
            onClick={() => mark.mutate({ is_favorite: !m.is_favorite })}>
            <Star size={19} fill={m.is_favorite ? 'currentColor' : 'none'} />
          </button>
          <Link to={`/medicines/${m.id}/edit`} className="icon-btn" title="Редактировать"><Pencil size={18} /></Link>
        </div>
      </div>

      <div className="detail-head">
        <button type="button" onClick={() => setPhotoOpen(true)} title={m.photo_url ? 'Открыть фото' : 'Добавить фото'}
          style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', position: 'relative' }}>
          <MedIcon category={m.category} photo={m.photo_url} size={m.photo_url ? 88 : 64} />
          {!m.photo_url && <span className="badge" style={{ position: 'absolute', bottom: -8, left: '50%', transform: 'translateX(-50%)', fontSize: 11, height: 20 }}>+ фото</span>}
        </button>
        <div className="grow stack" style={{ gap: 6 }}>
          <h1>{m.name}</h1>
          {description && <p className="muted" style={{ overflowWrap: 'anywhere' }}>{description}</p>}
          <div className="row wrap" style={{ gap: 6 }}>
            {m.categories.map(c => (
              <Link key={c.id} to={`/medicines?category=${c.id}`} className="badge cat-badge" style={{ '--cat': c.color } as CSSProperties}>
                {c.icon} {c.name}
              </Link>
            ))}
            <StatusBadge stock={s} />
          </div>
        </div>
      </div>

      <button className={`btn block ${m.helps_me ? 'danger' : 'ghost'}`} onClick={() => mark.mutate({ helps_me: !m.helps_me })}>
        <Heart size={18} fill={m.helps_me ? 'currentColor' : 'none'} />
        {m.helps_me ? 'Помогает мне' : 'Отметить: помогает мне'}
      </button>
      {m.helps_members.length > 0 && <p className="small muted" style={{ marginTop: -10 }}>Также помогает: {m.helps_members.join(', ')}</p>}

      {note !== null && (
        <Sheet title="Моя заметка" onClose={() => { if (!mark.isPending) setNote(null) }}>
          <div className="stack">
            <textarea readOnly={!canWriteNote} disabled={mark.isPending} autoFocus={canWriteNote} aria-label="Моя заметка" maxLength={5000} rows={4} value={note}
              onChange={e => setNote(e.target.value)} />
            <span className="hint">Видна только вам</span>
            {canWriteNote ? (
              <button className="btn primary" disabled={mark.isPending}
                onClick={() => mark.mutate({ personal_note: note.trim() })}>Сохранить</button>
            ) : !frozen && (
              <>
                <button className="btn plus-cta" onClick={() => { setNote(null); openPlus('personal_note') }}>Изменить с Плюсом</button>
                <button className="btn danger" disabled={mark.isPending}
                  onClick={() => confirm('Удалить личную заметку?') && mark.mutate({ personal_note: '' })}>Удалить заметку</button>
              </>
            )}
            <button className="btn ghost" disabled={mark.isPending} onClick={() => setNote(null)}>{canWriteNote ? 'Отмена' : 'Закрыть'}</button>
          </div>
        </Sheet>
      )}

      <div className="two-col">
        <div className="stack lg">
          <section className="card take">
            <div className="take-row">
              <div>
                <p className="muted small">Осталось</p>
                <div className="qty" style={{ fontSize: 32 }}>{fmtQty(s.total)}<small>{m.unit}</small></div>
              </div>
              <div className="stepper" aria-label="Сколько списать">
                <button type="button" onClick={() => setDose(d => Math.max(0.5, d - (d > 1 ? 1 : 0.5)))}><Minus size={16} /></button>
                <input type="number" min={0.5} step="any" value={dose} onChange={e => setDose(Math.max(0, Number(e.target.value)))} />
                <button type="button" onClick={() => setDose(d => d + 1)}><Plus size={16} /></button>
              </div>
            </div>
            {m.blister_size && s.total > 0 && <p className="small muted">≈ {fmtQty(Math.round((s.total / m.blister_size) * 10) / 10)} бл. по {m.blister_size}</p>}
            {s.nearest_expiry && <p className="small muted">{good.some(p => p.expiry_date !== s.nearest_expiry) ? 'Ближайший срок годности — ' : 'Годен до '}
              {new Date(s.nearest_expiry + 'T00:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })} ({daysText(s.days_left!)})</p>}
            <div className="take-row take-actions">
              <button className="btn primary" disabled={s.total <= 0 || consume.isPending || dose <= 0} onClick={() => consume.mutate('')}>
                Принял(а) {fmtQty(dose)} {m.unit}
              </button>
              <button className="btn take-comment" aria-label="Принять с комментарием" title="Принять с комментарием"
                disabled={s.total <= 0 || consume.isPending || dose <= 0} onClick={() => setCommentOpen(true)}>
                <MessageSquarePlus size={20} /><span>С комментарием</span>
              </button>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Где лежит</h2>
              <button className="btn sm ghost" onClick={() => hasPlace ? setPlaceOpen(true) : requirePlus('shelf_plan', () => setPlaceOpen(true))}><MapPin size={16} />{hasPlace ? 'Изменить' : 'Отметить'}</button>
            </div>
            {hasPlace && plan.data ? (
              <ShelfMap plan={plan.data} place={{ x: m.place_x!, y: m.place_y!, r: m.place_r! }} />
            ) : <p className="muted small">Отметьте на схеме аптечки, где лежит это лекарство.</p>}
          </section>

          <section className="card recent-intakes">
            <div className="card-head">
              <h2>История приёма</h2>
              {!!intakes.data?.length && <Link to={`/history?medicine=${m.id}`} className="btn ghost sm"><Clock size={16} aria-hidden="true" />Вся история</Link>}
            </div>
            {intakes.data?.length
              ? <IntakeList items={intakes.data} />
              : <p className="muted small">Здесь появится, кто и когда принимал это лекарство.</p>}
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Упаковки</h2>
              <button className="btn sm primary" onClick={() => setPkgSheet({})}><Plus size={16} />Добавить</button>
            </div>
            {m.packages.length === 0 ? (
              <Empty icon="📦" title="Упаковок нет" text="Добавьте упаковку, чтобы следить за сроком и остатком." />
            ) : m.packages.map(p => {
              const max = Math.max(p.quantity, ...good.map(g => g.quantity), 1)
              return (
                <div key={p.id} className="pkg">
                  <div className="grow">
                    <div className="row" style={{ gap: 8 }}>
                      <strong>{fmtQty(p.quantity)} {m.unit}</strong>
                      {p.expired ? <span className="badge expired">Просрочена</span>
                        : p.quantity <= 0 ? <span className="badge out">Пустая</span>
                        : p.days_left !== null && p.days_left <= 30 ? <span className="badge expiring">{daysText(p.days_left)}</span> : null}
                    </div>
                    <div className="small muted">
                      Годен до {fmtDate(p.expiry_date)}
                      {p.location && <> · <MapPin size={12} style={{ verticalAlign: -1 }} /> {p.location}</>}
                      {p.batch && <> · серия {p.batch}</>}
                    </div>
                    {!p.expired && <div className="bar"><i style={{ width: `${Math.min(100, (p.quantity / max) * 100)}%` }} /></div>}
                  </div>
                  <button className="icon-btn" title="Изменить" onClick={() => setPkgSheet({ edit: p })}><Pencil size={16} /></button>
                  <button className="icon-btn" title="Удалить упаковку"
                    onClick={() => confirm(p.expired ? 'Удалить просроченную упаковку? Не забудьте её утилизировать.' : 'Удалить упаковку?') && removePkg.mutate(p.id)}>
                    <Trash2 size={16} />
                  </button>
                </div>
              )
            })}
          </section>
        </div>

        <div className="stack lg">
          <section className="card stack">
            <h2>От чего помогает</h2>
            {tags.length ? <div className="tag-cloud">{tags.map(t => <Link key={t} to={`/find?q=${encodeURIComponent(t)}`} className="chip">{t}</Link>)}</div>
              : <p className="muted">Не указано. <Link to={`/medicines/${m.id}/edit?focus=indications`} style={{ color: 'var(--primary)' }}>Добавить</Link>, чтобы работал подбор.</p>}
            {m.contraindications && <div className="alert warn"><span><b>Внимание:</b> {m.contraindications}</span></div>}
          </section>
          <section className="card">
            <h2 style={{ marginBottom: 12 }}>Подробности</h2>
            <dl className="kv">
              <dt>Вещество</dt><dd>{m.active_ingredient || '—'}</dd>
              <dt>Производитель</dt><dd>{m.manufacturer || '—'}</dd>
              <dt>Штрихкод</dt><dd>{m.gtin ? m.gtin.replace(/^0/, '') : '—'}</dd>
              {m.notes && <><dt>Заметки</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{m.notes}</dd></>}
            </dl>
          </section>
          <button className="btn danger" onClick={() => confirm(`Удалить «${m.name}» со всеми упаковками?`) && remove.mutate()}>
            <Trash2 size={17} />Удалить лекарство
          </button>
        </div>
      </div>

      {photoOpen && (
        <Sheet title={m.name} onClose={() => setPhotoOpen(false)}>
          <div className="stack">
            {m.photo_url && <img className="photo-full" src={m.photo_url} alt={`Фото: ${m.name}`} />}
            <PhotoPicker current={null} onChange={b => savePhoto.mutate(b)} />
            {m.photo_url && <button className="btn danger" disabled={savePhoto.isPending} onClick={() => savePhoto.mutate(null)}><Trash2 size={16} />Удалить фото</button>}
          </div>
        </Sheet>
      )}

      {commentOpen && (
        <CommentSheet title={`Принял(а) ${fmtQty(dose)} ${m.unit}`} submitLabel="Принял(а) и сохранить"
          pending={consume.isPending} onSubmit={c => consume.mutate(c)} onClose={() => setCommentOpen(false)} />
      )}

      {pkgSheet && (
        <PackageSheet med={m} edit={pkgSheet.edit} init={pkgSheet.init} onClose={() => setPkgSheet(null)}
          onSaved={d => { onSaved(d, pkgSheet.edit ? 'Упаковка обновлена' : 'Упаковка добавлена'); setPkgSheet(null) }} />
      )}
    </div>
  )
}

function PackageSheet({ med, edit, init, onClose, onSaved }: {
  med: Detail; edit?: Package; init?: PackageInput; onClose: () => void; onSaved: (d: Detail) => void
}) {
  const fam = useFamilyPath()
  const [p, setP] = useState<PackageInput>(edit
    ? { quantity: edit.quantity, expiry_date: edit.expiry_date, location: edit.location, batch: edit.batch }
    : { quantity: med.packages.at(-1)?.quantity || 1, expiry_date: null, location: med.packages.at(-1)?.location ?? null, ...init })
  const [blister, setBlister] = useState<number | null>(med.blister_size)
  const save = useMutation({
    mutationFn: async () => {
      if (blister !== med.blister_size) await api(fam(`/medicines/${med.id}`), { method: 'PATCH', body: { blister_size: blister } })
      return edit
      ? api<Detail>(fam(`/medicines/${med.id}/packages/${edit.id}`), { method: 'PATCH', body: p })
      : api<Detail>(fam(`/medicines/${med.id}/packages`), { body: p })
    },
    onSuccess: onSaved,
  })
  return (
    <Sheet title={edit ? 'Упаковка' : `Новая упаковка: ${med.name}`} onClose={onClose}>
      <form className="stack" onSubmit={e => { e.preventDefault(); save.mutate() }}>
        {init?.serial && <div className="alert ok">Срок и серия взяты из кода на упаковке</div>}
        <QuantityInput unit={med.unit} quantity={p.quantity} onQuantity={q => setP(prev => ({ ...prev, quantity: q }))}
          blisterSize={blister} onBlisterSize={setBlister} />
        <ExpiryInput value={p.expiry_date ?? null} onChange={v => setP(prev => ({ ...prev, expiry_date: v }))} />
        <label className="field"><span>Где лежит</span>
          <input className="input" placeholder="Кухня, верхняя полка" value={p.location ?? ''} onChange={e => setP({ ...p, location: e.target.value || null })} />
        </label>
        {save.error && <div className="alert error">{save.error.message}</div>}
        <button className="btn primary block" disabled={save.isPending}>{edit ? 'Сохранить' : 'Добавить упаковку'}</button>
      </form>
    </Sheet>
  )
}
