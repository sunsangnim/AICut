import { useState } from 'react'
import type { Layer } from '../../core/image'
import { api, fileName, join, mediaUrl } from './api'
import { Icon } from './Icon'
import { addFiles, addScene, addText, change, commit, cutout, duplicate, endBrush, exportAs, I, layer, moveLayer, patchLayer, redo, removeLayer, setI, undo, useImage } from './image'
import { Num } from './Inspector'
import { bitmap, FONTS, isMissing } from './paint'
import { useStore } from './store'

const label = (l: Layer) => l.name ?? (l.type === 'text' ? l.text.replaceAll('*', '').replaceAll('\n', ' ') || '빈 글자' : fileName(l.img))
const Color = ({ name, v, on }: { name: string; v: string; on: (c: string) => void }) => <label className="color"><span>{name}</span><input type="color" value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#000000'} onChange={e => on(e.target.value)} /></label>
const Bar = ({ name, v, min, max, step = 0.01, was, on, show }: { name: string; v: number; min: number; max: number; step?: number; was: number; on: (n: number) => void; show?: (n: number) => string }) =>
  <label className="rng" title="두 번 누르면 처음 값으로"><span>{name}</span><input type="range" min={min} max={max} step={step} value={v} onChange={e => on(+e.target.value)} onDoubleClick={() => on(was)} /><output>{show ? show(v) : Math.round(v)}</output></label>
const pct = (n: number) => `${Math.round(n * 100)}%`

