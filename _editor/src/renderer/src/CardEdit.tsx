// 미리보기 화면의 도네카드 위에서 바로 글을 고친다
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { parts, rewrite } from '../../core/card'
import { same } from '../../core/merge'
import { redraw } from './CardBox'
import { player } from './player'
import { commit, fail, find, height, patch, S, type Sel, width } from './store'

/** Enter 나 바깥 누르기로 확정, Shift+Enter 줄바꿈, Esc 취소. k = 화면 px / 작업 px */
export function CardEdit({ s, w, k, done }: { s: Sel; w: number; k: number; done: () => void }) {
  const old = useRef(find(S.cfg, s)?.card ?? {}).current, spec = useRef(S.project?.spec).current, over = useRef(false), alive = useRef(true)
  const [v, setV] = useState({ name: String(old.name ?? ''), amount: String(old.amount ?? ''), text: String(old.text ?? '') }), last = useRef(v); last.current = v
  const line = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), p = parts(w * k, width() > height())
  const save = async (keep: boolean) => {
    if (over.current) return
    over.current = true
    const card = rewrite(old, last.current), before = rewrite(old, { name: String(old.name ?? ''), amount: String(old.amount ?? ''), text: String(old.text ?? '') })
    try {
      if (keep && !same(card, before)) {
        const img = await redraw(card)
        await player.ready(img) // 새 그림이 뜰 때까지 카드가 비지 않게
        if (S.project?.spec === spec && find(S.cfg, s)) commit(patch(S.cfg, s, { card, img }))
      }
      if (alive.current) done()
    } catch (e) { over.current = false; fail(e) }
  }
  const latest = useRef(save); latest.current = save
  useEffect(() => { alive.current = true; const t = box.current!.firstElementChild as HTMLTextAreaElement; t.setSelectionRange(t.value.length, t.value.length); return () => { alive.current = false; latest.current(true) } }, [])
  useLayoutEffect(() => { // 칸에 들어가는 가장 큰 글씨 (완성 카드와 같은 방식)
    const l = line.current!, b = box.current!, t = b.firstElementChild as HTMLElement
    for (let f = 58 * p.k; f > 5; f -= 0.5) { l.style.fontSize = `${f}px`; if (l.scrollWidth <= l.clientWidth) break }
    for (let f = 96 * p.k; f > 5; f -= 0.5) { t.style.fontSize = `${f}px`; if (t.offsetHeight <= b.clientHeight - 24 * p.k) break }
  }, [v, p.k])
  const field = (key: 'name' | 'amount' | 'text', label: string, max: number) => ({ 'aria-label': label, maxLength: max, value: v[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...last.current, [key]: e.target.value }) })
  return <div className="cardedit" onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
    onMouseDown={e => { if (!(e.target as HTMLElement).matches('input,textarea')) e.preventDefault() }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) save(true) }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.nativeEvent.isComposing) return
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(true) }
      if (e.key === 'Escape') save(false)
    }}>
    <div className="cline" ref={line} style={{ height: p.line }}><input className="cname" placeholder="닉네임" {...field('name', '닉네임', 40)} /><span>님이 🧀</span><input className="camount" placeholder="금액" {...field('amount', '금액', 14)} /><span>후원!</span></div>
    <div className="ctext" ref={box} style={{ height: p.text, borderRadius: 28 * p.k, padding: `0 ${35 * p.k}px` }}><textarea autoFocus rows={1} placeholder="메시지" {...field('text', '메시지', 300)} /></div>
  </div>
}
