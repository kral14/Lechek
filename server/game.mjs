import {randomInt} from 'node:crypto'
import {flowers,tulips,defaults} from './balance.mjs'
const owns=(p,t)=>Number.isInteger(t)&&t>=0&&t<flowers.tiers.length&&(p.flowerOwned&(1<<t))!==0
function normalizeDeck(p){
  const deck=[]
  function append(t){
    if(deck.length<5&&owns(p,t)&&!deck.includes(t))deck.push(t)
  }
  if(Array.isArray(p.deck))p.deck.forEach(append)
  flowers.tiers.forEach((_,i)=>append(i))
  p.deck=deck
}
// A single, revisioned profile per player. Counters are derived from run deltas.
export const initial=()=>({rev:0,chests:0,active:0,kills:0,flowers:0,wins:0,medals:0,diamonds:0,tulipStage:1,redDiamonds:0,greenRubies:0,iceQueen:false,spreadOwned:0,spreadActive:0,flowerOwned:7,deck:[0,1,2],
  flowerStages:flowers.tiers.map(()=>1),flowerLevels:flowers.tiers.map(t=>t===0?3:0),skinOwned:[1,1,1,0,0,0,0,0,0,0],activeSkins:Array(10).fill(0),tulipOwned:1,tulipActive:0,dewActive:4,tulipLevels:[0,0,0,0],
  stamina:5,staminaAt:0,daily:dailyState(),
  skillLab:Array(flowers.tiers.length*12).fill(0),extraCasts:flowers.tiers.slice(2).map((_,i)=>6+i*3),skillOwned:0,
  best:[0,0,0,0,0,0],slots:[{},{},{},{},{},{}],bugKills:[0,0,0,0,0],flowerPlanted:Array(11).fill(0),lab:Array(33).fill(0)})
