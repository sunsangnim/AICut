// 채팅 입력칸 아래의 모델·추론 고르기
import { useEffect, useRef, useState } from 'react'
import { AIS, type AiId, EFFORTS, type Model } from '../../core/ai'
import { AiIcon } from './AiIcon'
import { api } from './api'
import { Icon } from './Icon'
import { connected, setAi, setWho, usePrefs } from './prefs'

type Lists = Partial<Record<AiId, Model[] | string>> // 글자면 못 받은 까닭
const title = (id: AiId) => AIS.find(a => a.id === id)!.name
export function ModelPick({ who, busy }: { who: AiId; busy: boolean }) {
  const sets = usePrefs(s => s.ais), ais = connected(sets), set = sets[who] ?? {}
  const [open, setOpen] = useState(false), [lists, setLists] = useState<Lists>({}), [q, setQ] = useState(''), box = useRef<HTMLDivElement>(null), live = useRef(true)
  const load = (id: AiId, again = false) => { if (again) setLists(l => ({ ...l, [id]: undefined })); return api.aiModels(id, again).catch(e => String(e?.message ?? e)).then(v => { if (live.current) setLists(l => ({ ...l, [id]: v })) }) }
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  useEffect(() => { load(who) }, [who, set.path])
  useEffect(() => {
    if (!open) return
    setQ(''); for (const a of ais) if (!Array.isArray(lists[a.id])) load(a.id)
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('pointerdown', out, true); return () => removeEventListener('pointerdown', out, true)
  }, [open])
  useEffect(() => { if (busy) setOpen(false) }, [busy])
  const of = (id: AiId) => { const l = lists[id]; return Array.isArray(l) ? l : [] }
  const now = of(who).find(m => m.id === (set.model ?? '')), efforts = now?.efforts ?? (set.effort ? [set.effort] : []), at = efforts.indexOf(set.effort ?? '') + 1
  const pick = (id: AiId, m: Model) => { const e = sets[id]?.effort; if (id !== who) setWho(id); setAi(id, { model: m.id, ...(e && !m.efforts.includes(e) ? { effort: '' } : {}) }) }
  const find = q.trim().toLowerCase(), rows = (find ? ais.map(a => a.id) : [who]).flatMap(id => of(id).filter(m => !find || `${m.name} ${m.id} ${title(id)}`.toLowerCase().includes(find)).map(m => ({ id, m })))
  const state = lists[who], label = now?.name ?? (set.model || '기본 모델')
  return <div className="pickbar" ref={box} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}>
    <button className="picked" disabled={busy} aria-expanded={open} title="모델과 추론 정도 고르기" onClick={() => setOpen(!open)}><AiIcon name={who} size={14} /><span>{label}{set.effort && ` · ${EFFORTS[set.effort] ?? set.effort}`}</span><Icon name="down" size={12} /></button>
    {open && <div className="picker" role="dialog" aria-label="모델 고르기">
      <div className="top"><Icon name="search" size={14} /><input autoFocus aria-label="모델 찾기" value={q} placeholder="모든 모델 찾기" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key !== 'Escape') e.stopPropagation() }} /><button aria-label="목록 새로 받기" title="목록 새로 받기" onClick={() => load(who, true)}><Icon name="next" size={14} /></button></div>
      <nav>{ais.map(a => <button key={a.id} title={a.name} aria-label={a.name} aria-pressed={a.id === who} className={a.id === who ? 'on' : ''} onClick={() => { setQ(''); setWho(a.id) }}><AiIcon name={a.id} /></button>)}</nav>
      <div className="models">
        {rows.map(({ id, m }) => { const on = id === who && m.id === (set.model ?? ''); return <button key={id + m.id} aria-pressed={on} className={on ? 'on' : ''} title={m.id} onClick={() => pick(id, m)}>{find && <AiIcon name={id} size={14} />}<span>{m.name}</span>{on && <Icon name="check" size={14} />}</button> })}
        {!find && !state && <p role="status">목록을 받는 중…</p>}{!find && typeof state === 'string' && <p className="bad">{state}</p>}
        {!find && !now && set.model && <button className="on" aria-pressed><span>{set.model}</span><Icon name="check" size={14} /></button>}
        {find && !rows.length && /^[\w.:/-]+$/.test(q.trim()) && <button onClick={() => { setAi(who, { model: q.trim() }); setQ('') }}><span>{title(who)}에 "{q.trim()}" 직접 쓰기</span></button>}
      </div>
      <label className="effort"><b>추론</b>{efforts.length ? <><input type="range" aria-label="추론 정도" aria-valuetext={at ? EFFORTS[efforts[at - 1]] : '기본'} min={0} max={efforts.length} step={1} value={at} onChange={e => setAi(who, { effort: efforts[+e.target.value - 1] ?? '' })} /><span>{at ? EFFORTS[efforts[at - 1]] ?? set.effort : '기본'}</span></> : <span className="mute">{now ? '이 모델은 추론을 조절할 수 없어요' : '목록에 있는 모델을 고르면 조절할 수 있어요'}</span>}</label>
    </div>}
  </div>
}
