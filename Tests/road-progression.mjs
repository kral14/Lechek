import assert from 'node:assert/strict'
import {initial,advance,changeEnergy} from '../server/game.mjs'
import {defaults} from '../server/balance.mjs'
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
save(25,14)
save(25,14)
assert.equal(p.chests,1)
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
 assert.equal(p.diamonds-before-extra,5*(tier+1))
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
assert.equal(p.chests,chests+2)
assert.equal(p.wins,wins)
assert.equal(p.best[18],50)
assert.equal(p.best[12],25)
assert.throws(()=>enter(1,3),{status:422})
console.log('PASS campaign, tiers, perfect rewards, chests, endless and resume')
