import {chromium} from '../server/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
await mkdir('TempWebPlayer',{recursive:true})
const base='http://127.0.0.1:18164'
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let current
async function open(name){
 const tab=await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true})
 current=tab
 tab.on('pageerror',e=>console.error(e.message.slice(0,200)))
 tab.on('console',m=>{if(/exception|abort|failed|error/i.test(m.text()))console.log(name,m.text().slice(0,145))})
 tab.on('dialog',async d=>{console.log(d.message().slice(0,180));await d.dismiss()})
 let files=0
 tab.on('request',r=>{if(r.url().includes('/Build/parts/'))files++})
 await tab.goto(base+'/play.html?guest')
 await tab.waitForSelector('#wait',{state:'hidden',timeout:60000})
 await wait(2400)
 console.log(name,'parts',files)
 await tab.screenshot({path:'TempWebPlayer/'+name+'-home.png'})
 await tab.touchscreen.tap(160,154)
 await tab.waitForSelector('#turn',{timeout:6000})
 await tab.setViewportSize({width:390,height:844})
 await wait(1400)
 await tab.screenshot({path:'TempWebPlayer/'+name+'-room.png'})
 return tab
}
const action=(tab,op)=>tab.waitForResponse(r=>r.url().endsWith('/api/coop')&&r.ok(),{timeout:9000}).then(r=>r.json())
try{
 const a=await open('host')
 const room=action(a,'create')
 await a.touchscreen.tap(195,278)
 const {code}=await room
 assert.match(code,/^\d{6}$/)
 const b=await open('guest')
 for(const c of code){
  const i=c==='0'?10:+c-1
  await b.touchscreen.tap(Math.round(195+82*(i%3-1)),Math.round(513+Math.floor(i/3)*41.6))
  await wait(250)
 }
 const joined=action(b,'join')
 await b.touchscreen.tap(195,684)
 assert.equal((await joined).seat,1)
 await wait(2300)
 for(const tab of [a,b]){
  current=tab
  const reply=action(tab,'summon')
  await tab.touchscreen.tap(195,731)
  const s=await reply
  assert.equal(s.players[s.seat].units.length,1)
 }
 await wait(1300)
 const snap=await action(a,'poll')
 assert.deepEqual(snap.players.map(p=>p.units.length),[1,1])
 for(const [tab,name] of [[a,'host'],[b,'guest']])await tab.screenshot({path:'TempWebPlayer/'+name+'-fight.png'})
 console.log('Coop pair passed')
} catch(e){await current?.screenshot({path:'TempWebPlayer/error.png'});throw e}finally{await browser.close()}
