import {chromium} from '../server/node_modules/playwright-core/index.mjs'
import {page as serve} from '../server/web.mjs'
import {createServer} from 'node:http'
import {mkdir} from 'node:fs/promises'
await mkdir('TempWebPlayer',{recursive:true})
import assert from 'node:assert/strict'
const server=createServer((req,res)=>{
 const path=req.url.split('?')[0]
 if(path.startsWith('/api/'))return res.writeHead(401).end('{}')
 serve(req,res,path).catch(e=>{console.error(e);res.destroy()})
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin='http://127.0.0.1:'+server.address().port
let browser
try{
 for(const file of ['/', '/play.html','/icon-180.png','/icon-192.png','/icon-512.png','/manifest.webmanifest','/Build/Island.data','/Build/Island.wasm','/Build/Island.framework.js']){
  const r=await fetch(origin+file,{method:'HEAD'})
  assert.equal(r.status,200,file)
  if(file.startsWith('/Build'))assert.equal(r.headers.get('content-encoding'),'gzip')
  assert.equal((await fetch(origin+file,{method:'HEAD',headers:{'If-None-Match':r.headers.get('etag')}})).status,304)
 }
 assert.equal((await fetch(origin+'/StreamingAssets/IceQueen.mp4',{headers:{Range:'bytes=0-1'}})).status,206)
 assert.equal((await fetch(origin+'/main.mjs')).status,404)
 browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
 const tab=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'})
 const errors=[]
 tab.on('pageerror',e=>errors.push(e.message))
 tab.on('console',msg=>{if(/exception|abort|error|failed|unsupported/i.test(msg.text()))console.log(msg.text().slice(0,180))})
 tab.on('dialog',async d=>{errors.push(d.message().slice(0,200));await d.dismiss()})
 await tab.goto(origin)
 let packages=0
 tab.on('request',r=>{if(r.url().includes('/Build/parts/'))packages++})
 await tab.waitForSelector('#install')
 await tab.locator('#guest').tap()
 await tab.waitForSelector('#turn')
 await tab.setViewportSize({width:844,height:390})
 await tab.waitForSelector('#wait',{state:'hidden',timeout:120000})
 await tab.waitForTimeout(5000)
 await tab.screenshot({path:'TempWebPlayer/mobile-web.png'})
 await tab.touchscreen.tap(719,334)
 await tab.waitForTimeout(3500)
 await tab.screenshot({path:'TempWebPlayer/mobile-fight.png'})
 assert(packages>0)
 console.log('First load',packages)
 for(const missing of [0,1]){
  if(missing)await tab.evaluate(async()=>{
   const store=await caches.open('lechek-parts-v1')
   await store.delete((await store.keys())[0])
  })
  packages=0
  await tab.reload()
  await tab.waitForSelector('#wait',{state:'hidden',timeout:60000})
  console.log('Restored',packages)
  assert.equal(packages,missing)
 }
 assert.equal(await tab.locator('#garden').isVisible(),true)
 assert.deepEqual(errors,[])
 console.log('WebGL guest launch OK')
}finally{await browser?.close();server.closeAllConnections();server.close()}
