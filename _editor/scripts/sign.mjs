// 업데이트 서명. 앱은 이 서명이 맞는 업데이트만 받는다 (src/core/signature.ts).
//   node scripts/sign.mjs        dist/latest.yml 에 서명을 넣는다 (npm run dist 가 부른다)
//   node scripts/sign.mjs new             열쇠를 새로 만들고 공개 열쇠를 보여 준다
//   node scripts/sign.mjs protect         열쇠(.pem)를 윈도우 계정으로 암호화하고(.dpapi) 원래 파일을 지운다
//   node scripts/sign.mjs backup <파일>   다른 곳에 둘 사본을 비밀번호로 잠가서 만든다 (윈도우를 다시 깔면 .dpapi 는 못 푼다)
//   node scripts/sign.mjs restore <파일>  그 사본에서 되살린다
// 개인 열쇠는 저장소에 넣지 않는다. 위치는 AICUT_SIGN_KEY, 없으면 <사용자 폴더>/.aicut/update-key.dpapi (예전 것은 .pem)
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
const file = process.env.AICUT_SIGN_KEY ?? join(homedir(), '.aicut', 'update-key.pem')
const open = k => createPublicKey(k).export({ type: 'spki', format: 'der' }).toString('base64')
const box = file.replace(/\.pem$/, '') + '.dpapi', pem = k => k.export({ type: 'pkcs8', format: 'pem' })
/** 지금 로그인한 윈도우 계정으로만 풀 수 있게 잠근다. 내용은 명령줄이 아니라 표준입력으로 넘긴다 */
function dpapi(what, bytes) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${what}([Convert]::FromBase64String([Console]::In.ReadToEnd()), [Text.Encoding]::UTF8.GetBytes('AICut update key'), 'CurrentUser'))`], { input: bytes.toString('base64'), encoding: 'utf8', windowsHide: true })
  if (r.status || !r.stdout.trim()) throw new Error('윈도우 암호화에 실패했어요. 열쇠를 만든 윈도우 계정이 맞는지 확인해 주세요')
  return Buffer.from(r.stdout.trim(), 'base64')
}
const load = () => createPrivateKey(existsSync(box) ? dpapi('Unprotect', readFileSync(box)) : readFileSync(file))
function save(k) { // 다시 풀어서 같은 열쇠인지 본 뒤에만 끝낸다
  mkdirSync(dirname(box), { recursive: true }); writeFileSync(box, dpapi('Protect', Buffer.from(pem(k))), { flag: 'wx' }) // 이미 있으면 멈춘다
  if (pem(createPrivateKey(dpapi('Unprotect', readFileSync(box)))) !== pem(k)) { rmSync(box); throw new Error('암호화한 열쇠를 다시 풀지 못했어요') }
}
const password = async () => { const r = createInterface({ input: process.stdin, output: process.stdout }), p = await r.question('비밀번호: '); r.close(); if (p.length < 8) throw new Error('비밀번호를 8글자 이상으로 적어 주세요'); return p }
const [, , cmd, copy] = process.argv
if (cmd === 'new') {
  if (existsSync(file)) throw new Error('열쇠가 이미 있어요')
  save(generateKeyPairSync('ed25519').privateKey); console.log('공개 열쇠:', open(load()))
} else if (cmd === 'protect') {
  save(createPrivateKey(readFileSync(file))); rmSync(file); console.log(`잠갔어요: ${box}`)
} else if (cmd === 'backup') {
  writeFileSync(copy, load().export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: await password() }), { flag: 'wx' }); console.log(`사본을 만들었어요: ${copy}`)
} else if (cmd === 'restore') {
  save(createPrivateKey({ key: readFileSync(copy), passphrase: await password() })); console.log('되살렸어요. 공개 열쇠:', open(load()))
} else if (!existsSync(file) && !existsSync(box)) console.warn(`서명 열쇠가 없어요 (${file}). 이 빌드는 자동 업데이트로 나눠 줄 수 없어요.`)
else {
  const key = load(), yml = join('dist', 'latest.yml'), text = readFileSync(yml, 'utf8').replace(/^signature: .*\r?\n/m, '')
  if (!readFileSync('src/core/signature.ts', 'utf8').includes(open(key))) throw new Error('앱에 든 공개 열쇠와 짝이 맞지 않는 열쇠예요')
  const get = r => { const m = text.match(r); if (!m) throw new Error('latest.yml 을 읽을 수 없어요'); return m[1] }
  const version = get(/^version: (\S+)/m), exe = get(/^path: (.+?)\r?$/m), sha512 = get(/^sha512: (\S+)/m)
  if (createHash('sha512').update(readFileSync(join('dist', exe))).digest('base64') !== sha512) throw new Error('설치 파일이 latest.yml 과 달라요')
  writeFileSync(yml, text.trimEnd() + `\nsignature: ${sign(null, Buffer.from(`AICut ${version} ${sha512}`), key).toString('base64')}\n`)
  console.log(`서명했어요: ${exe}`)
}