// lab/flowerStages remain the live loadout. Park an inactive skill's
// [form, damage or duration, rate, range] by its stable card ID.
const legacyFormCards=[10,11,13,14]
const paidCards=[5,7,8,...legacyFormCards,16,17,28,29]
// Card 32 is beyond the range of JavaScript bitwise operators.
const hasCard=(mask,id)=>Math.floor(mask/2**id)%2===1
function ownsCard(p,id){
  return owns(p,Math.floor(id/3))&&(!paidCards.includes(id)||hasCard(p.skillOwned,id))
}
const skinPrices=[0,20,20]
const skillSets=[[0,1,3],[4,2,5],[6,7,8],[9,10,11],[12,13,14],[15,16,17],null,null,null,[27,28,29]]
function normalizeSkins(p,legacy){
  p.skinOwned=skillSets.map((cards,t)=>{
    if(!cards)return 0
    if(!owns(p,t))return legacy?0:(p.skinOwned[t]|0)&6
    if(legacy&&t===9)return 1
    if(!legacy)return ((p.skinOwned[t]|0)&7)|1
    // Migrate the highest unlocked look, including inactive skill progress, only once.
    const stage=Math.min(3,Math.max(p.flowerStages[t],...cards.map(id=>p.skillLab[id*4])))
    return (1<<stage)-1
  })
  p.activeSkins=resizeInt(p.activeSkins,skillSets.length).map((s,t)=>
    !legacy&&s<3&&(p.skinOwned[t]&(1<<s))?s:0)
}
function normalizeSkills(p){
  const legacy=!Array.isArray(p.skinOwned)
  if(!Array.isArray(p.skillLab)){
    // Previously the second and third Iris/Cactus spells were granted by form.
    p.skillOwned=0
    for(const id of legacyFormCards)if(p.flowerStages[Math.floor(id/3)]>id%3)p.skillOwned+=2**id
  }
  // Existing players keep the previously included Dew lance and both Pumpkin cards.
  if(legacy)p.skillOwned=(p.skillOwned|0)|(1<<5)|(1<<7)|(1<<8)
  p.skillOwned=paidCards.reduce((mask,id)=>hasCard(p.skillOwned,id)?mask+2**id:mask,0)
  p.skillLab=resizeInt(p.skillLab,flowers.tiers.length*12)
  normalizeSkins(p,legacy)
  if(p.dewActive===5&&!hasCard(p.skillOwned,5))p.dewActive=4
  p.extraCasts=resizeInt(p.extraCasts,flowers.tiers.length-2).map((id,n)=>
    Math.floor(id/3)===n+2&&(id%3===0||ownsCard(p,id))?id:n>=3?6+n*3:0)
}
function activeSkill(p,type,previous){
  if(type===0)return p.tulipActive
  if(type===1)return p.dewActive
  // Zero means the old client kept the selection on the device. Adopt
  // only an already entitled choice, once, on the first lab/cast write.
  if(!p.extraCasts[type-2]){
    const id=previous??type*3
    integer(id,type*3+2,type*3)
    check(ownsCard(p,id))
    p.extraCasts[type-2]=id
  }
  return p.extraCasts[type-2]
}
function equipSkill(p,type,id,previous){
  const from=activeSkill(p,type,previous)
  if(from===id)return
  const a=from*4,b=id*4,start=type*3
  p.skillLab[a]=p.flowerStages[type]
  p.flowerStages[type]=Math.min(3,p.skillLab[b]||1)
  for(let k=0;k<3;k++){
    p.skillLab[a+k+1]=p.lab[start+k]
    p.lab[start+k]=p.skillLab[b+k+1]
  }
  p.skillLab.fill(0,b,b+4)
  if(type===0){p.tulipActive=id;p.tulipStage=p.flowerStages[0]}
  else if(type===1)p.dewActive=id
  else p.extraCasts[type-2]=id
}
function resizeInt(arr,len){
  const out=Array(len).fill(0)
  if(Array.isArray(arr))for(let i=0;i<Math.min(arr.length,len);i++)out[i]=Math.max(0,arr[i]|0)
  return out
}
const capacity=5, interval=900
export function refill(p,now=Math.floor(Date.now()/1000)){
  if(!Number.isInteger(p.stamina)||p.stamina<0||p.stamina>capacity)p.stamina=capacity
  if(p.stamina===capacity){p.staminaAt=0;return}
  if(!Number.isSafeInteger(p.staminaAt)||p.staminaAt<=0)p.staminaAt=now+interval
  if(now<p.staminaAt)return
  const ticks=1+Math.floor((now-p.staminaAt)/interval)
  p.stamina=Math.min(capacity,p.stamina+ticks)
  p.staminaAt=p.stamina===capacity?0:p.staminaAt+ticks*interval
}
// Baku midnight. Only the server clock and accepted checkpoint deltas count.
const dailyGoals=[1,3,25,5]
function dailyState(previous){
  const day=Math.floor((Date.now()/1000+14400)/86400)
  if(previous?.day===day)return previous
  const consecutive=previous?.day===day-1&&(previous.claimed&1)
  return {day,step:consecutive?previous.step%7+1:1,claimed:0,progress:[1,0,0,0]}
}
// Absolute values 1..196 encode legacy pairs, 197..224 a single skin or skill.
export function chestAction(p,body){
  if(p.rev!==body.rev)throw Object.assign(Error(),{status:409})
  normalizeProfile(p)
  const {id,collect}=body
  if(body.merge===true){
    integer(id,27)
    const k=id%14, flower=k>=12?9:Math.floor(k/2), slot=k%2+1
    const pieces=id<14?p.skinPieces:p.skillPieces
    const bit=id<14?slot:skillSets[flower][slot]
    const field=id<14?p.skinOwned: p
    const key=id<14?flower:bit<4?'tulipOwned':'skillOwned'
    check(pieces[k]>=20 && !hasCard(field[key],bit))
    pieces[k]-=20
    field[key]|=1<<bit
    p.rev++
    return p
  }
  integer(id,56)
  check(typeof collect==='boolean' && p.best[Math.floor(id/3)]>=chestWaves[id%3])
  const roll=p.chestRolls[id]
  // Older clients interpret every roll as two base-14 skin indices.
  if(body.format!==2 && Math.abs(roll)>=197)throw Object.assign(Error(),{status:426})
  if(!collect && !roll){
    if(body.format===2)p.chestRolls[id]=197+randomInt(28)
    else{
      const a=randomInt(14)
      p.chestRolls[id]=1+a+14*((a+randomInt(1,14))%14)
    }
  }else if(collect && roll>=0){
    check(roll>0 && roll<=224)
    if(roll>=197){
      const piece=roll-197
      const inventory=piece<14?p.skinPieces:p.skillPieces
      inventory[piece%14]+=2*(1+id%3)
    }else{
      for(const skin of [(roll-1)%14,Math.floor((roll-1)/14)])p.skinPieces[skin]+=1+id%3
    }
    p.chestRolls[id]=-roll
  }
  p.rev++
  return p
}
export function claimDaily(p,body){
  if(p.rev!==body.rev)throw Object.assign(Error(),{status:409})
  normalizeProfile(p)
  const {index,day}=body,d=p.daily
  integer(index,dailyGoals.length-1)
  if(day!==d.day)throw Object.assign(Error(),{status:409})
  check(!(d.claimed&(1<<index))&&d.progress[index]>=dailyGoals[index])
  d.claimed|=1<<index
  p.diamonds+=index===0?d.step:1
  p.rev++
  return p
}
const spreadMask=(1<<5)|(1<<7)|(1<<9)
export function normalizeProfile(p){
  p.iceQueen=p.iceQueen===true
  refill(p)
  p.daily=dailyState(p.daily)
  if(!Number.isInteger(p.diamonds)||p.diamonds<0)p.diamonds=0
  if(!Number.isInteger(p.tulipStage)||p.tulipStage<1||p.tulipStage>3)p.tulipStage=1
  for(const key of ['redDiamonds','greenRubies','chests'])if(!Number.isSafeInteger(p[key])||p[key]<0)p[key]=0
  p.best=resizeInt(p.best,Math.min(19,Math.max(6,p.slots?.length||0)))
  p.chestRolls=Array.from({length:57},(_,i)=>p.chestRolls?.[i]|0)
  p.skinPieces=resizeInt(p.skinPieces,14)
  p.skillPieces=resizeInt(p.skillPieces,14)
  if(!Array.isArray(p.roadChests)){
    p.roadChests=chestWaves.map(w=>p.best.filter(best=>best>=w).length)
    p.roadChests[2]=Math.max(p.chests,p.roadChests[2])
    p.chests=p.roadChests.reduce((a,b)=>a+b,0)
  }
  if(!Array.isArray(p.slots))p.slots=[{},{},{},{},{},{}]
  while(p.slots.length<6)p.slots.push({})
  p.flowerOwned=((p.flowerOwned|0)&((1<<flowers.tiers.length)-1))|7
  p.spreadOwned=(p.spreadOwned|0)&spreadMask&p.flowerOwned
  p.spreadActive=(p.spreadActive|0)&p.spreadOwned
  // Keep the original tulip field readable by existing clients. Legacy
  // stat purchases carry forward, but never grant a paid form by themselves.
  p.flowerStages=flowers.tiers.map((_,i)=>{
    if(i===0)return p.tulipStage
    const stage=p.flowerStages?.[i]
    return owns(p,i)&&(stage===2||stage===3)?stage:1
  })
  // Older clients read these caps. Both gold upgrades are available on ownership.
  p.flowerLevels=flowers.tiers.map((_,i)=>owns(p,i)?3:0)
  normalizeDeck(p)
  p.bugKills=resizeInt(p.bugKills,5)
  p.flowerPlanted=resizeInt(p.flowerPlanted,11)
  p.lab=resizeInt(p.lab,33)
  // Slot 2 remains the butterfly entitlement. The lance uses skillOwned, not tulipOwned.
  p.tulipOwned=((p.tulipOwned|0)&15)|1
  if(p.tulipActive===2)p.dewActive=2
  if(p.dewActive!==5&&(p.dewActive!==2||!(p.tulipOwned&4)))p.dewActive=4
  if(!Number.isInteger(p.tulipActive)||p.tulipActive<0||p.tulipActive===2||p.tulipActive>=4||!(p.tulipOwned&(1<<p.tulipActive)))p.tulipActive=0
  p.tulipLevels=resizeInt(p.tulipLevels,4).map((level,i)=>
    (p.tulipOwned&(1<<i))?Math.min(level,tulips.upgrades.length):0)
  normalizeSkills(p)
  return p
}
const blocked=[
  [18,26,36,38,64,70,96,98,108,116],
  [4,19,34,40,41,62,66,68,72,93,94,100,115,130],
  [7,17,22,27,34,40,49,55,66,67,68,79,85,94,100,107,117,122,132],
  [3,18,33,48,63,67,82,97,112,127,11,26,41,56,71],
  [37,51,52,53,65,67,69,81,82,83,97,18,108,26,116],
  [123,108,93,78,79,7,22,52,67,82,112,127,11,26,41,56,55]
]
function check(condition){if(!condition)throw Object.assign(Error(),{status:422})}
function integer(n,max,min=0){check(Number.isInteger(n)&&n>=min&&n<=max)}
function real(n,max,min=0){check(Number.isFinite(n)&&n>=min&&n<=max)}
// Offspring use 1201..1212 and never increment wave serial, kills or species rewards.
const splitWaves=[4,8,13,17,21,24]
const livingYoung=s=>s.bugs.reduce((n,b)=>n+(b.trait===2?1:0),0)
const normalEscapes=s=>s.serial-s.kills-s.bugs.length+livingYoung(s)
// Unity GardenGame.Reserved, including all five layouts of the changing road.
const reserved=[
  new Set([32,33,34,35,39,40,41,42,47,50,54,57,60,61,62,65,69,72,73,74,80,84,95,99,110,111,112,113,114]),
  new Set([30,31,32,33,48,49,50,51,52,53,54,69,77,78,79,80,81,82,84,85,86,87,88,89,92,97,99,104,105,106,107,112,113,114]),
  new Set([1,2,3,4,5,16,20,23,24,25,26,28,29,30,31,35,36,37,38,39,41,42,43,44,53,54,58,69,70,71,72,73,84,90,91,92,93,99,108,109,110,111,112,113,114]),
  new Set([15,16,21,22,23,24,25,31,36,40,46,51,53,54,55,61,66,68,69,70,76,81,83,84,85,87,91,96,98,100,102,106,107,108,109,110,111,113,114,115,117,118,119]),
  new Set([2,3,4,5,6,7,8,9,10,11,12,17,21,22,23,24,27,32,34,35,36,38,39,40,41,42,47,49,50,54,55,56,57,58,59,60,61,62,63,64,72,73,74,77,79,87,92,94,95,96,99,100,101,102,107,111,112,113,114,117,122,123,124,125,126,127,128,129,130,131,132]),
  new Set([15,16,17,18,19,20,27,28,29,35,36,37,38,39,42,54,57,60,61,62,63,64,65,69,70,71,72,77,80,87,92,95,96,97,98,99,100,101,102,105,106,107]),
]
const order=[0,3,4,1,2,5]
function campaignRun(p,map,tier=0){
  integer(map,5)
  integer(tier,3)
  const run=map+tier*6
  if(tier===3)check(map===0)
  else if(tier)check(p.best[run-6]>=25)
  else check(!map||p.best[map]>0||p.slots[map]?.version===1||p.best[order[order.indexOf(map)-1]]>=25)
  return run
}
function validate(s,costs,previous){
  check(s && s.version===1)
  integer(s.map,5)
  const endless=s.difficulty===3,limit=endless?2_000_000_000:1200
  integer(s.money,endless?limit:100000);integer(s.lives,15);integer(s.wave,endless?limit:25);integer(s.kills,limit)
  integer(s.energy,20);integer(s.serial,limit);integer(s.unspawned,60)
  integer(s.planted,endless?limit:1000);integer(s.blooms,endless?limit:100)
  if(s.bloomCharge!==undefined)real(s.bloomCharge,s.bloom>0?0:30+10*s.blooms)
  check(typeof s.playing==='boolean' && s.kills<=s.serial && (!s.playing||s.wave>0))
  if(s.halted!==undefined)check(typeof s.halted==='boolean')
  if(s.breakFrames!==undefined)integer(s.breakFrames,!s.playing&&s.wave>0&&(endless||s.wave<25)&&s.lives>0?120:0)
  real(s.bloom,6);real(s.time,1e9);real(s.timer,2,-1)
  check(Array.isArray(s.plants)&&s.plants.length<=133&&Array.isArray(s.bugs)&&s.bugs.length<=60)
  const start=[60,30,90,15,60,105][s.map],end=[74,104,44,119,74,29][s.map]
  const taken=new Set(endless?[]:blocked[s.map])
  for(const p of s.plants){
    integer(p.cell,134);integer(p.type,10);integer(p.level,3,1)
    if(p.volcanoCount!==undefined)integer(p.volcanoCount,p.type===2?4:0)
    if(p.iceTicks!==undefined)integer(p.iceTicks,p.type===5&&p.level===3?720:0)
    if(p.lilyCount!==undefined)integer(p.lilyCount,p.type===5?3:0)
    // 8 seconds at 60 ticks/s plus 5 gaps of 9 ticks during the volley.
    if(p.cactusTicks!==undefined)integer(p.cactusTicks,p.type===4?480+5*9:0)
    if(p.dewCount!==undefined)integer(p.dewCount,p.type===1?4:0)
    if(p.fireCount!==undefined)integer(p.fireCount,p.type===0?3:0)
    real(p.cooldown,3,-1e9);real(p.shot,1)
    const cost=costs[p.type]
    const total=level=>cost+(level>1?Math.floor(cost*85/100):0)+(level>2?Math.floor(cost*135/100):0)
    const kept=previous?.plants?.find(x=>x.cell===p.cell&&x.type===p.type)
    // Keep what was actually paid for existing towers across a price change.
    check(p.spent===total(p.level)||(kept&&kept.level<=p.level&&
      p.spent===kept.spent+total(p.level)-total(kept.level)))
    if(!endless&&s.difficulty!==undefined&&!kept)check(!reserved[s.map].has(p.cell))
    check(p.cell!==start&&p.cell!==end&&!taken.has(p.cell))
    taken.add(p.cell)
  }
  const reachable=new Set([end])
  for(const c of reachable){
    for(const n of [c-1,c+1,c+15,c-15]){
      if(n>=0&&n<135&&Math.abs(n%15-c%15)<2&&!taken.has(n))reachable.add(n)
    }
  }
  check(reachable.has(start))
  check(s.playing||(!s.bugs.length&&!s.unspawned))
  const born=s.youngBorn??0,escapedYoung=s.youngEscaped??0
  integer(born,2*splitWaves.filter(w=>w<=s.wave).length)
  integer(escapedYoung,born)
  check(born%2===0&&born<=2*(s.bugKills?.[2]??0)&&escapedYoung<=15-s.lives)
  // Optional display-only totals, never a source of currency or progress.
  if(s.partialReport!==undefined)check(typeof s.partialReport==='boolean')
  let credited=0
  if(s.results!==undefined){
    check(Array.isArray(s.results)&&s.results.length===flowers.tiers.length)
    for(const row of s.results){
      check(row&&typeof row==='object')
      for(const key of ['damage','armor','slow','support'])real(row[key],1e12)
      integer(row.kills,limit+12)
      credited+=row.kills
    }
  }
  const ids=new Set()
  let parents=0,queens=0
  for(const b of s.bugs){
    const trait=b.trait??0
    integer(trait,4)
    if(b.awakened!==undefined)check(typeof b.awakened==='boolean')
    if(b.awakened)check(trait>=3&&b.hp<=b.max*.5+.01)
    if(trait===2){
      integer(b.id,1200+born,1200+Math.max(1,born-1))
      check(b.type===1&&splitWaves.includes(s.wave)&&!b.armor&&!b.armorTier)
    }else integer(b.id,endless?limit:1200,1)
    if(trait===1)check(b.type===2&&splitWaves.includes(s.wave)&&++parents===1)
    if(trait>=3)check(b.type===4&&s.wave>0&&s.wave%20===(trait===3?10:0)&&++queens===1)
    check(!ids.has(b.id))
    ids.add(b.id)
    integer(b.type,4);integer(b.cell,134);integer(b.next,134)
    if(b.type!==3)check(reachable.has(b.cell)&&reachable.has(b.next))
    // Dew can add 800 ms from its form and 9 x 100 ms from the lab to the 3 s base limit.
    const maxSlow=4.7
    if(b.slowSources!==undefined){
      integer(b.slowSources,4095)
      for(const bits of [0,4,8])check([0,1,5,8,9].includes((b.slowSources>>bits)&15))
    }
    real(b.hp,endless?1e20:100000);real(b.max,endless?1e20:100000,1);real(b.slow,maxSlow);real(b.flash,1)
    if(b.slow1!==undefined||b.slow2!==undefined||b.slow3!==undefined){
      for(const left of [b.slow1,b.slow2,b.slow3])real(left,maxSlow)
      check(b.slow===Math.max(b.slow1,b.slow2,b.slow3))
    }
    if(b.moonUntil!==undefined)real(b.moonUntil,s.time+3.01)
    // Older saves omit deepWound. Only an active ground bleed may persist indefinitely.
    if(b.deepWound!==undefined){
      check(typeof b.deepWound==='boolean')
      if(b.deepWound)check(b.type!==3&&b.bleedLeft===180)
    }
    if(b.bleedLeft!==undefined||b.bleedIn!==undefined||b.bleedPower!==undefined){
      integer(b.bleedLeft,b.type===3?0:360)
      const active=b.bleedLeft>0
      integer(b.bleedIn,active?30:0,active?1:0)
      integer(b.bleedPower,active?100000:0,active?1:0)
    }
    if(b.poisonLeft!==undefined||b.poisonIn!==undefined||b.poisonPower!==undefined){
      integer(b.poisonLeft,120)
      integer(b.poisonIn,b.poisonLeft?30:0,b.poisonLeft?1:0)
      real(b.poisonPower,b.poisonLeft?100000:0)
    }
    if(b.vine!==undefined)real(b.vine,Math.min(b.slow,3))
    if(b.armor!==undefined)real(b.armor,endless?1e20:100000)
    if(b.armorMax!==undefined)real(b.armorMax,endless?1e20:100000)
    if(b.armorTier!==undefined)integer(b.armorTier,3)
    if(b.pendingFreeze!==undefined)real(b.pendingFreeze,.451)
    if(b.bogHold!==undefined||b.bogCooldown!==undefined){
      const duration=b.type===4?30:60
      integer(b.bogCooldown,b.type===3?0:300)
      integer(b.bogHold,b.type===3?0:duration)
      // Selling a plant releases its victim without erasing the cooldown.
      if(b.bogHold)check(b.bogCooldown===300-duration+b.bogHold)
    }
    if(b.iceStay!==undefined)integer(b.iceStay,b.type===3?0:119,b.type===3?0:-1)
    if(b.icePower!==undefined)integer(b.icePower,b.type!==3&&b.frozen>0?100000:0)
    if(b.frozen!==undefined)real(b.frozen,b.icePower?2:1)
    if(b.freezeLock!==undefined)real(b.freezeLock,tulips.freezeCooldownMs/1000)
    real(b.pos.x,14);real(b.pos.y,8);real(b.dir.x,1.01,-1.01);real(b.dir.y,1.01,-1.01)
  }
  const young=livingYoung(s)
  check(credited<=s.kills+born-escapedYoung-young)
  check(young<=2&&young+escapedYoung<=born&&!(young&&parents))
  if(previous?.version){
    const priorBorn=previous.youngBorn??0,priorEscaped=previous.youngEscaped??0
    check(born>=priorBorn&&escapedYoung>=priorEscaped)
    if(born>priorBorn){
      const first=previous.playing?previous.wave:previous.wave+1
      const eligible=splitWaves.filter(w=>w>=first&&w<=s.wave).length
      check(born-priorBorn<=2*eligible)
      check(born-priorBorn<=2*((s.bugKills?.[2]??0)-(previous.bugKills?.[2]??0)))
    }
    check(born-escapedYoung-young>=priorBorn-priorEscaped-livingYoung(previous))
    for(const b of s.bugs){
      if(b.trait===2&&b.id<=1200+priorBorn)
        check(previous.bugs.some(old=>old.id===b.id&&old.trait===2))
      if(b.trait>=3&&previous.bugs.some(old=>old.id===b.id&&old.awakened))check(b.awakened)
    }
  }
  if(s.bugKills!==undefined){
    check(Array.isArray(s.bugKills)&&s.bugKills.length===5)
    for(const v of s.bugKills)integer(v,limit)
  }
  if(s.flowerPlanted!==undefined){
    check(Array.isArray(s.flowerPlanted)&&s.flowerPlanted.length===11)
    for(const v of s.flowerPlanted)integer(v,endless?limit:1000)
  }
}
const chestWaves=[10,20,25]
const won=s=>s.difficulty!==3&&s.wave===25&&!s.playing&&s.lives>0
const cleared=s=>Math.max(0,(s?.wave||0)-(s?.playing||s?.lives===0?1:0))
const unfinished=s=>s?.version===1&&s.lives>0&&!won(s)
export function changeEnergy(p,body,rules=defaults){
  if(p.rev!==body.rev)throw Object.assign(Error(),{status:409})
  normalizeProfile(p)
  const {op,map}=body
  if(op==='buy'){
    check(p.stamina<capacity&&p.diamonds>=1)
    p.diamonds--
    if(++p.stamina===capacity)p.staminaAt=0
  }else{
    const run=campaignRun(p,map,body.difficulty)
    check(op==='enter'||op==='restart')
    // Zero = no entry, otherwise 1 + milestones cleared before migration.
    // An empty slot from a deck edit is not a run.
    const runs=p.battleRuns??p.slots.map(s=>unfinished(s)&&(s.wave||s.planted)?1+Math.floor(cleared(s)/5):0)
    while(p.slots.length<=run){p.slots.push({});p.best.push(0);runs.push(0)}
    if(op==='restart'||!runs[run]||!unfinished(p.slots[run])){
      if(!p.stamina)throw Object.assign(Error(),{status:403})
      if(p.stamina--===capacity)p.staminaAt=Math.floor(Date.now()/1000)+interval
      // A committed start is already resumable even if the response is lost.
      p.slots[run]={version:1,map,difficulty:body.difficulty??0,money:rules.startGold[0],lives:15,wave:0,kills:0,energy:0,
        planted:0,blooms:0,serial:0,unspawned:0,playing:false,time:0,timer:0,bloom:0,
        plants:[],bugs:[],bugKills:Array(5).fill(0),flowerPlanted:Array(11).fill(0)}
      runs[run]=1
    }
    p.battleRuns=runs
    p.active=run
  }
  p.rev++
  return p
}
export function advance(profile,body,rules=defaults,costs=rules.cost,counts=rules.count){
  if(profile.rev!==body.rev)throw Object.assign(Error(),{status:409})
  normalizeProfile(profile)
  const s=body.slot
  const run=campaignRun(profile,s?.map,s?.difficulty)
  if(run>=6)check(profile.battleRuns?.[run]>0)
  let old=profile.slots[run]
  validate(s,costs,body.reset===true?null:old)
  // Older clients keep their previous reward schedule until the first energy entry.
  const milestones=chestWaves.map(w=>profile.best[run]<w&&cleared(s)>=w)
  if(profile.battleRuns){
    check(!body.reset)
    if(!profile.battleRuns[run]&&!old.wave&&!old.planted){
      check(!s.wave&&!s.planted&&!s.serial&&!s.kills&&s.lives===15)
      check(!s.bugKills?.some(Boolean)&&!s.flowerPlanted?.some(Boolean))
    }else{
      check(old.version===1&&cleared(s)>=cleared(old)&&s.serial>=old.serial)
      if(!unfinished(old))check(s.wave===old.wave&&s.playing===old.playing&&s.lives===old.lives&&s.kills===old.kills)
      const expected=counts.slice(old.wave,s.wave).reduce((sum,n)=>sum+n,old.serial+old.unspawned)
        +Math.max(0,s.wave-Math.max(25,old.wave))*counts[24]
      check(s.serial+s.unspawned===expected)
      const escaped=normalEscapes(s),offspring=s.youngEscaped??0
      // Multiple enemies can cross together on the last frame. Lives clamp to zero.
      check(escaped>=normalEscapes(old)&&(s.lives===0||escaped+offspring<=15-s.lives))
      check(escaped*5+offspring>=15-s.lives)
      for(const [key,count] of [['bugKills','kills'],['flowerPlanted','planted']]){
        check(Array.isArray(s[key]))
        let delta=0
        for(const [i,n] of s[key].entries()){
          const prior=old[key]?.[i]||0
          check(n>=prior)
          delta+=n-prior
        }
        check(delta===s[count]-old[count])
      }
      if(milestones.some(Boolean))check(profile.battleRuns[run]&&s.kills+15-s.lives>=cleared(s))
    }
  }
  if(body.reset===true)old={}
  if(old.version){
    check(old.wave<=s.wave && old.kills<=s.kills && old.planted<=s.planted && old.lives>=s.lives)
  }
  if(body.deck!==undefined){
    check(Array.isArray(body.deck)&&body.deck.length===profile.deck.length&&new Set(body.deck).size===body.deck.length)
    for(const type of body.deck)check(owns(profile,type))
    profile.deck=body.deck
  }
  const queens=s.plants.filter(p=>p.iceTicks>0).length
  if(queens){
    check(profile.iceQueen&&owns(profile,1)&&owns(profile,5))
    check(s.flowerPlanted?.[1]>=queens+s.plants.filter(p=>p.type===1).length&&s.flowerPlanted[5]>=queens)
  }
  if(!profile.iceQueen)check(!s.bugs.some(b=>b.icePower||b.iceStay))
  // Old checkpoints may contain a tower placed before the collection was introduced.
  for(const plant of s.plants){
    const retained=old.plants?.find(p=>p.type===plant.type&&p.cell===plant.cell)
    check(retained||profile.deck.includes(plant.type))
    check(plant.level<=Math.max(retained?.level||0,profile.flowerLevels[plant.type]))
  }
  if(s.flowerPlanted){
    for(let t=0;t<flowers.tiers.length;t++)
      if(!owns(profile,t))check(s.flowerPlanted[t]===(old.flowerPlanted?.[t]||0))
  }
  const oldKills=profile.kills,oldWins=profile.wins
  profile.kills+=s.kills-(old.kills||0)
  profile.flowers+=s.planted-(old.planted||0)
  milestones.forEach((hit,i)=>{if(hit){profile.roadChests[i]++;profile.chests++}})
  let earned=0
  if(Array.isArray(s.bugKills)){
    for(let b=0;b<5;b++){
      const prev=profile.bugKills[b]
      const ob=Array.isArray(old.bugKills)?(old.bugKills[b]||0):0
      const nxt=prev+Math.max(0,s.bugKills[b]-ob)
      earned+=rules.blue[0]*(Math.floor(nxt/1000)-Math.floor(prev/1000))
      profile.bugKills[b]=nxt
    }
  }
  if(Array.isArray(s.flowerPlanted)){
    for(let f=0;f<11;f++){
      const prev=profile.flowerPlanted[f]
      const of=Array.isArray(old.flowerPlanted)?(old.flowerPlanted[f]||0):0
      const nxt=prev+Math.max(0,s.flowerPlanted[f]-of)
      earned+=rules.blue[1]*(Math.floor(nxt/100)-Math.floor(prev/100))
      profile.flowerPlanted[f]=nxt
    }
  }
  if(won(s)&&!won(old))profile.wins++
  earnPetals(profile,oldKills,oldWins,rules)
  if(earned>0)profile.diamonds+=earned
  if(profile.battleRuns?.[run]&&old.version===1){
    const progress=profile.daily.progress
    const deltas=[0,s.planted-old.planted,s.kills-old.kills,cleared(s)-cleared(old)]
    for(let i=1;i<dailyGoals.length;i++)
      progress[i]=Math.min(dailyGoals[i],progress[i]+Math.max(0,deltas[i]))
  }
  profile.best[run]=Math.max(profile.best[run],cleared(s))
  const unlocked=[profile.flowers>=1,profile.kills>=25,s.plants.some(p=>p.level===3),s.blooms>0,
    profile.best.some(v=>v>=5),profile.kills>=100,profile.wins>0,profile.roadChests.every(n=>n>0),
    profile.best.slice(0,6).every(v=>v===25),profile.kills>=500]
  unlocked.forEach((yes,i)=>{if(yes)profile.medals|=1<<i})
  profile.active=run
  profile.slots[run]=s
  profile.rev++
  return profile
}
function earnPetals(p,oldKills,oldWins,rules){
  p.redDiamonds+=rules.red[0]*(Math.floor(p.kills/500)-Math.floor(oldKills/500))+rules.red[1]*(p.wins-oldWins)
  p.greenRubies+=rules.green[0]*(Math.floor(p.kills/2000)-Math.floor(oldKills/2000))+rules.green[1]*(Math.floor(p.wins/3)-Math.floor(oldWins/3))
}

