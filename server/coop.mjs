// Isolated test matches. No account writes or persistent rewards.
import {randomInt} from 'node:crypto'

const check=(ok,status=409)=>{if(!ok)throw Object.assign(new Error('coop '+status),{status})}
// Two independent 5x3 plots. Row zero faces the shared crystal.
const available=(cell,seat)=>Number.isInteger(cell)&&cell>=seat*15&&cell<(seat+1)*15
function participant(id,name,deck){
  check(Array.isArray(deck)&&deck.length>0&&deck.length<=5&&new Set(deck).size===deck.length&&
    deck.every(i=>Number.isInteger(i)&&i>=0&&i<=10),422)
  return {id,name,deck:[...deck],gold:100,cost:10,seq:0,units:[],merges:Array(11).fill(0)}
}
const atCell=u=>({x:u.cell%5,y:Math.floor(u.cell%15/5),lane:Math.floor(u.cell/15)})
function distance(a,b){
  const p=atCell(a)
  return Math.hypot(p.x-b.x,p.lane===b.lane?p.y-b.y:p.y+4+b.y)
}
export function canHit(lane,b){
  return b.lane===lane||b.y===-2
}
export function move(b){
  const d=b.progress
  b.x=Math.max(-1,d-6)
  b.y=Math.max(-2,3-d)
}
function spawn(r){
  const boss=r.wave%10===0&&r.spawn===1
  const hp=Math.ceil((25+4*r.wave+.5*r.wave*r.wave)*(boss?6:1))
  for(let lane=0;lane<2;lane++){
    const b={id:++r.serial,lane,hp,maxHp:hp,progress:0,boss,slow:0}
    move(b)
    r.bugs.push(b)
  }
  r.spawn--
  r.delay=Math.max(4,12-Math.floor(r.wave/3))
}
function shoot(p,u,room){
  if(--u.glow<=0)u.target=-1
  if(--u.cool>0||u.type===10)return
  if(u.type===6){
    u.cool=60
    p.gold+=4+u.star*2
    return
  }
  let target
  for(const b of room.bugs)
    if(canHit(Math.floor(u.cell/15),b)&&b.hp>0&&(!target||b.progress>target.progress)&&distance(u,b)<=3)target=b
  if(!target)return
  u.target=target.id
  u.glow=3
  u.cool=11-u.star
  if(u.type===1){
    target.slow=Math.max(target.slow,10+3*u.star)
    return
  }
  let aura=0
  for(const a of p.units)if(a.type===10&&distance(a,atCell(u))<=3)aura=Math.max(aura,a.star*.1)
  const n=p.merges[u.type]
  const multiplier=1+.03*Math.min(n,30)+.003*Math.max(0,n-30)
  const power=Math.round(13*Math.pow(1.55,u.star-1)*multiplier*(1+aura))
  if(u.type===2){
    for(const b of room.bugs)if(canHit(Math.floor(u.cell/15),b)&&Math.hypot(target.x-b.x,target.lane===b.lane?target.y-b.y:target.y+4+b.y)<=1.2)b.hp-=Math.round(power*.7)
  }else target.hp-=power
}
function tick(r){
  if(r.wait>0){
    if(--r.wait>0)return
    r.spawn=Math.min(24,5+Math.floor(r.wave/2))
  }
  if(r.spawn&&--r.delay<=0)spawn(r)
  for(const p of r.players)for(const u of p.units)shoot(p,u,r)
  for(let i=r.bugs.length-1;i>=0;i--){
    const b=r.bugs[i]
    if(b.hp<=0){
      r.players[b.lane].gold+=b.boss?30:4+Math.floor(r.wave/4)
    }else{
      b.progress+=(11/17)*Math.min(.24,.10+.0025*(r.wave-1))*(b.slow-- > 0 ? .55 : 1)*(b.boss?.75:1)
      if(b.progress<11){move(b);continue}
      r.hp=Math.max(0,r.hp-(b.boss?20:5))
    }
    r.bugs.splice(i,1)
  }
  if(!r.hp){r.state='ended';return}
  if(!r.spawn&&!r.bugs.length){
    r.cleared=r.wave++
    r.delay=0
    r.wait=40
    for(const p of r.players)p.gold+=12+r.cleared
  }
}
function act(r,p,seat,body,random){
  const {seq,op,from,to}=body
  check(r.state==='playing')
  if(seq===p.seq&&seq>0)return
  check(seq===p.seq+1)
  if(op==='summon'){
    check(p.gold>=p.cost)
    const empty=[]
    for(let cell=seat*15;cell<(seat+1)*15;cell++)
      if(!p.units.some(u=>u.cell===cell))empty.push(cell)
    check(empty.length>0)
    const chosen=r.training&&seat===0&&Number.isInteger(from)&&from>=0&&from<p.deck.length
    const type=p.deck[chosen?from:Math.floor(random()*p.deck.length)]
    const cell=empty[Math.floor(random()*empty.length)]
    p.units.push({type,star:1,cell,target:-1,cool:0,glow:0})
    p.gold-=p.cost
    p.cost+=2
  }else if(op==='move'){
    const src=p.units.find(u=>u.cell===from)
    check(src&&available(to,seat)&&!p.units.some(u=>u.cell===to))
    src.cell=to
  }else if(op==='merge'){
    const src=p.units.find(u=>u.cell===from)
    const dest=p.units.find(u=>u.cell===to)
    check(src&&dest&&src!==dest&&dest.type===src.type&&dest.star===src.star&&dest.star<7)
    dest.star++
    p.merges[dest.type]++
    p.units.splice(p.units.indexOf(src),1)
  }else check(false,422)
  p.seq=seq
}
export function createCoop({now=Date.now,random=Math.random}={}){
  const rooms=new Map(),membership=new Map()
  return (playerId,name,deck,body)=>{
    check(playerId!=null&&body&&typeof body.op==='string',422)
    const time=now(),op=body.op
    for(const [key,room] of rooms)if(time-room.seen>600000){
      rooms.delete(key)
      for(const p of room.players)if(membership.get(p.id)===key)membership.delete(p.id)
    }
    const active=rooms.get(membership.get(playerId))
    let r=rooms.get(String(body.code||membership.get(playerId)))
    if(op==='create'){
      if(active&&active.state!=='ended')r=active
      else{
        check(rooms.size<256,429)
        let code
        do code=String(randomInt(100000,1000000));while(rooms.has(code))
        r={code,players:[participant(playerId,name,deck)],state:'waiting',wave:1,cleared:0,
          hp:100,bugs:[],serial:0,spawn:0,delay:0,wait:100,seen:time,last:time}
        if(body.training===true){
          r.training=true
          r.players[0].gold=6000
          r.wait=3600
        }
        rooms.set(code,r)
        membership.set(playerId,code)
      }
    }
    check(r,404)
    let seat=r.players.findIndex(p=>p.id===playerId)
    if(op==='join'&&seat<0){
      check((!active||active.state==='ended')&&r.state==='waiting')
      r.players.push(participant(playerId,name,deck))
      seat=1
      membership.set(playerId,r.code)
      r.state='playing'
      r.last=time
    }
    check(seat>=0,403)
    r.seen=time
    if(r.state==='playing'){
      const count=Math.min(600,Math.floor((time-r.last)/100))
      for(let i=0;i<count&&r.state==='playing';i++)tick(r)
      r.last+=Math.max(0,count)*100
    }
    const p=r.players[seat]
    if(op==='leave'){
      r.state='ended'
      p.left=true
      if(membership.get(playerId)===r.code)membership.delete(playerId)
    }else if(!['create','join','poll'].includes(op))act(r,p,seat,body,random)
    return {code:r.code,seat,state:p.left?'left':r.state,wave:r.wave,cleared:r.cleared,
      hp:r.hp,maxHp:100,seconds:r.wait/10,reward:Math.floor(r.cleared/5),rev:0,diamonds:0,
      players:r.players.map(({id,left,units,merges,deck,...data})=>({...data,merges:[...merges],deck:[...deck],
        units:units.map(({cool,glow,...u})=>u)})),bugs:r.bugs.map(({slow,progress,...b})=>b)}
  }
}

