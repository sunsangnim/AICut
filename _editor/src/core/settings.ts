import type { AiId } from './ai'
export interface AiSet { on?: boolean; path?: string; model?: string; effort?: string }
export const EDIT = { glossary: [] as string[], captionSize: 72, captionOutline: 6, captionFade: 0.2, stillDur: 2, sfxDb: -3, font: '' }
export const GENERAL = { openLast: false, playRange: true, revealRender: false, autoUpdate: true }
/** 업데이트 상태. off = 개발 실행이라 쓰지 않음 */
export interface Update { step: 'off' | 'idle' | 'check' | 'none' | 'down' | 'ready' | 'bad'; version?: string; progress?: number; fake?: boolean }
/** 골라서 받는 기능: 자막 초안, 누끼 */
export type Pack = 'voice' | 'cutout'
export type PathKey = 'channel' | 'works' | 'sources' | 'rules' | 'root'
export interface Settings { ai: AiId; ais: Partial<Record<AiId, AiSet>>; edit: typeof EDIT; general: typeof GENERAL; paths: Partial<Record<PathKey, string>>; folders: string[]; recent: string[]; setup?: boolean; hosts?: string[] }
/** 저장된 값에 빠진 것을 채운다 */
export const fill = (v: any, folders: string[]): Settings => ({
  ...v, folders: v.folders ?? folders, recent: v.recent ?? [], ai: v.ai ?? 'claude', paths: v.paths ?? {},
  ais: v.ais ?? {}, edit: { ...EDIT, ...v.edit }, general: { ...GENERAL, ...v.general },
})
