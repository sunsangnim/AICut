declare global { interface Window { bridge: { call(n: string, a: any[]): Promise<any>; pathOf(f: File): string; onJob(f: (id: string, e: any) => void): void; onAi(f: (e: any) => void): void; onUpdate(f: (u: any) => void): void } } }
export const api: Record<string, (...a: any[]) => Promise<any>> = new Proxy({}, { get: (_, n: string) => (...a: any[]) => window.bridge.call(n, a) })
export const mediaUrl = (path: string) => 'media://f/' + encodeURIComponent(path)
export const join = (base: string, rel: string) => /^([a-z]:|\\\\)/i.test(rel) ? rel : `${base}\\${rel.replaceAll('/', '\\')}`
export const fileName = (p: string) => p.split(/[\\/]/).pop() ?? p
export const isImage = (p: string) => /\.(png|jpe?g|webp|gif)$/i.test(p)
export const isVideo = (p: string) => /\.(mp4|mov|webm|mkv|m4v)$/i.test(p)
export const isAudio = (p: string) => /\.(mp3|wav|m4a|ogg)$/i.test(p)
export const clock = (t: number) => { const s = Math.max(t, 0), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${(s % 60).toFixed(2).padStart(5, '0')}` }
const jobs = new Map<string, (e: any) => void>()
export const onJobEvent = (id: string, f: (e: any) => void) => { jobs.set(id, f) }
export const listenJobs = () => window.bridge.onJob((id, e) => jobs.get(id)?.(e))
