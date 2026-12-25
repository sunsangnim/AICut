import { expect, it } from 'vitest'
import { type AiEvent, type AiId, linkPaths, plainLinks, reader } from '../src/core/ai'
import { EDIT, fill } from '../src/core/settings'
const run = (who: AiId, lines: any[]) => { const ev: AiEvent[] = [], r = reader(who, e => ev.push(e)); lines.forEach(l => r.line(typeof l === 'string' ? l : JSON.stringify(l))); return { r, ev, text: ev.map(e => e.type === 'text' ? e.text : e.type === 'new' ? '|' : '').join('') } }
const step = (step_index: number, o: object) => ({ event: 'step_update', step_update: { conversation_id: 'c1', step_index, ...o } })
it('제미나이 줄을 읽는다', () => {
  const a = run('gemini', ['경고 글', step(2, { state: 'ACTIVE', step_type: 'tool', tool_name: 'edit_file' }), step(3, { step_type: 'agent_response', state: 'ACTIVE', text_delta: '고쳤' }), step(3, { step_type: 'agent_response', state: 'DONE', text_delta: '어요' }), { event: 'result', result: { status: 'SUCCESS' } }])
  expect(a.text).toBe('|고쳤어요'); expect(a.r.session).toBe('c1'); expect(a.ev[0]).toEqual({ type: 'tool', text: '편집 고치는 중' })
  const b = run('gemini', [step(1, { state: 'ERROR', step_type: 'tool', tool_name: 'run_command', tool_info: { parameters: { CommandLine: 'del x' }, error: { message: 'permission check failed for ...' } } }), { event: 'result', result: { status: 'SUCCESS' } }])
  expect(b.text).toBe('|권한이 없어 막힌 일: del x')
  expect(run('gemini', [{ event: 'result', result: { status: 'ERROR', error: '모델 없음\n목록' } }]).r.error).toBe('모델 없음')
})
it('그록 줄을 읽는다', () => {
  const a = run('grok', [{ type: 'thought', data: '음' }, { type: 'text', data: '볼' }, { type: 'text', data: '게요' }, { type: 'tool_call', toolName: 'Bash' }, { type: 'text', data: '끝' }, { type: 'end', stopReason: 'end_turn', sessionId: 's1' }])
  expect(a.text).toBe('|볼게요|끝'); expect(a.r.session).toBe('s1'); expect(a.r.error).toBe('')
  expect(run('grok', [{ type: 'error', message: '로그인 필요' }]).r.error).toBe('로그인 필요')
  expect(run('grok', [{ type: 'end', stopReason: 'cancelled' }]).r.error).not.toBe('')
})
it('클로드와 지피티 줄은 전과 같이 읽는다', () => {
  const s = (event: any) => ({ type: 'stream_event', session_id: 'x', event })
  const a = run('claude', [s({ type: 'content_block_start', content_block: { type: 'text' } }), s({ type: 'content_block_delta', delta: { type: 'text_delta', text: '네' } }), s({ type: 'content_block_start', content_block: { type: 'tool_use', name: 'Edit' } }), { type: 'result', result: '네', permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'rm a' } }] }])
  expect(a.text).toBe('|네|권한이 없어 막힌 일: Bash: rm a'); expect(a.r.session).toBe('x')
  const b = run('codex', [{ type: 'thread.started', thread_id: 't' }, { type: 'item.started', item: { type: 'command_execution' } }, { type: 'item.completed', item: { type: 'agent_message', text: '됐어요' } }])
  expect(b.text).toBe('|됐어요'); expect(b.ev[0]).toEqual({ type: 'tool', text: '명령 실행 중' })
})
it('파일 링크는 이름만 보이고 경로는 풀어 쓴다', () => {
  const t = '[a.png](file:///D:/영상%20작업/a.png) 완성'
  expect(plainLinks(t)).toBe('a.png 완성'); expect(linkPaths(t)).toContain('D:/영상 작업/a.png')
})
it('저장된 설정에 빠진 값만 채운다', () => {
  expect(fill({}, ['f'])).toMatchObject({ ais: {}, folders: ['f'], edit: EDIT })
  expect(fill({ ais: { grok: { on: true } } }, []).ais).toEqual({ grok: { on: true } }); expect(fill({ edit: { sfxDb: -9 } }, []).edit).toEqual({ ...EDIT, sfxDb: -9 })
})
