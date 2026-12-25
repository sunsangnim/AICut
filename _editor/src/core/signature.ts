// 업데이트 서명 확인. 개인 열쇠는 만드는 사람의 PC 에만 있다 (scripts/sign.mjs).
import { createPublicKey, verify } from 'node:crypto'
const KEY = 'MCowBQYDK2VwAyEAmh8cFoLgo7+VT+WJiRVSUrWxch8EAkb2GlS3VuoJkuI='
interface Info { version: string; files?: { sha512: string }[]; signature?: unknown }
/** 만든 사람이 서명한 업데이트인지. 버전과 설치 파일의 지문을 함께 본다. */
export function signed(i: Info, key = KEY) {
  if (typeof i.signature !== 'string' || i.files?.length !== 1) return false
  try { return verify(null, Buffer.from(`AICut ${i.version} ${i.files[0].sha512}`), createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), Buffer.from(i.signature, 'base64')) } catch { return false }
}
