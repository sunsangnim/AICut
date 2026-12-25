import { expect, it } from 'vitest'
import { workName } from '../src/core/naming'
it('날짜와 제목은 소스 폴더를 따른다', () => {
  expect(workName('D:\\편집소스\\20261206 저챗 + 엘든링 2부\\구간\\09_8470_8840.mp4')).toEqual({ day: '20261206', title: '저챗 + 엘든링 2부' })
  expect(workName('D:/a/2026-12-06_양치.mp4')).toEqual({ day: '20261206', title: '양치' })
  expect(workName('D:/20261206/clip.mp4')).toEqual({ day: '20261206', title: 'clip' })
  expect(workName('D:/편집본/20261119 양치 쇼츠/양치/source/a.mp4')).toEqual({ day: '20261119', title: '양치' })
})
it('날짜가 아닌 숫자는 날짜로 보지 않는다', () => { expect(workName('D:/영상/09_8470_8840.mp4')).toEqual({ title: '09_8470_8840' }); expect(workName('D:/20269999 x/b.mp4')).toEqual({ title: 'b' }) })
