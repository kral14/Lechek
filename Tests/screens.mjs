import assert from 'node:assert/strict'
import {screenInfo,screenEvent,storeCapture} from '../server/screens.mjs'
const data={model:'Xiaomi M2010J19CG',width:2340,height:1080,left:40,right:0,top:0,bottom:0,dpi:392,gesture:0,android:31,version:'1.1.17'}
assert.equal(screenInfo(data).result.id,'poco-m3')
const db={query:async()=>{}}
const first=await screenEvent(db,data,false)
assert.equal(first.id,'poco-m3')
const current={...data,applied:first.id,revision:first.revision}
assert.equal(await screenEvent(db,current,false),null)
assert.deepEqual(await screenEvent(db,{...current,revision:0},false),first)
assert.deepEqual(await screenEvent(db,{...current,applied:'wide'},false),first)
assert.notEqual((await screenEvent(db,{...current,model:'Other'},false)).id,'poco-m3')
for(const [width,id] of [[2300,'wide'],[1920,'standard'],[1440,'tablet']])
  assert.equal(screenInfo({...data,model:'Unknown',width}).result.id,id)
assert.throws(()=>screenInfo({...data,width:-1}))
const report={...data,applied:'poco-m3',revision:1,boardLeft:150,boardRight:2190,boardTop:145,boardBottom:885,headerBottom:110,pickerTop:900,dockGap:20,cellWidth:136,cellHeight:82}
assert.deepEqual(screenInfo(report,true).issues,[])
assert.deepEqual(screenInfo({...report,dockGap:90,boardBottom:902},true).issues,['picker-overlap','bottom-gap'])
assert.equal(screenInfo({...data,token:'not-stored'}).data.token,undefined)
assert.equal(screenInfo({...report,jpeg:'ignored'},true).data.jpeg,undefined)
const example={...report,quality:1,zoom:100,bugs:2,scene:'battle',consent:true}
for(const patch of [{consent:false},{scene:'mail'},{jpeg:'/9j/AAAA'},{zoom:500},{jpeg:'a'.repeat(524289)}]){
  await assert.rejects(storeCapture(null,{...example,...patch}),{status:422})
}
console.log('Screen tests passed')
