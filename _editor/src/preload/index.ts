import { contextBridge, ipcRenderer, webUtils } from 'electron'
contextBridge.exposeInMainWorld('bridge', {
  call: async (name: string, args: any[]) => {
    const r = await ipcRenderer.invoke('api', name, args)
    if (r.error !== undefined) throw new Error(r.error)
    return r.ok
  },
  pathOf: (f: File) => webUtils.getPathForFile(f),
  onJob: (f: (id: string, e: any) => void) => { ipcRenderer.on('job', (_, id, e) => f(id, e)) },
  onUpdate: (f: (u: any) => void) => { ipcRenderer.on('update', (_, u) => f(u)) },
  onAi: (f: (e: any) => void) => { ipcRenderer.on('ai', (_, e) => f(e)) },
})
