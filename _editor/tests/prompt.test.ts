import { expect, it } from 'vitest'
import { rulesGuide, Told } from '../src/core/prompt'
it('짧은 규칙은 그대로, 긴 규칙은 제목만 넣는다', () => {
  expect(rulesGuide('D:\\규칙.md', '\ufeff자막은 노랑\r\n짧게')).toContain('자막은 노랑\n짧게'); expect(rulesGuide('a', ' \n')).toBe('')
  const long = rulesGuide('D:\\규칙.md', '# 큰 제목\n' + '본문입니다 '.repeat(1000) + '\n## 쇼츠 규칙\n끝')
  expect(long).toContain('D:\\규칙.md'); expect(long).toContain('1~2줄: # 큰 제목\n3~4줄: ## 쇼츠 규칙'); expect(long).not.toContain('본문입니다'); expect(long.length).toBeLessThan(2500)
})
it('이어 가는 대화에서 지침이 달라지면 다시 알린다', () => {
  const t = new Told(); expect(t.again(undefined, '편집')).toBe(''); t.start('a', '편집'); expect(t.again('a', '편집')).toBe('')
  expect(t.again('a', '썸네일')).toContain('썸네일'); t.start('b', '썸네일', 'a'); expect(t.again('b', '썸네일')).toContain('썸네일') // 처음 지침과 다르면 계속 알린다
  expect(t.again('b', '편집')).toContain('편집'); expect(t.again('b', '편집')).toBe(''); expect(t.again('모르는 대화', '편집')).toContain('편집')
})
