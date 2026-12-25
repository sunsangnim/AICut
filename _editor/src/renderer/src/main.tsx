import { createRoot } from 'react-dom/client'
import { api, listenJobs, mediaUrl } from './api'
import { App } from './App'
import * as store from './store'
import * as actions from './actions'
import * as image from './image'
import * as extras from './extras'
import './style.css'
listenJobs()
extras.lookFonts().then(l => { const f = l.find(x => x.id === 'Cafe24Ssurround'); if (f) return new FontFace('Cafe24 Ssurround', `url("${mediaUrl(f.file)}")`).load().then(x => document.fonts.add(x)) }).catch(store.fail)
Object.assign(window, { __store: store, __actions: actions, __image: image, __api: api, __extras: extras }) // 점검용
createRoot(document.getElementById('root')!).render(<App />)