export function planBot(snapshot){
  if(snapshot.state!=='playing')return null
  const {code,seat,players}=snapshot,p=players[seat],seq=p.seq+1
  const act=(op,from=-1,to=-1)=>({op,from,to,seq,code})
  // Consolidate equal pairs first.
  for(const dest of p.units){
    if(dest.star>=7)continue
    const src=p.units.find(u=>u!==dest&&u.star===dest.star&&u.type===dest.type)
    if(src)return act('merge',src.cell,dest.cell)
  }
  return p.units.length<15&&p.gold>=p.cost?act('summon'):null
}

export function roomService(){
  const execute=createCoop(), bots=new Map()
  return (id,body)=>{
    const {op,deck,code}=body
    check(['create','join','practice','poll','summon','move','merge','leave'].includes(op),422)
    check(!code||typeof code==='string'&&/^\d{6}$/.test(code),422)
    if(op==='join')check(!!code,422)
    const practice=op==='practice'
    const action={...body,op:practice?'create':op,training:practice&&body.training===true}
    const name='Oyunçu '+id.slice(0,4)
    const now=Date.now()
    for(const [key,b] of bots)if(now-b.last>600000)bots.delete(key)
    let s=execute(id,name,deck,action)
    if(practice&&s.state==='waiting'){
      const bot='bot-'+s.code
      execute(bot,'Bağban',[0,1,2,6,10],{op:'join',code:s.code})
      bots.set(s.code,{bot,last:now})
      s=execute(id,name,deck,{op:'poll',code:s.code})
    }
    const b=bots.get(s.code)
    if(s.state==='ended'||s.state==='left')bots.delete(s.code)
    else if(b&&now-b.last>=650){
      b.last=now
      const act=planBot(execute(b.bot,'Bağban',[],{op:'poll',code:s.code}))
      if(act)execute(b.bot,'Bağban',[],act)
      s=execute(id,name,deck,{op:'poll',code:s.code})
    }
    return s
  }
}
