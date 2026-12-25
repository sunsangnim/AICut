// 업데이트 서명. 앱은 이 서명이 맞는 업데이트만 받는다 (src/core/signature.ts).
//   node scripts/sign.mjs        dist/latest.yml 에 서명을 넣는다 (npm run dist 가 부른다)
//   node scripts/sign.mjs new    열쇠를 새로 만들고 공개 열쇠를 보여 준다
// 개인 열쇠는 저장소에 넣지 않는다. 위치는 AICUT_SIGN_KEY, 없으면 <사용자 폴더>/.aicut/update-key.pem
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
const file = process.env.AICUT_SIGN_KEY ?? join(homedir(), '.aicut', 'update-key.pem')
const open = k => createPublicKey(k).export({ type: 'spki', format: 'der' }).toString('base64')
if (process.argv[2] === 'new') {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 }) // 이미 있으면 멈춘다
  console.log('공개 열쇠:', open(createPrivateKey(readFileSync(file))))
} else if (!existsSync(file)) console.warn(`서명 열쇠가 없어요 (${file}). 이 빌드는 자동 업데이트로 나눠 줄 수 없어요.`)
else {
  const key = createPrivateKey(readFileSync(file)), yml = join('dist', 'latest.yml'), text = readFileSync(yml, 'utf8').replace(/^signature: .*\r?\n/m, '')
  if (!readFileSync('src/core/signature.ts', 'utf8').includes(open(key))) throw new Error('앱에 든 공개 열쇠와 짝이 맞지 않는 열쇠예요')
  const get = r => { const m = text.match(r); if (!m) throw new Error('latest.yml 을 읽을 수 없어요'); return m[1] }
  const version = get(/^version: (\S+)/m), exe = get(/^path: (.+?)\r?$/m), sha512 = get(/^sha512: (\S+)/m)
  if (createHash('sha512').update(readFileSync(join('dist', exe))).digest('base64') !== sha512) throw new Error('설치 파일이 latest.yml 과 달라요')
  writeFileSync(yml, text.trimEnd() + `\nsignature: ${sign(null, Buffer.from(`AICut ${version} ${sha512}`), key).toString('base64')}\n`)
  console.log(`서명했어요: ${exe}`)
}
