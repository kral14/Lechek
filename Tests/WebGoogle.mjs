import {chromium} from '../server/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
import {page} from '../server/web.mjs'
import {createServer} from 'node:http'
const server=createServer((q,r)=>page(q,r,q.url))
await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 for(const first of [false,true]){
 const t=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 await t.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'text/javascript',body:`window.google={accounts:{id:{initialize(o){this.o=o},renderButton(el){let b=document.createElement('button');b.id='mock';b.onclick=()=>this.o.callback({credential:'test'});el.append(b)}}}}`}))
 await t.route('**/api/me',r=>r.fulfill({status:401,json:{}}))
 await t.route('**/api/google/challenge',r=>r.fulfill({json:{nonce:'n',clientId:'test'}}))
 await t.route('**/api/google/login',r=>{
 const b=r.request().postDataJSON()
 assert.equal(b.nonce,'n');assert.equal(b.idToken,'test')
 return r.fulfill({json:{needsName:first&&!b.name}})
 })
 await t.route('**/play.html',r=>r.fulfill({body:'ok'}))
 await t.goto('http://localhost:'+server.address().port+'/')
 await t.locator('#mock').click({timeout:4000})
 if(first){await t.fill('#nickname','TestPlayer');await t.click('#confirmName')}
 await t.waitForURL('**/play.html',{timeout:4000})
 await t.close()
 }
 console.log('Mock Google login and registration passed')
}finally{await browser.close();server.close()}
