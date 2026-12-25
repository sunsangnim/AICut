import { createRoot } from 'react-dom/client'
import { api, listenJobs, mediaUrl } from './api'
import { App } from './App'
import * as store from './store'
import * as actions from './actions'
import * as image from './image'
import './style.css'
listenJobs()
api.fonts().then((l: string[]) => { const f = l.find(x => x.includes('Cafe24')); if (f) new FontFace('Cafe24 Ssurround', `url("${mediaUrl(f)}")`).load().then(x => document.fonts.add(x)) })
Object.assign(window, { __store: store, __actions: actions, __image: image, __api: api }) // 점검용
createRoot(document.getElementById('root')!).render(<App />)
