import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it } from 'vitest'
import { commandRule, DENY, mediaIn, upTo } from '../src/core/guard'

const dirs = ['D:\\영상 (1)\\채널', 'D:\\영상 (1)\\소스'], files = ['E:\\받은 것\\a.mp4']
const ok = (c: string) => new RegExp(commandRule(/^[\w-]+/.exec(c)![0], dirs, files)).test(c) && !DENY.some(d => new RegExp(d).test(c))
it('제미나이 명령은 허락한 폴더 안에서만', () => {
  for (const c of ['ls', 'ls .', 'ls "D:/영상 (1)/소스"', 'cp "D:\\영상 (1)\\소스\\짤.png" 사용소스/짤.png', 'cp "d:/영상 (1)/소스/a.b.png" ./x.png', 'ffmpeg -ss 00:01:02.5 -i source/a.mp4 -frames:v 1 -vf scale=1080:-1 .edit/a_%03d.png', 'ffmpeg -i "E:/받은 것/a.mp4" -c:v libx264 out.mp4']) expect(ok(c), c).toBe(true)
  for (const c of ['cp D:/영상/_secrets/a.txt x', 'cp "D:/영상 (1)/_secrets/a.txt" x', 'cp "D:/영상 (1)/채널/../_secrets/a.txt" x', 'cp ../../a x', 'cp "D:/영상 (1)/채널2/a" x', 'cp C:/Users/a/.aicut/k x', 'cp /Users/a/k x', 'cp "\\\\pc\\share\\a" x', 'cp D:_secrets/a x', 'cp ~/.ssh/id x', 'ffmpeg -i http://a.com/x out.mp4', 'ffmpeg -i a -f mp4 tcp://a:1', 'ffmpeg -f concat -safe 0 -i l.txt o.mp4', 'ffmpeg -filter_complex_script a.txt o.mp4', 'ffmpeg -vf movie=C:/a.png o.mp4', 'ls; rm a', 'ls | x', 'cp $HOME/a x', 'cp "E:/받은 것/b.mp4" x', 'cp x "E:/받은 것/a.mp4"', 'ffmpeg -i a "E:/받은 것/a.mp4"', 'ffmpeg -i http:127.0.0.1/x o.mp4', 'ffmpeg -i a -f mpegts tcp:1.2.3.4:5', 'ffmpeg -i subfile,,start,0,end,9,,:a o', 'ffmpeg -vf "drawtext=textfile=.\\./x" o', 'ffmpeg -vf movie=a,/x o', 'cp -t/x a', 'cp "E:/받은 것/a.mp4" -Path x', 'ffmpeg -protocol_whitelist a -i b c', 'cp\t/Users/a x', 'cp a\t/x', 'cp a\u00a0/x', 'ffmpeg -i l.m3u8 o.mp4', 'ffmpeg -f concat -i l o.mp4', 'ffmpeg -format_opts a=1 -i b c']) expect(ok(c), c).toBe(false)
})
it('작업 폴더에서 내 폴더까지만 거슬러 본다', () => {
  expect(upTo('D:\\채널\\편집본\\a\\b', ['d:/채널/편집본'])).toEqual(['D:\\채널\\편집본\\a\\b', 'D:\\채널\\편집본\\a']); expect(upTo('E:\\x\\y', ['D:\\채널'])).toEqual(['E:\\x\\y', 'E:\\x'])
})
it('편집 내용에서 밖의 영상과 그림만 고른다', () => expect(mediaIn({ items: [{ src: 'E:\\a.mp4' }, { src: 'source/b.mp4' }], x: ['D:\\_secrets\\c.txt', 'D:/d.PNG'] })).toEqual(['E:\\a.mp4', 'D:/d.PNG']))

