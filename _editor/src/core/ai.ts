/** 채팅에서 쓸 수 있는 AI 와, 각 도구가 한 줄씩 내보내는 JSON 읽기 */
export type AiId = 'claude' | 'codex' | 'gemini' | 'grok'
export const AIS: { id: AiId; name: string; about: string }[] = [
  { id: 'claude', name: '클로드', about: 'Claude Code · 클로드 계정으로 로그인' },
  { id: 'codex', name: '지피티', about: 'Codex · ChatGPT 계정으로 로그인' },
  { id: 'gemini', name: '제미나이', about: 'Antigravity CLI · 구글 계정으로 로그인' },
  { id: 'grok', name: '그록', about: 'Grok Build · 그록(xAI) 계정으로 로그인' },
]
/** 고를 수 있는 모델. id 가 '' 이면 그 도구의 기본 모델 */
export interface Model { id: string; name: string; efforts: string[] }
/** 추론 정도 (약한 것부터). 모델마다 쓸 수 있는 것이 다르다 */
export const EFFORTS: Record<string, string> = { none: '없음', minimal: '최소', low: '낮음', medium: '중간', high: '높음', xhigh: '매우 높음', max: '최대', ultra: '울트라' }
const SCALE = Object.keys(EFFORTS), scale = (l: string[]) => SCALE.filter(e => l.includes(e))
const TIER = /-(none|minimal|low|medium|high|xhigh|max)$/
/** 각 도구가 알려 준 모델 목록 읽기. 맨 앞은 늘 기본 모델 */
export function readModels(who: AiId, out: string): Model[] {
  let list: Model[] = [], first: Model | undefined
  if (who === 'claude') {
    const raw: any[] = out.split('\n').flatMap(l => { try { const j = JSON.parse(l); return j.type === 'control_response' ? j.response?.response?.models ?? [] : [] } catch { return [] } })
    const of = (m: any): Model => ({ id: m.value, name: m.displayName, efforts: scale(m.supportedEffortLevels ?? []) }), d = raw.find(m => m.value === 'default')
    list = raw.filter(m => m !== d).map(of)
    if (d) { const same = raw.find(m => m !== d && m.resolvedModel === d.resolvedModel)?.displayName; first = { ...of(d), id: '', name: same ? `기본 (${same})` : '기본 모델' } }
  } else if (who === 'codex') {
    list = JSON.parse(out).models.filter((m: any) => m.visibility === 'list').map((m: any) => ({ id: m.slug, name: m.display_name, efforts: scale((m.supported_reasoning_levels ?? []).map((e: any) => e.effort)) }))
  } else if (who === 'gemini') { // 추론 정도마다 한 줄씩 나와서 하나로 묶는다
    const by = new Map<string, Model>()
    for (const l of out.split('\n')) {
      const [slug, name] = l.trim().split('\t'); if (!name) continue
      const tier = TIER.exec(slug)?.[1], id = tier ? slug.replace(TIER, '') : slug, m = by.get(id) ?? { id, name: tier ? name.replace(/\s*\([^)]*\)$/, '') : name, efforts: [] }
      by.set(id, { ...m, efforts: scale([...m.efforts, ...(tier ? [tier] : [])]) })
    }
    list = [...by.values()]
  } else list = [...new Set(out.match(/\bgrok-[\w.-]*\w/g) ?? [])].map(id => ({ id, name: id, efforts: ['low', 'medium', 'high'] }))
  if (!list.length) throw new Error('모델 목록이 비어 있어요')
  const some = list.filter(m => m.efforts.length) // 기본 모델이 무엇인지 모르면 모든 모델이 받는 것만
  return [first ?? { id: '', name: '기본 모델', efforts: SCALE.filter(e => some.length && some.every(m => m.efforts.includes(e))) }, ...list]
}
/** 모델과 추론 정도를 넘기는 옵션 (네 도구가 같은 이름을 쓴다) */
export function modelArgs(who: AiId, v: { model?: string; effort?: string }) {
  const model = v.model && who === 'gemini' && v.effort ? v.model.replace(TIER, '') : v.model // 이름에 추론 정도가 붙어 있으면 옵션과 부딪친다
  return [...(model ? ['--model', model] : []), ...(v.effort ? ['--effort', v.effort] : [])]
}
export type AiEvent = { type: 'text'; text: string } | { type: 'new' } | { type: 'tool'; text: string }

