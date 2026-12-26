import {screenEvent,screenHistory,readCapture,storeCapture,purgeCaptures} from './screens.mjs'
import {createServer} from 'node:http'
import {roomService} from './coop.mjs'
const match=roomService()
import {pathToFileURL} from 'node:url'
import {pool,transaction,setup,addAchievements} from './database.mjs'
import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {initial,advance,chestAction,claimDaily,changeEnergy,upgradeLab,normalizeProfile,changeCast,buyFlower,resetUpgrades} from './game.mjs'

import {authorizeBalance,readBalance,balanceEditor} from './balance.mjs'
import {challenge,identity,redeem,desktopExchange} from './google.mjs'
import {adminMail,playerMail} from './mail.mjs'

const secure=process.env.COOKIE_SECURE!=='false'
const rememberSeconds=180*24*60*60
const hash=t=>createHash('sha256').update(t).digest('hex')
const derive=(key,salt)=>promisify(scrypt)(key,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024})
const fail=status=>{throw Object.assign(Error(),{status})}
async function rejectSession(db,id,res){
  const previous=await db.query('SELECT 1 FROM lechek.replaced_sessions WHERE hash=$1 AND expires>now()',[id])
  if(previous.rowCount)res.setHeader('X-Lechek-Session','replaced')
  fail(401)
}
function json(res,result,status=200){
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
  res.end(JSON.stringify(result))
}
function cookie(res,token){
  res.setHeader('Set-Cookie','garden='+token+'; Max-Age='+(token?rememberSeconds:0)
    +'; Path=/api; HttpOnly; SameSite=Strict'+(secure?'; Secure':''))
}
const attempts=new Map()
let running=0
setInterval(()=>{for(const [key,v] of attempts)if(v.until<Date.now())attempts.delete(key)},60000).unref()
function limit(key,max){
  let entry=attempts.get(key)
  if(!entry||entry.until<=Date.now())attempts.set(key,entry={count:0,until:Date.now()+60000})
  if(++entry.count>max)fail(429)
}
async function verifyPassword(key,existing){
  if(typeof key!=='string'||key.length<8||key.length>128)fail(400)
  if(running>=3)fail(429)
  ++running
  try{
    const salt=existing?.salt||randomBytes(16).toString('hex')
    const digest=await derive(key,salt)
    if(existing&&!timingSafeEqual(digest,Buffer.from(existing.digest,'hex')))fail(401)
    return [salt,digest.toString('hex')]
  }finally{--running}
}
async function openSession(db,player,token,native){
  const retryKey=native?randomBytes(32).toString('hex'):null
  // Serialize all sign-ins with other logins and in-flight saves.
  await db.query(`INSERT INTO lechek.sessions(hash,player,expires,retry_hash)
    VALUES ($1,$2,now()+$3*interval '1 second',$4)
    ON CONFLICT(player) DO UPDATE SET hash=excluded.hash,expires=excluded.expires,retry_hash=excluded.retry_hash`,
    [hash(token),player,rememberSeconds,retryKey&&hash(retryKey)])
  const {rows:[user]}=await db.query('SELECT name,profile,google_sub FROM lechek.players WHERE id=$1',[player])
  return {retryKey,name:user.name,serverTime:Math.floor(Date.now()/1000),profile:normalizeProfile(user.profile),googleLinked:!!user.google_sub,iceLance:true,swarm:true}
}
async function auth(req,res,body,register){
  const name=String(body.name||'').trim().toLowerCase()
  if(!/^[a-z0-9_]{3,24}$/.test(name))fail(400)
  limit('ip:'+req.socket.remoteAddress,45);limit('user:'+name,10)
  const existing=register?null:(await pool.query('SELECT id,salt,digest FROM lechek.players WHERE name=$1',[name])).rows[0]
  const [salt,digest]=await verifyPassword(body.password,existing)
  if(!register&&!existing)fail(401)
  const token=randomBytes(32).toString('hex')
  const result=await transaction(async db=>{
    let player=existing?.id
    if(register){
      const q=await db.query('INSERT INTO lechek.players(name,salt,digest,profile) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
        [name,salt,digest,initial()])
      if(!q.rowCount)fail(409)
      player=q.rows[0].id
    }
    return openSession(db,player,token,req.headers['x-lechek']==='native')
  })
  const native=req.headers['x-lechek']==='native'
  if(!native)cookie(res,token)
  json(res,{...result,...(native?{token}:{})})
}
async function google(req,res,path,body){
  limit('google:'+req.socket.remoteAddress,60)
  const native=req.headers['x-lechek']==='native'
  const exchange=path==='/api/google/desktop'
  if((exchange||body.desktop===true)&&!native)fail(403)
  const link=path==='/api/google/link'||((path==='/api/google/challenge'||exchange)&&body.link===true)
  let id='',owner
  if(link){
    const token=native?req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]:
      req.headers.cookie?.match(/(?:^|;\s*)garden=([a-f0-9]{64})(?:;|$)/)?.[1]
    if(!token)fail(401)
    id=hash(token)
    owner=(await pool.query(`SELECT p.id,p.salt,p.digest FROM lechek.sessions s JOIN lechek.players p ON p.id=s.player
      WHERE s.hash=$1 AND s.expires>now()`,[id])).rows[0]
    if(!owner)return rejectSession(pool,id,res)
  }
  if(path==='/api/google/challenge'){
    if(body.code!==undefined||body.issue===true)fail(400)
    return json(res,await challenge(pool,id,body.desktop===true))
  }
  if(exchange)return json(res,await desktopExchange(pool,body,id))
  const proof=await identity(pool,body,id)
  if(link){
    limit('link:'+owner.id,8)
    await verifyPassword(body.password,owner)
    try{
      await transaction(async db=>{
        await redeem(db,proof)
        const live=await db.query('SELECT 1 FROM lechek.sessions WHERE hash=$1 AND player=$2 AND expires>now() FOR UPDATE',[id,owner.id])
        if(!live.rowCount)return rejectSession(db,id,res)
        const q=await db.query('UPDATE lechek.players SET google_sub=$1 WHERE id=$2 AND google_sub IS NULL',[proof.subject,owner.id])
        if(!q.rowCount)fail(409)
      })
    }catch(e){if(e.code==='23505')fail(409);throw e}
    return json(res,{googleLinked:true})
  }
  const token=randomBytes(32).toString('hex')
  const result=await transaction(async db=>{
    const known=(await db.query('SELECT id FROM lechek.players WHERE google_sub=$1',[proof.subject])).rows[0]
    // A first login only opens the name picker. Keep this proof usable for registration.
    if(!known&&!body.name)return {needsName:true}
    await redeem(db,proof)
    let player=known?.id
    if(!player){
      const name=String(body.name).trim().toLowerCase()
      if(!/^[a-z0-9_]{3,24}$/.test(name))fail(400)
      // Google-only profiles have no password. Random bytes cannot be used as a login password.
      const q=await db.query(`INSERT INTO lechek.players(name,salt,digest,profile,google_sub)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`,
        [name,randomBytes(16).toString('hex'),randomBytes(64).toString('hex'),initial(),proof.subject])
      if(!q.rowCount)fail(409)
      player=q.rows[0].id
    }
    return openSession(db,player,token,req.headers['x-lechek']==='native')
  })
  if(result.needsName)return json(res,result)
  if(!native)cookie(res,token)
  return json(res,{...result,...(native?{token}:{})})
}
async function api(req,res,path){
  if(path==='/api/health'&&req.method==='GET'){
    await pool.query('SELECT 1 FROM lechek.players LIMIT 0')
    res.setHeader('X-Lechek-Skill-Lab','1')
    res.setHeader('X-Lechek-Lily','1')
    res.setHeader('X-Lechek-Rose','1')
    res.setHeader('X-Lechek-Energy','1')
    res.setHeader('X-Lechek-Swarm','1')
    res.setHeader('X-Lechek-Captures','1')
    res.setHeader('X-Lechek-Launch','1')
    res.setHeader('X-Lechek-Google','2')
    return json(res,{ok:true})
  }
  if(path==='/api/balance'&&req.method==='GET')return json(res,await readBalance(pool))
  if(path==='/api/admin/screens'&&req.method==='GET'){
    limit('screens-admin:'+req.socket.remoteAddress,30)
    authorizeBalance(req)
    return json(res,await screenHistory(pool))
  }
  const image=path.match(/^\/api\/admin\/screens\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/)
  if(image&&req.method==='GET'){
    limit('captures-admin:'+req.socket.remoteAddress,90)
    authorizeBalance(req)
    const jpeg=await readCapture(pool,image[1])
    if(!jpeg)fail(404)
    res.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':jpeg.length,'Cache-Control':'private, no-store'})
    return res.end(jpeg)
  }
  if(path==='/api/screen/capture'&&req.method==='POST'){
    if(req.headers['x-lechek']!=='native')fail(403)
    if(!/^application\/json\b/i.test(req.headers['content-type']||''))fail(415)
    if(Number(req.headers['content-length'])>530432)fail(413)
    const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
    if(!token)fail(401)
    limit('capture-ip:'+req.socket.remoteAddress,90)
    const live=await pool.query('SELECT player FROM lechek.sessions WHERE hash=$1 AND expires>now()',[hash(token)])
    if(!live.rowCount)fail(401)
    limit('capture-player:'+live.rows[0].player,12)
    const chunks=[]
    let size=0
    for await(const part of req){size+=part.length;if(size>530432)fail(413);chunks.push(part)}
    let data
    try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{fail(400)}
    if(!data||typeof data!=='object')fail(400)
    return json(res,await storeCapture(pool,data))
  }
  if(path==='/api/coop'){
    if(req.method!=='POST')fail(405)
    const id=req.headers['x-coop-player']
    if(!/^[a-f0-9]{32}$/.test(id||'')||!/^application\/json\b/i.test(req.headers['content-type']||''))fail(400)
    limit('coop:'+id,600)
    let size=0
    const parts=[]
    for await(const chunk of req){size+=chunk.length;if(size>2048)fail(413);parts.push(chunk)}
    let body
    try{body=JSON.parse(Buffer.concat(parts).toString())}catch{fail(400)}
    if(!body||typeof body.op!=='string')fail(400)
    if(['create','practice','join'].includes(body.op))limit('room:'+id,30)
    return json(res,match(id,body))
  }
  const editor=path==='/api/admin/balance'
  if(editor){
    limit('balance:'+req.socket.remoteAddress,60)
    authorizeBalance(req)
    if(req.method==='GET')return json(res,await balanceEditor(pool))
    if(req.method!=='POST')fail(405)
  }
  const admin=path==='/api/admin/players'||path==='/api/admin/mail'
  if(admin){
    limit('mail:'+req.socket.remoteAddress,120)
    if(req.method==='GET')return json(res,await adminMail(req,path,{}))
  }else if(!editor&&!['web','native'].includes(req.headers['x-lechek']))fail(403)
  let body={}
  if(req.method==='POST'){
    if(!/^application\/json\b/i.test(req.headers['content-type']||''))fail(415)
    const chunks=[]
    let size=0
    for await(const part of req){size+=part.length;if(size>49152)fail(413);chunks.push(part)}
    try{body=JSON.parse(Buffer.concat(chunks).toString())}catch{fail(400)}
    if(!body||typeof body!=='object')fail(400)
    if(path==='/api/screen/profile'||path==='/api/screen/report'){
      limit('screens:'+req.socket.remoteAddress,240)
      if(size>2048)fail(413)
      const result=await screenEvent(pool,body,path.endsWith('/report'))
      if(result===null){
        res.writeHead(204,{'Cache-Control':'no-store'})
        return res.end()
      }
      return json(res,result)
    }
    if(editor)return json(res,await transaction(db=>balanceEditor(db,body)))
    if(admin)return json(res,await adminMail(req,path,body))
    if(['/api/google/challenge','/api/google/desktop','/api/google/login','/api/google/link'].includes(path))return google(req,res,path,body)
    if(path==='/api/session/retry'){
      if(req.headers['x-lechek']!=='native')fail(403)
      limit('retry:'+req.socket.remoteAddress,30)
      if(!/^[a-f0-9]{64}$/.test(body.retryKey??'')||typeof body.retryKey!=='string')fail(401)
      const old=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
      if(!old)fail(401)
      const token=randomBytes(32).toString('hex')
      const result=await transaction(async db=>{
        const q=await db.query(`DELETE FROM lechek.replaced_sessions
          WHERE hash=$1 AND retry_hash=$2 AND expires>now() RETURNING player`,[hash(old),hash(body.retryKey)])
        if(!q.rowCount)fail(401)
        return openSession(db,q.rows[0].player,token,true)
      })
      return json(res,{...result,token})
    }
    if(path==='/api/register'||path==='/api/login')return auth(req,res,body,path==='/api/register')
    if(!['/api/chest','/api/daily','/api/energy','/api/save','/api/reset-upgrades','/api/flower','/api/cast','/api/lab','/api/logout','/api/mail/list','/api/mail/read','/api/mail/claim'].includes(path))fail(405)
  }else if(req.method!=='GET'||!['/api/me','/api/session','/api/achievements'].includes(path))fail(405)
  const native=req.headers['x-lechek']==='native'
  const token=native?req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]:
    req.headers.cookie?.match(/(?:^|;\s*)garden=([a-f0-9]{64})(?:;|$)/)?.[1]
  if(!token)fail(401)
  const id=hash(token)
  if(path==='/api/logout'){
    await transaction(async db=>{
      await db.query('DELETE FROM lechek.sessions WHERE hash=$1',[id])
      await db.query('DELETE FROM lechek.replaced_sessions WHERE hash=$1',[id])
    })
    if(!native)cookie(res,'')
    return json(res,{ok:true})
  }
  if(path==='/api/session'){
    const live=await pool.query('SELECT (SELECT count(*)::int FROM lechek.messages m WHERE m.player_id=s.player AND m.read_at IS NULL) AS unread FROM lechek.sessions s WHERE s.hash=$1 AND s.expires>now()',[id])
    if(!live.rowCount)return rejectSession(pool,id,res)
    return json(res,{ok:true,unread:live.rows[0].unread})
  }
  if(path==='/api/achievements'){
    const result=await pool.query(`SELECT coalesce(json_agg(json_build_object('id',a.medal,'earnedAt',a.earned_at)
      ORDER BY a.medal) FILTER (WHERE a.medal IS NOT NULL),'[]') AS achievements
      FROM lechek.sessions s LEFT JOIN lechek.achievements a ON a.player=s.player
      WHERE s.hash=$1 AND s.expires>now() GROUP BY s.player`,[id])
    if(!result.rowCount)fail(401)
    return json(res,result.rows[0])
  }
  const result=await transaction(async db=>{
    // Keep the token valid under lock until the player's write commits.
    const session=await db.query('SELECT player FROM lechek.sessions WHERE hash=$1 AND expires>now() FOR UPDATE',[id])
    if(!session.rowCount)return rejectSession(db,id,res)
    const player=session.rows[0].player
    const {name,profile,google_sub}=(await db.query('SELECT name,profile,google_sub FROM lechek.players WHERE id=$1',[player])).rows[0]
    if(path.startsWith('/api/mail/'))return playerMail(db,player,path,body,profile)
    if(path==='/api/me'){
      const retryKey=native?randomBytes(32).toString('hex'):null
      await db.query("UPDATE lechek.sessions SET expires=now()+$2*interval '1 second',retry_hash=$3 WHERE hash=$1",[id,rememberSeconds,retryKey&&hash(retryKey)])
      return {retryKey,name,serverTime:Math.floor(Date.now()/1000),profile:normalizeProfile(profile),iceLance:true,swarm:true,googleLinked:!!google_sub}
    }
    const previous=profile.medals||0
    const update=path==='/api/chest'?chestAction:path==='/api/daily'?claimDaily:path==='/api/energy'?changeEnergy:path==='/api/reset-upgrades'?resetUpgrades:path==='/api/save'?advance:path==='/api/cast'?changeCast:path==='/api/flower'?buyFlower:upgradeLab
    let outcome
    const live=await readBalance(db)
    const revision=Number(req.headers['x-balance-revision']??0)
    if(!Number.isSafeInteger(revision)||revision<0||revision>live.revision)fail(422)
    // Saving gameplay must keep working during a publish. Purchases require the displayed prices.
    if(update!==advance&&update!==chestAction&&update!==claimDaily&&update!==resetUpgrades&&revision!==live.revision)fail(412)
    const played=update===advance&&revision!==live.revision?(await readBalance(db,revision)).settings:live.settings
    try{outcome=update(profile,body,live.settings,played.cost,played.count)}catch(e){fail(e.status||422)}
    const saved=await db.query(`UPDATE lechek.players SET profile=$1,changed=now()
      WHERE id=$2 AND (profile->>'rev')::int=$3`,[profile,player,body.rev])
    if(!saved.rowCount)fail(409)
    const added=profile.medals&~previous
    if(added)await addAchievements(db,player,added)
    return path==='/api/lab'?{name,...outcome}:{name,profile,swarm:true,serverTime:Math.floor(Date.now()/1000)}
  })
  if(path==='/api/me'&&!native)cookie(res,token)
  return json(res,result)
}

