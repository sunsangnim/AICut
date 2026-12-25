// 설정 값. 바꾸면 바로 저장된다.
import { useSyncExternalStore } from 'react'
import { AIS, type AiId } from '../../core/ai'
import { fill, type AiSet, type EDIT, type GENERAL, type Settings } from '../../core/settings'
import { api } from './api'
import { fail } from './store'

export type Tab = 'ai' | 'paths' | 'edit' | 'general' | 'extra'
interface Prefs extends Settings { ready: boolean; tab: Tab | null }
export let C: Prefs = { ...fill({}, []), ready: false, tab: null }
const subs = new Set<() => void>()
const put = (p: Partial<Prefs>) => { C = { ...C, ...p }; subs.forEach(f => f()) }
export function usePrefs<T>(pick: (s: Prefs) => T): T { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => pick(C)) }
export const loadPrefs = async () => { put({ ...await api.settings(), ready: true }); return C }
export const openSettings = (tab: Tab | null = 'ai') => put({ tab })
export const setEdit = (v: Partial<typeof EDIT>) => { put({ edit: { ...C.edit, ...v } }); api.setSettings({ edit: C.edit }).catch(fail) }
export const setGeneral = (v: Partial<typeof GENERAL>) => { put({ general: { ...C.general, ...v } }); api.setSettings({ general: C.general }).catch(fail) }
export const setFolders = (folders: string[]) => { put({ folders }); api.setSettings({ folders }).catch(fail) }
export const setWho = (ai: AiId) => { put({ ai }); api.setSettings({ ai }).catch(fail) }
export const setAi = async (id: AiId, v: AiSet) => { put({ ais: { ...C.ais, [id]: { ...C.ais[id], ...v } } }); await api.setAi(id, v).catch(fail) }
/** 연결한 AI 만 (채팅에 아이콘으로 보인다) */
export const connected = (ais: Prefs['ais']) => AIS.filter(a => ais[a.id]?.on)