export function upgradeLab(profile,body,rules=defaults){
  if(profile.rev!==body.rev)throw Object.assign(Error(),{status:409})
  normalizeProfile(profile)
  const {type,stat}=body
  integer(type,flowers.tiers.length-1)
  check(owns(profile,type))
  integer(stat,3)
  const offset=type*3
  // Legacy clients only know the first lab and cannot request evolution.
  const stage=body.stage===undefined&&stat<3?1:body.stage
  check(stage===profile.flowerStages[type])
  if(skillSets[type]&&body.skill!==undefined)check(body.skill===activeSkill(profile,type,body.skill))
  let level
  if(stat<3){
    check(profile.diamonds>=rules.labPrice[0]&&profile.lab[offset+stat]<3*stage)
    profile.diamonds-=rules.labPrice[0]
    level=++profile.lab[offset+stat]
  }else{
    check(stage<3&&profile.lab.slice(offset,offset+3).every(n=>n>=stage*3))
    const key=stage===1?'redDiamonds':'greenRubies'
    const price=rules.labPrice[stage]
    check(profile[key]>=price)
    profile[key]-=price
    level=++profile.flowerStages[type]
    if(type===0)profile.tulipStage=level
  }
  profile.rev++
  return {profile,success:true,chance:100,level}
}