export async function start(page){
  const value=process.env.PORT??'8080'
  const port=Number(value)
  if(!/^\d{1,5}$/.test(value)||port<1||port>65535){
    throw Error('PORT must be an integer from 1 to 65535')
  }
  const server=createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Referrer-Policy','same-origin')
    try{
      const path=req.url.split('?')[0]
      if(!page&&path==='/'&&req.method==='GET')await api(req,res,'/api/health')
      else if(path.startsWith('/api/'))await api(req,res,path)
      else if(page)await page(req,res,path)
      else fail(404)
    }catch(e){
      if(!e.status)console.error('Service error',e.code||e.name)
      if(!res.headersSent)json(res,{error:e.status||503},e.status||503)
      else res.destroy()
    }
  })
  try{
    await setup()
    setInterval(()=>pool.query('DELETE FROM lechek.replaced_sessions WHERE expires<=now()')
      .catch(()=>console.error('Session cleanup failed')),86400000).unref()
    await purgeCaptures(pool)
    setInterval(()=>purgeCaptures(pool).catch(()=>console.error('Capture cleanup failed')),3600000).unref()
  }catch(e){console.error('Database setup failed',e.code||e.name);process.exit(1)}
  server.listen(port,'0.0.0.0',()=>console.log('Lechek API listening on '+port))
  process.on('SIGTERM',()=>server.close(()=>pool.end()))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await start((await import('./web.mjs')).page)
