// 도네카드 만들기·고치기 창
import { useEffect, useRef, useState } from 'react'
import { BACK, type Card, dropKin, hides, inSlot, stale, tidy } from '../../core/card'
import { cellOf } from '../../core/camera'
import { type Cfg, outTime, round, spans, totalOf } from '../../core/timeline'
import { addSfx, layIn } from './actions'
import { api, fileName, isAudio, isImage, isVideo, join, mediaUrl } from './api'
import { dropped } from './actions'
import { Icon } from './Icon'
import { player } from './player'
import { at, commit, fail, height, newId, placed, S, toast, useStore, width } from './store'

const DIR = '사용소스\\도네카드'
const draw = (card: Card, dir: string) => { const c = cellOf(S.cfg); return api.ask('card', { card: { ...card, mosaic: card.mosaic ?? hides(card.name) }, size: [width(), height()], band: c.band, vh: c.vh, dir }) }
const keep = (base: string, r: any) => ({ img: r.img.slice(base.length + 1).replaceAll('\\', '/'), x: r.x, y: r.y, w: r.w })
/** 글을 고친 카드를 다시 그려 작업 폴더에 두고 그 경로를 준다 */
export const redraw = async (card: Card) => { const base = S.project!.base; return keep(base, await draw(card, join(base, DIR))).img }

/** AI가 card 만 적어 둔 자리에 그림, 자리, 뒤 흐림, 짤을 채운다 */
export async function dressCards(before: Cfg, after: Cfg, note: (t: string) => void): Promise<Cfg> {
  const p = S.project!, c = structuredClone(after)
  const was = new Map<string, Card | undefined>(before.items.flatMap(i => (i.overlays ?? []).map((o: any) => [o._id, o.card] as [string, Card | undefined])))
  for (const [n, o] of stale(before, c)) {
    const it = c.items[n], { meme } = o; delete o.meme; o._id ??= newId()
    try {
      const card = tidy(o.card, was.get(o._id)), r = await draw(card, join(p.base, DIR)), had = !!o.img, k = keep(p.base, r)
      Object.assign(o, had ? { card, img: k.img } : { fade: [0, 0], back: BACK, ...o, card, ...k })
      if (meme) {
        // AI가 적은 경로라서 확인한다 (네트워크 경로는 main/net.ts 가 막는다)
        if (typeof meme !== 'string' || /[\\/]_secrets[\\/]/i.test(meme) || !(isImage(meme) || isVideo(meme))) throw new Error(`짤로 쓸 수 없는 경로예요: ${meme}`)
        const kin = await layIn(join(p.base, meme), it, o.t, r.slot)
        it.overlays = it.overlays.filter((v: any) => v.card_of !== o._id); it.overlays.splice(it.overlays.indexOf(o) + 1, 0, { ...kin, _id: newId(), card_of: o._id })
      }
    } catch (e: any) { note(`도네카드 오류 · ${e?.message ?? e}`); if (!o.img) it.overlays = it.overlays.filter((v: any) => v !== o) }
  }
  return c
}

let show: (id: string | null | undefined) => void = () => {}
/** id 가 있으면 그 카드를 고치고, 없으면 지금 재생 위치에 새로 */
export const openCard = (id?: string) => { if (!S.cfg.items.length) return toast('먼저 영상을 넣어 주세요', true); player.pause(); show(id ?? null) }
export function CardBox() {
  const [id, set] = useState<string | null | undefined>(), spec = useStore(s => s.project?.spec)
  useEffect(() => { show = set; return () => { show = () => {} } }, [])
  useEffect(() => set(undefined), [spec])
  return id === undefined || !S.cfg.items.length ? null : <Box key={String(id)} id={id} done={() => set(undefined)} />
}