export function buyFlower(profile,body,rules=defaults){
  if(profile.rev!==body.rev)throw Object.assign(Error(),{status:409})
  normalizeProfile(profile)
  integer(body.type,flowers.tiers.length-1)
  if(['spread','enableSpread','disableSpread'].includes(body.op)){
    const bit=1<<body.type
    check((spreadMask&bit)!==0&&owns(profile,body.type))
    if(body.op==='spread'){
      check(!(profile.spreadOwned&bit)&&body.price===5&&profile.greenRubies>=5)
      profile.greenRubies-=5
      profile.spreadOwned|=bit
    }else{
      check((profile.spreadOwned&bit)!==0&&body.price===0)
      check(Boolean(profile.spreadActive&bit)===(body.op==='disableSpread'))
    }
    if(body.op==='disableSpread')profile.spreadActive&=~bit
    else profile.spreadActive|=bit
    profile.rev++
    return profile
  }
  if(body.op==='iceQueen'){
    check(body.type===5&&owns(profile,1)&&owns(profile,5)&&!profile.iceQueen)
    check(body.price===10&&profile.greenRubies>=10)
    profile.greenRubies-=10
    profile.iceQueen=true
    profile.rev++
    return profile
  }
  if(body.op==='skin'||body.op==='equipSkin'){
    const t=body.type
    integer(body.level,3,1)
    check(skillSets[t]&&owns(profile,t))
    const index=body.level-1, bit=1<<index, known=(profile.skinOwned[t]&bit)!==0
    const price=known?0:skinPrices[index]
    check(known?body.op==='equipSkin'&&profile.activeSkins[t]!==index:body.op==='skin')
    check(body.price===price&&profile.diamonds>=price)
    profile.diamonds-=price
    profile.skinOwned[t]|=bit
    profile.activeSkins[t]=index
    profile.rev++
    return profile
  }
  check(body.op===undefined||body.op==='flower')
  const price=rules.flowerPrice[body.type-3]
  check(!owns(profile,body.type)&&price>0&&body.price===price&&profile.diamonds>=price)
  profile.diamonds-=price
  profile.flowerOwned|=1<<body.type
  profile.flowerLevels[body.type]=3
  if(skillSets[body.type])profile.skinOwned[body.type]|=1
  normalizeDeck(profile)
  profile.rev++
  return profile
}

