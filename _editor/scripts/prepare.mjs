// 설치 파일에 넣을 도구를 vendor/ 에 모은다: 파이썬 + 기본 꾸러미, ffmpeg, 글꼴, 라이선스.
//   node scripts/prepare.mjs <글꼴 폴더>
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
const V = resolve('vendor'), C = join(V, 'cache'), fonts = process.argv[2]
const PY = 'https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.12.16%2B20261215-x86_64-pc-windows-msvc-install_only_stripped.tar.gz'
const FF = 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
const PKG = ['numpy==2.5.3', 'fonttools==4.66.0', 'pillow==13.0.0', 'opencv-python-headless==5.0.0.93', 'onnxruntime==1.30.0']
const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { stdio: 'inherit', ...o }); if (r.status) throw new Error(`${cmd} 실패 (${r.status})`) }
const tar = join(process.env.SystemRoot, 'System32', 'tar.exe') // zip 도 푼다
async function get(url, name) { const f = join(C, name); if (!existsSync(f)) { const r = await fetch(url); if (!r.ok) throw new Error(`${url} ${r.status}`); await pipeline(Readable.fromWeb(r.body), createWriteStream(f + '.part')); cpSync(f + '.part', f); rmSync(f + '.part') } return f }
mkdirSync(C, { recursive: true })
const [py, ff, ofl] = await Promise.all([get(PY, 'python.tar.gz'), get(FF, 'ffmpeg.zip'), get('https://openfontlicense.org/documents/OFL.txt', 'OFL.txt')])

rmSync(join(V, 'python'), { recursive: true, force: true }); run(tar, ['-xf', py, '-C', V])
const exe = join(V, 'python', 'python.exe'), env = { ...process.env, PYTHONNOUSERSITE: '1' }; delete env.PYTHONPATH; delete env.PYTHONHOME
run(exe, ['-m', 'pip', 'install', '--disable-pip-version-check', '--no-compile', '--only-binary', ':all:', '-q', ...PKG], { env })
// Scripts 의 실행 파일에는 만든 PC 의 폴더 경로가 들어간다
for (const x of ['Scripts', 'tcl', 'include', 'libs', 'Lib/test', 'Lib/idlelib', 'Lib/tkinter', 'Lib/turtledemo']) rmSync(join(V, 'python', x), { recursive: true, force: true })

const tmp = join(C, 'ff'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp); run(tar, ['-xf', ff, '-C', tmp])
const top = join(tmp, readdirSync(tmp)[0]), lic = join(V, 'licenses'); mkdirSync(join(V, 'bin'), { recursive: true }); mkdirSync(lic, { recursive: true })
for (const f of ['ffmpeg.exe', 'ffprobe.exe']) copyFileSync(join(top, 'bin', f), join(V, 'bin', f))
copyFileSync(join(top, 'LICENSE'), join(lic, 'ffmpeg-LICENSE.txt')); copyFileSync(join(top, 'README.txt'), join(lic, 'ffmpeg-README.txt'))
rmSync(tmp, { recursive: true, force: true })

copyFileSync(ofl, join(lic, 'OFL.txt'))
if (fonts) { rmSync(join(V, 'fonts'), { recursive: true, force: true }); cpSync(fonts, join(V, 'fonts'), { recursive: true }) }
if (!existsSync(join(V, 'fonts'))) throw new Error('글꼴 폴더를 적어 주세요')
// 글꼴마다 파일 안에 적힌 저작권·라이선스 글을 그대로 모은다
run(exe, ['-X', 'utf8', '-c', `
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
def text(n, i):
    for r in n.names:
        if r.nameID == i:
            raw = r.toBytes()
            for enc in (["utf-16-be"] if r.platformID in (0, 3) else ["cp949", "mac-roman"]):
                try: return raw.decode(enc)
                except UnicodeDecodeError: pass
    return ""
Path(sys.argv[2]).write_text("\\n\\n".join("\\n".join([f.name, *(text(TTFont(f)["name"], i) for i in (0, 13, 14))]) for f in sorted(Path(sys.argv[1]).iterdir())), encoding="utf-8")
`, join(V, 'fonts'), join(lic, 'fonts.txt')], { env })
// 화면에 함께 묶인 꾸러미의 라이선스
const seen = new Map(), walk = n => { if (seen.has(n) || n === 'rvfc-polyfill') return; // rvfc 는 빼고 묶는다 (electron.vite.config.ts)
  const d = join('node_modules', n), p = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')), l = readdirSync(d).filter(f => /^(licen[cs]e|copying|notice)/i.test(f)); seen.set(n, `${n} ${p.version} · ${p.license}\n${p.repository?.url ?? p.repository ?? p.homepage ?? ''}\n\n${l.map(f => readFileSync(join(d, f), 'utf8')).join('\n')}`); Object.keys(p.dependencies ?? {}).forEach(walk) }
[...Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies), 'electron-updater'].forEach(walk)
writeFileSync(join(lic, 'npm.txt'), [...seen.values()].join('\n\n' + '='.repeat(70) + '\n\n'))
writeFileSync(join(lic, '읽어 주세요.txt'), `AICut 설치 파일에 함께 들어 있는 것

- FFmpeg (GPL v3): ffmpeg-LICENSE.txt, 소스 주소는 ffmpeg-README.txt. AICut 은 이 프로그램을 따로 실행해서 쓴다.
- Python (PSF): python\\LICENSE.txt, 꾸러미 라이선스는 python\\Lib\\site-packages 의 *.dist-info
- 글꼴: fonts.txt (저작권과 사용 조건), OFL.txt (SIL Open Font License 1.1 전문)
- 화면에 쓴 React, JASSUB 등: npm.txt (JASSUB 는 LGPL, 고친 것 없이 그대로 썼다)
- Electron: 설치 폴더의 LICENSE.electron.txt, LICENSES.chromium.html
`)
console.log('vendor 준비 끝')