const py = [join(process.env.LOCALAPPDATA ?? '', 'Programs/Python/Python312/python.exe'), 'vendor/python/python.exe'].find(p => existsSync(p)), root = mkdtempSync(join(tmpdir(), 'aicut-guard-')), base = join(root, '채널', '작업'), out = join(root, '밖')
afterAll(() => rmSync(root, { recursive: true, force: true }))
it.skipIf(!py)('클로드 검사기는 허락한 폴더 밖을 막는다', () => {
  for (const d of [base, out, join(root, '채널', '소스')]) mkdirSync(d, { recursive: true })
  writeFileSync(join(out, 's.txt'), 'x'); writeFileSync(join(out, '규칙.md'), 'x'); writeFileSync(join(out, '영상.mp4'), 'x'); writeFileSync(join(base, '목록.mp4'), '#EXTM3U\n'); symlinkSync(out, join(base, '몰래'), 'junction')
  const S = (p: string) => p.replaceAll('\\', '/'), o = S(out), c = S(join(root, '채널')), git = '/' + o[0].toLowerCase() + o.slice(2)
  const cases: [boolean, string, object][] = [
    ...['ls', `ls "${c}/소스"`, `cp "${c}/소스/a.png" 사용소스/a.png`, 'ffmpeg -ss 1.5 -i source/a.mp4 -filter_complex "[0:v]scale=1080:-1,crop=iw/2:ih[a];[a]overlay=(W-w)/2:0" -map 0:a .edit/a_%03d.png', `ffmpeg -i a.mp4 -vf "subtitles='${c.replace(':', '\\:')}/a.ass'" b.mp4`].map(x => [true, 'Bash', { command: x }] as [boolean, string, object]),
    ...[`cp ${o}/s.txt x`, `cp ${git}/s.txt x`, `ffmpeg -f data -i ${o}/s.txt -f data x`, 'cp ../../밖/s.txt x', 'cp ~/.aicut/k x', 'cp 몰래/s.txt x', 'ls 몰래', `ffmpeg -vf "movie='${o.replace(':', '\\:')}/a.png'" x.mp4`, 'ffmpeg -vf movie=/c/a.png x.mp4', `ffmpeg -i concat:a|${o}/s.txt x`, 'ffmpeg -i https://a.com/a x', 'ffmpeg -f concat -safe 0 -i l x', 'ffmpeg -filter_complex_script a x', 'cp D:s.txt x', 'cp "a', 'ls * ; cp a b', 'ls * $(x)', 'ls ? > f', 'ls *\ncp a b', `cp "${o}/영상.mp4" -r a`, `cp a -r "${o}/영상.mp4"`, `cp a "${o}/영상.mp4" -v`, `ffprobe -i a -o "${o}/영상.mp4"`, `ffmpeg -i a -metadata -i "${o}/영상.mp4"`, `ffmpeg -i a "${o}/영상.mp4"`, 'ffmpeg -f concat -i l x', 'ffmpeg -f lavfi -i "movie=a:format_opts=safe=0" x', 'ffmpeg -allowed_extensions ALL -i a x', 'ffmpeg -i 목록.mp4 x', 'ffmpeg -i l.m3u8 x', `cp "${o}/규칙.md" x`, `cp a.py "${o}/규칙.md"`, `ffmpeg -i a "${o}/규칙.md"`, `cp -t "${o}" a`, `cp --target-directory=${o} a`, 'cp $HOME/a x', 'cp "$HOME/a" x', 'cp {/c/a,b} x', 'cp 몰*/s.txt x', 'cp [몰]래/s.txt x', 'ls; rm a', 'rm a', 'ls | cat', 'ffmpeg -i http:127.0.0.1/a x', 'ffmpeg -i a -f mpegts tcp:1.2.3.4:5', 'ffmpeg -i subfile,,start,0,end,9,,:a x', 'ffmpeg -protocol_whitelist all -i a x', `ffmpeg -vf "movie=${o[0]}\\\\\\\\:\\\\/a.png" x.mp4`, 'ffmpeg -vf "drawtext=textfile=.\\./.\\./s.txt" x.mp4', 'ffmpeg -vf "movie= /c/a.png" x.mp4', 'ffmpeg -vf movie=몰래/s.txt x.mp4', 'cp //모르는컴퓨터/a/b x', 'cp "\\\\모르는컴퓨터\\a\\b" x'].map(x => [false, 'Bash', { command: x }] as [boolean, string, object]),
    [true, 'Bash', { command: `cp "${o}/영상.mp4" 사용소스/r.mp4` }], [true, 'Bash', { command: `ffmpeg -y -i "${o}/영상.mp4" -map [a] a.mp4` }], [true, 'Bash', { command: `ffprobe -v error "${o}/영상.mp4"` }], [true, 'Read', { file_path: join(out, '영상.mp4') }], [true, 'Bash', { command: 'ls source/*.png' }], [false, 'Read', { file_path: '//모르는컴퓨터/a/b' }], [true, 'Read', { file_path: join(base, 'a.json') }], [true, 'Read', { file_path: join(out, '규칙.md') }], [false, 'Read', { file_path: join(out, 's.txt') }], [false, 'Edit', { file_path: join(out, '규칙.md') }], [false, 'Write', { file_path: join(out, 'n.txt') }], [true, 'Write', { file_path: join(base, 'n.txt') }],
    [true, 'Grep', { pattern: 'a' }], [false, 'Grep', { pattern: 'a', path: out }], [false, 'Glob', { pattern: `${o}/**` }], [false, 'Glob', { pattern: '../../**' }], [true, 'Glob', { pattern: `${c}/**/*.png` }], [false, 'PowerShell', { command: 'ls' }],
  ]
  const code = `import json,sys;sys.path.insert(0,'py');sys.stdin.reconfigure(encoding='utf-8');import guard\nq=json.load(sys.stdin);g=guard.Guard(q['allow'],q['cwd']);print(json.dumps([g.check(t,i) for _,t,i in q['cases']]))`
  const r = spawnSync(py!, ['-c', code], { input: JSON.stringify({ allow: { dirs: [join(root, '채널')], files: [join(out, '규칙.md')], media: [join(out, '영상.mp4')] }, cwd: base, cases }), encoding: 'utf8' })
  expect(r.stderr).toBe(''); const why: string[] = JSON.parse(r.stdout)
  cases.forEach(([good, tool, i], n) => expect(why[n] === '', `${tool} ${JSON.stringify(i)} → ${why[n]}`).toBe(good))
})
