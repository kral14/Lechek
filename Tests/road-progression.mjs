import assert from 'node:assert/strict'
import {chestAction,initial,advance,changeEnergy,normalizeProfile} from '../server/game.mjs'
import {defaults} from '../server/balance.mjs'
const legacy=initial()
legacy.best[0]=25
legacy.chests=1
normalizeProfile(legacy)
normalizeProfile(legacy)
assert.deepEqual(legacy.roadChests,[1,1,1])
assert.equal(legacy.chests,3)
const p=initial()
function enter(map,difficulty=0,op='enter'){
 changeEnergy(p,{op,map,difficulty,rev:p.rev})
}
function save(wave,lives=15){
 const serial=defaults.count.slice(0,wave).reduce((a,b)=>a+b,0)+Math.max(0,wave-25)*defaults.count[24]
 const kills=serial-(15-lives)
 const slot={...p.slots[p.active],wave,serial,kills,lives,bugKills:[kills,0,0,0,0]}
 advance(p,{rev:p.rev,slot})
}
assert.throws(()=>enter(3),{status:422})
assert.throws(()=>enter(0,1),{status:422})
enter(0)
save(5)
assert.equal(p.diamonds,0)
assert.equal(p.chests,0)
save(10,14)
save(10,14)
assert.deepEqual(p.roadChests,[1,0,0])
save(20,14)
assert.deepEqual(p.roadChests,[1,1,0])
save(25,14)
save(25,14)
assert.equal(p.chests,3)
assert.equal(p.diamonds,0)
assert.throws(()=>enter(1),{status:422})
enter(3)
assert.throws(()=>enter(0,2),{status:422})
for(const tier of [1,2,0]){
 p.stamina=5
 enter(0,tier,'restart')
 const before=p.diamonds, old=p.bugKills[0]
 save(25)
 const extra=Math.floor(p.bugKills[0]/1000)-Math.floor(old/1000)
 assert.equal(p.diamonds-before-extra,0)
 assert.equal(p.chests,tier===1?6:9)
}
for(const map of [3,4,1,2,5]){
 p.stamina=5
 enter(map)
 save(25)
}
enter(0,3)
const chests=p.chests,wins=p.wins,energy=p.stamina
save(25)
enter(0,3)
assert.equal(p.stamina,energy)
save(26)
save(50)
assert.equal(p.chests,chests+3)
assert.equal(p.wins,wins)
assert.equal(p.best[18],50)
assert.equal(p.best[12],25)
assert.throws(()=>enter(1,3),{status:422})
console.log('PASS campaign, tiers, unique milestone chests, endless and resume')

const bag=initial()
const act=(id,collect)=>chestAction(bag,{rev:bag.rev,id,collect,format:2})
assert.throws(()=>act(0,false))
bag.best[0]=25

assert.throws(()=>act(0,true))
for(const id of [0,1,2]){
  act(id,false)
  const roll=bag.chestRolls[id]
  assert.ok(roll>=197&&roll<=224)
  assert.throws(()=>chestAction(bag,{rev:bag.rev,id,collect:false}),{status:426})
  act(id,false)
  assert.equal(bag.chestRolls[id],roll)
  const rev=bag.rev
  act(id,true)
  assert.throws(()=>chestAction(bag,{rev,id,collect:true}))
  act(id,true)
  act(id,false)
  assert.equal(bag.chestRolls[id],-roll)
}
assert.equal([...bag.skinPieces,...bag.skillPieces].reduce((a,b)=>a+b),12)
const oldBag=initial()
oldBag.best[0]=25
normalizeProfile(oldBag)
oldBag.chestRolls[1]=43
chestAction(oldBag,{id:1,collect:true,rev:0})
assert.equal(oldBag.skinPieces[0],2)
assert.equal(oldBag.skinPieces[3],2)
assert.throws(()=>act(3,false))
assert.throws(()=>act(57,false))
console.log('PASS persistent chest rolls, locked roads, duplicate collection')

for(let id=0;id<28;id++){
  const p=initial(),k=id%14
  normalizeProfile(p)
  const key=id<14?'skinPieces':'skillPieces'
  const merge=()=>chestAction(p,{id,merge:true,rev:p.rev})
  p[key][k]=19
  assert.throws(merge)
  p[key][k]=id%2?30:20
  merge()
  normalizeProfile(p)
  assert.equal(p[key][k],id%2?10:0)
  p[key][k]=20
  assert.throws(merge)
  assert.equal(p[key][k],20)
}
console.log('PASS 28 fragment recipes, leftovers, ownership and duplicate protection')