export function ImagePanel() {
  const file = useImage(s => s.file), un = useImage(s => s.undo.length), re = useImage(s => s.redo.length), sel = useImage(s => s.sel), clips = useStore(s => s.cfg.items.length), no = !file
  return <>
    <div className="itools tools"><span className="tab"><Icon name="layers" />레이어</span>
      <button disabled={no || !clips} title="재생 위치의 장면을 자막·효과 없이 원본 화질로 깔기" onClick={() => addScene(true)}><Icon name="video" />장면 원본</button><button disabled={no || !clips} title="재생 위치의 장면을 자막·짤까지 완성본 그대로 깔기" onClick={() => addScene(false)}><Icon name="monitor" />완성 장면</button>
      <button disabled={no} onClick={async () => addFiles(await api.pick('image'))}><Icon name="image" />그림</button><button disabled={no} onClick={addText}><Icon name="caption" />글자</button>
      <button disabled={!un} onClick={undo} title="Ctrl+Z"><Icon name="back" />되돌리기</button><button disabled={!re} onClick={redo} title="Ctrl+Y"><Icon name="next" />다시</button><button className="danger" disabled={!sel} onClick={() => removeLayer()}><Icon name="trash" />지우기</button><span className="grow" />
      <button disabled={no} onClick={() => exportAs('png')}>PNG 저장</button><button className="primary" disabled={no} title="유튜브 썸네일 한도(2MB)에 맞춰 저장" onClick={() => exportAs('jpg')}><Icon name="export" />JPG 저장</button></div>
    <div className="ibody"><Layers /><Props /></div>
  </>
}
function Layers() {
  const doc = useImage(s => s.doc), sel = useImage(s => s.sel), file = useImage(s => s.file), [over, setOver] = useState(''), top = [...doc.layers].reverse()
  if (!file) return <div className="layers" />
  const flag = (l: Layer, k: 'hidden' | 'lock') => commit(patchLayer(I.doc, l._id, { [k]: l[k] ? undefined : true }))
  return <div className="layers">
    {top.map(l => <div key={l._id} className={`lay${l._id === sel ? ' on' : ''}${l.hidden ? ' off' : ''}${over === l._id ? ' over' : ''}${isMissing(I.base, l.img) ? ' miss' : ''}`} title={label(l)} draggable onClick={() => { endBrush(); setI({ sel: l._id }) }}
      onDragStart={e => { e.dataTransfer.setData('application/x-layer', l._id); e.dataTransfer.effectAllowed = 'move' }} onDragOver={e => { if (e.dataTransfer.types.includes('application/x-layer')) { e.preventDefault(); e.stopPropagation(); setOver(l._id) } }} onDragLeave={() => setOver('')}
      onDrop={e => { const id = e.dataTransfer.getData('application/x-layer'); setOver(''); if (id && id !== l._id) { e.preventDefault(); moveLayer(id, I.doc.layers.findIndex(x => x._id === l._id)) } }}>
      <button aria-label={l.hidden ? '보이기' : '숨기기'} title={l.hidden ? '보이기' : '숨기기'} onClick={e => { e.stopPropagation(); flag(l, 'hidden') }}><Icon name={l.hidden ? 'eyeOff' : 'eye'} /></button>
      {l.type === 'image' ? <img src={mediaUrl(join(I.base, l.img))} /> : <span className="ic"><Icon name="caption" /></span>}<span className="nm">{label(l)}</span>
      <button className={l.lock ? 'held' : ''} aria-label={l.lock ? '잠금 풀기' : '잠그기'} title={l.lock ? '잠금 풀기' : '화면에서 안 잡히게 잠그기'} onClick={e => { e.stopPropagation(); flag(l, 'lock') }}><Icon name={l.lock ? 'lock' : 'unlock'} /></button></div>)}
    <div className="lay base" onClick={() => { endBrush(); setI({ sel: null }) }}><Color name="바탕색" v={doc.bg} on={bg => commit({ ...I.doc, bg }, 'bg')} /></div>
  </div>
}
function Props() {
  useImage(s => s.doc); const sel = useImage(s => s.sel), brush = useImage(s => s.brush), size = useImage(s => s.size), jobs = useStore(s => s.jobs), l = layer(sel), W = I.doc.size[0], H = I.doc.size[1]
  if (!l) return <div className="iprops" />
  const up = change, num = (n: string, k: string, step = 1, was?: number) => <Num label={n} v={l[k] ?? was ?? 0} step={step} on={v => up({ [k]: v })} />, busy = jobs.some(j => j.label.startsWith('누끼')), text = l.type === 'text'
  const pen = (b: 'erase' | 'restore') => brush === b ? endBrush() : setI({ brush: b }), idx = I.doc.layers.indexOf(l)
  return <div className="iprops" key={l._id}>
    {text ? <section><h4>글자</h4><textarea className="capinput" value={l.text} rows={2} title="*별표*로 감싼 글은 강조색이 돼요" onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') e.currentTarget.blur() }} onChange={e => up({ text: e.target.value }, 'text')} />
      <div className="row"><select aria-label="글꼴" value={l.font ?? 'Cafe24Ssurround'} style={{ fontFamily: `"${l.font ?? 'Cafe24Ssurround'}"` }} onChange={e => up({ font: e.target.value })}>{FONTS.map(([f, n]) => <option key={f} value={f} style={{ fontFamily: `"${f}"` }}>{n}</option>)}</select>
        {([['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']] as const).map(([a, n]) => <button key={a} className={(l.align ?? 'center') === a ? 'on' : ''} aria-label={`${n} 맞춤`} title={`${n} 맞춤`} onClick={() => up({ align: a })}><Icon name={a} /></button>)}</div>
      <div className="row">{num('크기', 'size')}{num('줄 간격', 'lh', 0.05, 1.1)}</div><div className="row"><Color name="글자색" v={l.color ?? '#ffffff'} on={c => up({ color: c }, 'color')} /><Color name="강조색" v={l.hl ?? '#ffd200'} on={c => up({ hl: c }, 'hl')} /></div>
      <div className="row"><button className={l.box ? 'on' : ''} onClick={() => up({ box: l.box ? undefined : '#000000' })}>글 상자</button>{l.box && <><Color name="상자색" v={l.box} on={c => up({ box: c }, 'box')} />{num('여백', 'boxPad', 2, Math.round(l.size * 0.2))}</>}</div></section>
      : <><section><h4>누끼</h4><div className="row"><button disabled={busy} title="캐릭터·그림에 맞는 누끼. 대상만 보이게 자른 뒤 하면 더 잘 돼요" onClick={() => { endBrush(); cutout('char') }}>캐릭터 따기</button><button disabled={busy} title="사람·동물·물건 사진에 맞는 누끼" onClick={() => { endBrush(); cutout('thing') }}>사물 따기</button>{l.mask && <button onClick={() => { endBrush(); up({ mask: undefined }) }}>누끼 빼기</button>}</div>
        <div className="row"><button className={brush === 'erase' ? 'on' : ''} onClick={() => pen('erase')}><Icon name="eraser" />붓으로 지우기</button><button className={brush === 'restore' ? 'on' : ''} onClick={() => pen('restore')}><Icon name="pen" />되살리기</button></div>
        {brush && <Bar name="붓 크기 [ ]" v={size} min={4} max={400} step={1} was={40} on={n => setI({ size: n })} />}</section>
        <section><h4>보정</h4><Bar name="밝기" v={l.bright ?? 1} min={0} max={2} was={1} show={pct} on={v => up({ bright: v }, 'bright')} /><Bar name="대비" v={l.contrast ?? 1} min={0} max={2} was={1} show={pct} on={v => up({ contrast: v }, 'contrast')} /><Bar name="채도" v={l.sat ?? 1} min={0} max={2} was={1} show={pct} on={v => up({ sat: v }, 'sat')} /><Bar name="흐림" v={l.blur ?? 0} min={0} max={60} step={0.5} was={0} on={v => up({ blur: v }, 'blur')} /></section></>}
    <section><h4>자리</h4><div className="row">{num('가로', 'x')}{num('세로', 'y')}</div><div className="row">{!text && num('폭', 'w')}{num('회전', 'rot')}</div>
      <div className="row"><button onClick={() => up({ x: W / 2, y: H / 2 })}>가운데로</button>{!text && <><button onClick={() => { const b = bitmap(I.base, l); if (b) up({ x: W / 2, y: H / 2, w: Math.ceil(Math.max(W, H * b.w / b.h) - 0.5), rot: undefined }) }}>꽉 채우기</button><button className={l.flip ? 'on' : ''} onClick={() => up({ flip: l.flip ? undefined : true })}>좌우 뒤집기</button></>}<button title="Ctrl+D" onClick={duplicate}>복제</button></div>
      <div className="row"><button disabled={idx === I.doc.layers.length - 1} onClick={() => moveLayer(l._id, idx + 1)}>앞으로</button><button disabled={!idx} onClick={() => moveLayer(l._id, idx - 1)}>뒤로</button></div><Bar name="불투명도" v={l.opacity ?? 1} min={0} max={1} was={1} show={pct} on={v => up({ opacity: v }, 'opacity')} /></section>
    <section><h4>테두리·그림자</h4><Bar name="테두리" v={l.stroke ?? 0} min={0} max={60} step={1} was={0} on={v => up({ stroke: v }, 'stroke')} /><Bar name="그림자" v={l.shadow ?? 0} min={0} max={100} step={1} was={0} on={v => up({ shadow: v }, 'shadow')} />
      <div className="row"><Color name="테두리색" v={l.strokeColor ?? (text ? '#000000' : '#ffffff')} on={c => up({ strokeColor: c }, 'sc')} /><Color name="그림자색" v={l.shadowColor ?? '#000000'} on={c => up({ shadowColor: c }, 'shc')} /></div>
      <div className="row">{num('그림자 가로', 'shadowX')}{num('세로', 'shadowY')}</div>{(!text ? !l.mask : l.box) && <Bar name="둥글게" v={l.radius ?? 0} min={0} max={200} step={1} was={0} on={v => up({ radius: v }, 'radius')} />}</section>
  </div>
}