function Box({ id, done }: { id: string | null; done: () => void }) {
  const p = useRef(placed()).current, base = S.project!.base, n0 = id ? S.cfg.items.findIndex(i => (i.overlays ?? []).some((o: any) => o._id === id)) : -1
  const old = id ? S.cfg.items[n0]?.overlays.find((o: any) => o._id === id) : null, kin = id ? S.cfg.items[n0]?.overlays.find((o: any) => o.card_of === id) : null
  const T0 = useRef(old ? outTime(p, n0, old.t[0]) : player.T).current
  const [name, setName] = useState(old?.card.name ?? '익명의 후원자'), [amount, setAmount] = useState(old?.card.amount ?? '1,000'), [text, setText] = useState(old?.card.text ?? ''), [mosaic, setMosaic] = useState<boolean | null>(old?.card.mosaic ?? null)
  const [len, setLen] = useState(String(old ? round(old.t[1] - old.t[0], 2) : 4)), [meme, setMeme] = useState<string>(kin ? join(base, kin.video ?? kin.img) : ''), [sound, setSound] = useState(''), [pic, setPic] = useState<any>(null), [busy, setBusy] = useState(false), [over, setOver] = useState(false)
  const last = localStorage.getItem('card.sound') ?? '', hide = mosaic ?? hides(name), card = tidy({ name: name.trim(), amount: amount.trim(), text: text.trim(), mosaic: hide }), key = JSON.stringify(card), bg = useRef<HTMLCanvasElement>(null)
  const W = width(), H = height(), cell = cellOf(S.cfg), pc = (v: number, all: number) => `${v / all * 100}%`
  useEffect(() => { // 뒤에 지금 장면을 깐다
    if (old) player.seek(Math.max(T0 - 0.05, 0))
    const draw = () => { const s = document.querySelector<HTMLCanvasElement>('.stage canvas'), c = bg.current; if (s && c) { c.width = s.width; c.height = s.height; c.getContext('2d')!.drawImage(s, 0, 0) } }
    const t = setInterval(draw, 200); draw(); return () => clearInterval(t)
  }, [])
  useEffect(() => { let on = true; const t = setTimeout(() => draw(card, join(base, '.edit\\도네카드')).then(r => on && setPic(r)).catch(fail), 150); return () => { on = false; clearTimeout(t) } }, [key])
  const pickMeme = (l: string[]) => { const f = l.find(f => isImage(f) || isVideo(f)); if (f) setMeme(f); else if (l.length) toast('사진, 움짤, 영상만 넣을 수 있어요', true) }
  const secs = parseFloat(len), ok = !busy && secs >= 0.2
  const go = async () => {
    if (!ok) return
    setBusy(true)
    try {
      const spec = S.project?.spec, s = old ? { item: n0, t: old.t[0] } : at(T0), i = placed()[s.item], it = S.cfg.items[s.item], t0 = old ? s.t : Math.max(s.t, i.a), pl = placed(), end = old?.span ? i.a + totalOf(pl) - i.off - i.lead : i.b, t = [t0, round(Math.min(t0 + secs, end), 4)], span = old?.span && spans(pl, s.item, t[1])
      if (t[1] - t[0] < 0.1) throw new Error('컷이 끝나는 자리라 넣을 수 없어요. 재생 위치를 조금 앞으로 옮겨 주세요')
      const r = await draw(card, join(base, DIR)), my = old?._id ?? newId()
      const same = kin && meme === join(base, kin.video ?? kin.img)
      const next = !meme ? null : same ? { ...kin, t } : { ...await layIn(meme, it, t, r.slot), _id: newId(), card_of: my }
      if (S.project?.spec !== spec) return
      const o = old ? { ...old, card, img: keep(base, r).img, t } : { _id: my, card, ...keep(base, r), t, fade: [0, 0], back: BACK }
      const put = (l: any[] = []) => { const rest = l.filter(v => v.card_of !== my), k = rest.findIndex(v => v._id === my), pair = [o, ...(next ? [next] : [])]; return k < 0 ? [...rest, ...pair] : [...rest.slice(0, k), ...pair, ...rest.slice(k + 1)] }
      const c = dropKin(S.cfg, my)
      for (const v of [o, next] as any[]) if (v) { if (span) v.span = true; else delete v.span }
      commit({ ...c, items: c.items.map(x => x._id === it._id ? { ...x, overlays: put(x.overlays) } : x) })
      if (sound) { localStorage.setItem('card.sound', sound); await addSfx(sound, T0) }
      if (t[1] - t[0] < secs - 0.05) toast(`컷이 끝나는 곳까지 ${(t[1] - t[0]).toFixed(1)}초만 넣었어요`)
      done()
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const [size, setSize] = useState<[number, number]>([16, 9]), slot = pic?.slot, m = slot && inSlot(slot, ...size)
  const place = m && { left: pc(m.x, W), top: pc(m.y - cell.band, cell.vh), width: pc(m.w, W) }
  return <div className="modal" onKeyDown={e => { if (e.key === 'Escape' && !busy) done() }}><div className="cardbox" role="dialog" aria-label="도네카드"><h3>도네카드 <span className="mute">{old ? '고치기' : `${T0.toFixed(2)}초부터`}</span></h3>
    <div className="cols"><div className="form">
      <label>닉네임<input autoFocus value={name} maxLength={40} onChange={e => { setName(e.target.value); setMosaic(null) }} /></label>
      <label className="check"><input type="checkbox" checked={hide} onChange={e => setMosaic(e.target.checked)} />닉네임 모자이크</label>
      <label>금액<input value={amount} maxLength={14} onChange={e => setAmount(e.target.value)} /></label>
      <label>메시지<textarea rows={3} value={text} maxLength={300} placeholder="비워 두면 상자 없이 후원 줄만 나와요" onChange={e => setText(e.target.value)} /></label>
      <label>보여 줄 시간<span className="row"><input type="number" min={0.2} step={0.5} value={len} onChange={e => setLen(e.target.value)} />초</span></label>
      <div>짤<span className="row"><button onClick={async () => pickMeme(await api.pick('files'))}><Icon name="image" />{meme ? fileName(meme) : '고르기'}</button>{meme && <button aria-label="짤 빼기" title="짤 빼기" onClick={() => setMeme('')}><Icon name="close" size={13} /></button>}</span></div>
      {!old && <div>효과음<span className="row"><button onClick={async () => { const [f] = await api.pick('files'); if (!f) return; isAudio(f) ? setSound(f) : toast('소리 파일을 골라 주세요', true) }}><Icon name="sound" />{sound ? fileName(sound) : '고르기'}</button>
        {sound ? <button aria-label="효과음 빼기" title="효과음 빼기" onClick={() => setSound('')}><Icon name="close" size={13} /></button> : last && <button title="지난번에 쓴 효과음" onClick={async () => await api.exists(last) ? setSound(last) : toast('지난번 효과음 파일이 없어요', true)}>{fileName(last)}</button>}</span></div>}
    </div>
    <div className={over ? 'cardview over' : 'cardview'} style={{ aspectRatio: `${W}/${cell.vh}` }} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.stopPropagation(); setOver(false); pickMeme(dropped(e)) }}>
      <canvas ref={bg} style={{ top: pc(-cell.band, cell.vh), height: pc(H, cell.vh) }} />
      {pic && <img alt="카드 미리보기" src={mediaUrl(pic.img)} style={{ left: pc(pic.x, W), top: pc(pic.y - cell.band, cell.vh), width: pc(pic.w, W) }} />}
      {slot && !meme && <div className="slot" style={{ left: pc(slot[0], W), top: pc(slot[1] - cell.band, cell.vh), width: pc(slot[2] - slot[0], W), height: pc(slot[3] - slot[1], cell.vh) }}>짤을 여기로 끌어다 놓으세요</div>}
      {meme && place && (isVideo(meme) ? <video key={meme} src={mediaUrl(meme)} muted loop autoPlay style={place} onLoadedMetadata={e => setSize([e.currentTarget.videoWidth, e.currentTarget.videoHeight])} /> : <img key={meme} alt="" src={mediaUrl(meme)} style={place} onLoad={e => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />)}
    </div></div>
    <div className="row"><span className="grow" /><button disabled={busy} onClick={done}>취소</button><button className="primary" disabled={!ok} onClick={go}>{busy ? '만드는 중' : old ? '고치기' : '넣기'}</button></div>
  </div></div>
}