export function resetUpgrades(profile,body){
  if(body.rev!==profile.rev)throw Object.assign(Error(),{status:409})
  check(body.confirm===true)
  // Only collection and lab fields are reset. Ignore all client-supplied balances.
  const starter=initial()
  for(const field of ['iceQueen','spreadOwned','spreadActive','lab','tulipStage','flowerStages','flowerOwned','flowerLevels','deck',
                      'tulipActive','dewActive','tulipOwned','tulipLevels','skillLab','extraCasts','skillOwned','skinOwned','activeSkins']){
    profile[field]=starter[field]
  }
  for(const slot of profile.slots??[]){
    for(const plant of slot?.plants??[]){
      if(plant.type===0)plant.fireCount=0
      if(plant.type===1)plant.dewCount=0
      if(plant.type===2)plant.volcanoCount=0
      if(plant.type===4)plant.cactusTicks=0
      if(plant.type===5){plant.lilyCount=0;if(plant.iceTicks!==undefined)plant.iceTicks=0}
    }
    for(const bug of slot?.bugs??[]){
      if(bug.icePower)bug.frozen=0
      if(bug.bogHold!==undefined)bug.bogHold=bug.bogCooldown=0
      if(bug.iceStay!==undefined)bug.iceStay=0
      if(bug.icePower!==undefined)bug.icePower=0
      if(bug.moonUntil!==undefined)bug.moonUntil=0
      if(bug.bleedLeft!==undefined)bug.bleedLeft=bug.bleedIn=bug.bleedPower=0
      if(bug.poisonLeft!==undefined)bug.poisonLeft=bug.poisonIn=bug.poisonPower=0
      if(bug.deepWound!==undefined)bug.deepWound=false
    }
  }
  profile.rev++
  return profile
}

