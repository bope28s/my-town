import {it,expect} from 'vitest'
import {createFreeVillage,buildShopOnPlot} from '../src/domain/logic'
import {defaultAppearanceForJob as outfit} from '../src/domain/jobOutfit'
import {GROWABLE_JOB_IDS} from '../src/data/jobs'
import {ensureVillageEventsLegacy,availableQuestsOf,reportEventQuest,acceptEventQuest,advanceEventsForWork,openQuestsOf} from '../src/domain/villageEvents'
it.each(GROWABLE_JOB_IDS)('%s 다음 날 미수락 메인이 전날 수락한 부탁의 진행을 막지 않는다',job=>{
 const g=ensureVillageEventsLegacy(createFreeVillage(1,'별','하늘',outfit(job))).data
 const shop=buildShopOnPlot(g,'p1',job,undefined,{name:'단비',appearance:outfit(job)})
 let d=ensureVillageEventsLegacy(shop.data).data
 const [main,sur]=availableQuestsOf(d)
 d=acceptEventQuest(d,main.eventId).data
 d=acceptEventQuest(d,sur.eventId).data
 d=advanceEventsForWork(d,{id:'w1',title:'첫작품',jobId:job}).data
 const r=reportEventQuest(d,main.eventId)
 expect(r.ok).toBe(true)
 d=ensureVillageEventsLegacy({...r.data,village:{...r.data.village,day:2}}).data
 const before=openQuestsOf(d)
 const res=advanceEventsForWork(d,{id:'w2',title:'두번째',jobId:job})
 const after=openQuestsOf(res.data)
 console.log(job,before.map(e=>[e.scope,e.status]),after.map(e=>[e.scope,e.status]))
 expect(after.find(e=>e.eventId===sur.eventId)?.status).toBe('ready_to_report')
 expect(after.find(e=>e.scope==='main')?.status).toBe('available')
})