const TOOL: [RegExp, string][] = [[/edit|write|replace|file_change|patch/i, '편집 고치는 중'], [/grep|glob|search|find|list/i, '찾는 중'], [/read|view/i, '파일 읽는 중'], [/bash|shell|command|execute|terminal/i, '명령 실행 중']]
const tool = (n = '') => TOOL.find(t => t[0].test(n))?.[1] ?? '작업 중'
const denied = /permission check failed|denied permission|permission denied/i

export function reader(who: AiId, on: (e: AiEvent) => void, session?: string) {
  const r = { session, error: '', said: false }, blocked: string[] = []
  let step = -1, fresh = true
  const say = (text: string) => { r.said = true; on({ type: 'text', text }) }
  const report = () => { if (blocked.length) { on({ type: 'new' }); say(`권한이 없어 막힌 일: ${[...new Set(blocked)].map(b => b.replace(/\s+/g, ' ')).map(b => b.length > 90 ? b.slice(0, 90) + '…' : b).join(', ')}`) } }
  const read: Record<AiId, (e: any) => void> = {
    claude: e => {
      if (e.session_id) r.session = e.session_id
      const s = e.type === 'stream_event' && !e.parent_tool_use_id ? e.event : null
      if (s?.type === 'content_block_start' && s.content_block.type === 'text') on({ type: 'new' })
      if (s?.type === 'content_block_delta' && s.delta.type === 'text_delta') say(s.delta.text)
      if (s?.type === 'content_block_start' && s.content_block.type === 'tool_use') on({ type: 'tool', text: tool(s.content_block.name) })
      if (e.type === 'result') {
        if (e.is_error) r.error = String(e.result ?? e.subtype)
        else if (!r.said && e.result) say(e.result)
        for (const d of e.permission_denials ?? []) blocked.push(`${d.tool_name}${d.tool_input?.command ? `: ${d.tool_input.command}` : ''}`)
        report()
      }
    },
    codex: e => {
      if (e.type === 'thread.started') r.session = e.thread_id
      if (e.type === 'item.completed' && e.item.type === 'agent_message') { on({ type: 'new' }); say(e.item.text) }
      if (e.type === 'item.started') on({ type: 'tool', text: tool(e.item.type) })
      if (e.type === 'turn.failed' || e.type === 'error') r.error = e.error?.message ?? e.message ?? '지피티 오류'
    },
    gemini: e => {
      const s = e.step_update, id = e.conversation_id ?? s?.conversation_id ?? e.result?.conversation_id
      if (id) r.session = id
      if (s?.step_type === 'agent_response' && s.text_delta) { if (s.step_index !== step) { step = s.step_index; on({ type: 'new' }) } say(s.text_delta) }
      if (s?.step_type === 'tool') {
        if (s.state === 'ACTIVE') on({ type: 'tool', text: tool(s.tool_name) })
        const p = s.tool_info?.parameters
        if (denied.test(s.tool_info?.error?.message ?? '')) blocked.push(p?.CommandLine ?? p?.Path ?? s.tool_name)
      }
      if (e.event === 'result') { if (e.result.status !== 'SUCCESS') r.error = String(e.result.error ?? e.result.status).split('\n')[0]; else report() }
    },
    grok: e => {
      if (e.sessionId) r.session = e.sessionId
      if (e.type === 'text' && e.data) { if (fresh) { fresh = false; on({ type: 'new' }) } say(e.data) }
      if (e.type === 'tool_call') { fresh = true; on({ type: 'tool', text: tool(e.toolName ?? e.kind) }) }
      if (e.type === 'error') r.error = e.message ?? '그록 오류'
      if (e.type === 'end' && !r.said && !r.error && /cancel|refus/i.test(e.stopReason ?? '')) r.error = '그록이 답하지 않고 끝냈어요. 허락되지 않은 일을 하려다 멈췄을 수 있어요'
    },
  }
  return Object.assign(r, { line: (l: string) => { let e: any; try { e = JSON.parse(l) } catch { return } if (e && typeof e === 'object') read[who](e) } })
}
/** 답에 섞여 오는 파일 링크: 화면에는 이름만, 사진 찾기에는 진짜 경로를 */
const LINK = /\[([^\]]+)\]\(file:\/{2,3}([^)]*)\)/g
export const plainLinks = (t: string) => t.replace(LINK, '$1')
export const linkPaths = (t: string) => t.replace(LINK, (_, n, p) => { try { return `\n${decodeURI(p)}\n` } catch { return n } })