// Only this operation can grant a cast or modify its level. A stale client
// cannot silently pay a different price or repeat a purchase.
export function changeCast(profile,body,rules=defaults){
  if(profile.rev!==body.rev)throw Object.assign(Error(),{status:409})
  normalizeProfile(profile)
  if(!body.effectId){
    const {type,skill,op,price}=body
    integer(type,skillSets.length-1,2)
    check(skillSets[type])
    integer(skill,type*3+2,type*3)
    check(owns(profile,type))
    const known=ownsCard(profile,skill)
    check(known?op==='equip'&&price===0:op==='buy'&&price===10)
    check(profile.diamonds>=price)
    equipSkill(profile,type,skill,body.previous)
    if(!known)profile.skillOwned+=2**skill
    profile.diamonds-=price
    profile.rev++
    return profile
  }
  const i=tulips.effects.findIndex(e=>e.id===body.effectId)
  check(i>=0)
  const bit=1<<i, dewShot=i===4||i===5
  const owned=i===5?hasCard(profile.skillOwned,5):i===4||(profile.tulipOwned&bit)!==0
  let price=0
  switch(body.op){
    case 'buy':
      check(!owned)
      price=i===5?10:rules.castPrice[i-1]
      break
    case 'equip':
      check(owned)
      break
    case 'upgrade':
      check(!dewShot&&owned&&profile.tulipLevels[i]<tulips.upgrades.length)
      price=rules.upgrade[profile.tulipLevels[i]]
      break
    default: check(false)
  }
  check(price===body.price&&profile.diamonds>=price)
  profile.diamonds-=price
  if(body.op==='upgrade')profile.tulipLevels[i]++
  else {
    if(i===5&&!owned)profile.skillOwned|=1<<5
    if(!dewShot)profile.tulipOwned|=bit
    equipSkill(profile,i===2||dewShot?1:0,i)
  }
  profile.rev++
  return profile
}
