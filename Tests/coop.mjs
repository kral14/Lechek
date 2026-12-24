import test from 'node:test'
import assert from 'node:assert/strict'
import {createCoop,planBot,move,canHit} from '../server/coop.mjs'

function room(deck=[0],random=()=>0){
  let clock=0
  const run=createCoop({now:()=>clock,random})
  const a=run(1,'A',deck,{op:'create'})
  assert.equal(a.state,'waiting')
  const call=(p,body={op:'poll'})=>run(p,'p'+p,deck,{code:a.code,...body})
  const b=call(2,{op:'join'})
  assert.equal(b.seat,1)
  assert.throws(()=>call(3),{status:403})
  return {call,step(ms){clock+=ms}}
}
test('equal flower and star required; auto summon is always star 1; actions are idempotent',()=>{
  const {call}=room()
  let seq=0
  function act(op,to,from=-1){
    return call(1,{op,to,from,seq:++seq}).players[0]
  }
  assert.equal(act('summon').gold,90)
  assert.equal(call(1,{op:'summon',seq:1}).players[0].gold,90)
  for(const to of [15,29,30,63,-1,0])assert.throws(()=>call(1,{op:'move',from:0,seq:2,to}),{status:409})
  const moved=act('move',14,0)
  assert.equal(moved.units[0].cell,14)
  assert.equal(moved.gold,90)
  act('summon')
  assert.equal(act('merge',0,14).units[0].star,2)
  act('summon')
  for(const from of [-1,0,1])assert.throws(()=>call(1,{op:'merge',seq:6,to:0,from}),{status:409})
  assert.throws(()=>call(1,{op:'move',seq:6,to:0,from:1}),{status:409})
  act('summon')
  act('merge',1,2)
  const p=act('merge',0,1)
  assert.equal(p.units.length,1)
  assert.equal(p.units[0].star,3)
  assert.equal(p.merges[0],3)
})
test('different flower types cannot merge',()=>{
  let n=0
  const {call}=room([0,1],()=>n++?.9:0)
  call(1,{op:'summon',seq:1})
  call(1,{op:'summon',seq:2})
  assert.throws(()=>call(1,{op:'merge',from:13,to:14,seq:3}),{status:409})
  assert.equal(call(1).players[0].gold,78)
})
test('full field does not charge gold or consume action',()=>{
  const run=createCoop({now:()=>0})
  const {code}=run(1,'A',[0],{op:'create',training:true})
  run(2,'B',[0],{op:'join',code})
  const act=(op,seq)=>run(1,'A',[0],{op,seq,code}).players[0]
  for(let i=1;i<=15;i++)act('summon',i)
  const before=act('poll')
  assert.equal(new Set(before.units.map(u=>u.cell)).size,15)
  assert.throws(()=>act('summon',16),{status:409})
  assert.deepEqual(act('poll'),before)
})
test('one server clock, mirrored paths, shared damage and leave',()=>{
  const {call,step}=room()
  step(11000)
  const a=call(1)
  assert.deepEqual(a.bugs,call(2).bugs)
  assert.equal(a.bugs[0].x,a.bugs[1].x)
  step(14000)
  assert.equal(call(1).hp,100)
  step(3000)
  assert.ok(call(1).hp<100)
  assert.equal(call(2).hp,call(1).hp)
  assert.equal(call(1,{op:'leave'}).state,'left')
  assert.equal(call(2).state,'ended')
})
test('bot actions maintain legal state through reward milestones',()=>{
  const {call,step}=room()
  for(let i=0;i<1500;i++){
    for(const id of [1,2]){
      const s=call(id)
      const action=planBot(s)
      if(action)call(id,action)
    }
    step(250)
  }
  const s=call(1)
  assert.ok(s.cleared>=5)
  assert.equal(s.reward,Math.floor(s.cleared/5))
  assert.equal(s.reward,call(2).reward)
  for(const p of s.players)assert.ok(p.units.every(u=>u.star<=7))
})
test('training sandbox gives host 360 seconds and enough gold to build a seven-star flower from 64 summons',()=>{
  const run=createCoop({now:()=>0,random:()=>0})
  const {code}=run(1,'A',[0],{op:'create',training:true})
  const b=run(2,'B',[0],{op:'join',code})
  assert.equal(b.seconds,360)
  assert.equal(b.players[1].gold,100)
  let seq=0
  const act=(op,to,from=-1)=>run(1,'A',[0],{code,op,to,from,seq:++seq}).players[0]
  let p
  for(let i=0;i<64;i++){
    p=act('summon')
    const to=p.units.at(-1).cell
    for(;;){
      const u=p.units.find(a=>a.cell===to)
      const other=p.units.find(a=>a!==u&&a.star===u.star)
      if(!other)break
      p=act('merge',to,other.cell)
    }
  }
  assert.equal(p.units.length,1)
  assert.equal(p.units[0].star,7)
  assert.equal(p.merges[0],63)
  assert.equal(p.gold,1328)
})

test('both left entrances converge on the left and share the entire final stretch',()=>{
  for(const lane of [0,1]){
    for(const [progress,x,y] of [[0,-1,3],[4,-1,-1],[4.75,-1,-1.75],[5,-1,-2],[8,2,-2],[11,5,-2]]){
      const bug={lane,progress}
      move(bug)
      assert.ok(canHit(lane,bug))
      assert.equal(canHit(1-lane,bug),progress>=5)
      assert.deepEqual([bug.x,bug.y],[x,y])
    }
  }
})
test('only training host can choose a deck slot and return to random summons',()=>{
  const deck=[0,1,2,6,7]
  const run=createCoop({now:()=>0,random:()=>0})
  const {code}=run(1,'A',deck,{op:'create',training:true})
  run(2,'B',deck,{op:'join',code})
  const summon=(id,seq,from)=>run(id,'p',deck,{code,op:'summon',seq,from}).players[id-1].units.at(-1).type
  assert.equal(summon(1,1,4),7)
  assert.equal(summon(1,2,-1),0)
  assert.equal(summon(2,1,4),0)
  assert.equal(room(deck).call(1,{op:'summon',seq:1,from:4}).players[0].units[0].type,0)
})
