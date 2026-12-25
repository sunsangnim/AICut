import { expect, it } from 'vitest'
import { hostOf, hostsIn, hostsSaid } from '../src/core/net'
it('네트워크 경로를 어떤 모양으로 적어도 찾는다', () => {
  expect(['\\\\Evil\\a\\b.png', '//evil/a.png', '\\/evil/a', ' //evil/a', '\\\\evil@80\\a', '\\\\?\\UNC\\evil\\a', '\\\\.\\pipe\\a'].map(hostOf)).toEqual(['evil', 'evil', 'evil', 'evil', 'evil@80', '?', '.'])
  expect(['\\\\\\evil\\a', '///evil/a', '/ /evil/a', '\\??\\UNC\\evil\\a', '//'].map(hostOf)).toEqual(['?', '?', '?', '?', '?'])
  expect(['source/a.mp4', 'D:\\a\\b.png', 'https://x.com/a', '/a/b', ''].map(hostOf)).toEqual(['', '', '', '', ''])
})
it('편집 파일의 모든 경로 칸을 보고 글 칸은 건너뛴다', () => {
  const h = (n: string) => `//${n}/x.png`
  expect([...hostsIn({ bubble_image: h('a'), items: [{ src: h('b'), overlays: [{ img: h('c') }, { video: h('d') }, { meme: h('e') }] }], sfx: [{ src: h('f') }, [h('g'), 1]], vfx: [{ src: h('i') }], layers: [{ img: h('j'), mask: h('k') }] })].join('')).toBe('abcdefgijk')
  expect(hostsIn({ captions: [{ text: '//ㅋㅋ/' }], title: '//제목', card: { name: '//이름' }, b: new Uint8Array(3) }).size).toBe(0)
})
it('사용자가 말한 네트워크 경로', () => { expect([...hostsSaid('짤은 \\\\NAS\\짤\\a.gif 로, https://x.com/a 참고')]).toEqual(['nas']) })
