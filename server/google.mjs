import {createRemoteJWKSet,jwtVerify} from 'jose'
import {randomBytes,createHash} from 'node:crypto'

// Public OAuth audience for Lechek Web. No client secret is used for ID tokens.
const audience='1000422476975-7omp8bv0avksfr83fmhpgem4edgtnp1e.apps.googleusercontent.com'
const desktopId='1000422476975-gkgkf0b6lde8qkl1o2o9tetq63s5jgf7.apps.googleusercontent.com'
const desktopSecret=process.env.GOOGLE_DESKTOP_CLIENT_SECRET?.trim()
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'),{timeoutDuration:4500})
const fail=status=>{throw Object.assign(Error(),{status})}
const fingerprint=(nonce,session)=>createHash('sha256').update(nonce+':'+session).digest('hex')

// Bind each challenge to both its OAuth audience and the session used for linking.
const challengeKey=(nonce,session,desktop)=>fingerprint(nonce,desktop?'desktop:'+session:session)
export async function challenge(pool,session='',desktop=false){
  const nonce=randomBytes(32).toString('hex')
  await pool.query('DELETE FROM lechek.google_challenges WHERE expires<=now()')
  await pool.query("INSERT INTO lechek.google_challenges(hash,expires) VALUES ($1,now()+interval '5 minutes')",
    [challengeKey(nonce,session,desktop)])
  return {nonce,clientId:desktop?desktopId:audience,...(desktop?{serverExchange:!!desktopSecret}:{})}
}

async function validateChallenge(pool,body,session){
  if(typeof body.nonce!=='string'||!/^[a-f0-9]{64}$/.test(body.nonce))fail(400)
  const key=challengeKey(body.nonce,session,body.desktop===true)
  const valid=await pool.query('SELECT 1 FROM lechek.google_challenges WHERE hash=$1 AND expires>now()',[key])
  if(!valid.rowCount)fail(401)
  return key
}

// The desktop callback never carries a player session. Exchange only a PKCE code
// for this installed client and a loopback URL, with no client-provided host.
export async function desktopExchange(pool,body,session){
  if(body.desktop!==true||!Number.isInteger(body.port)||body.port<1024||body.port>65535||
    typeof body.verifier!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(body.verifier)||
    typeof body.code!=='string'||body.code.length<1||body.code.length>4096)fail(400)
  await validateChallenge(pool,body,session)
  if(!desktopSecret)fail(503)
  let response,data
  try{
    response=await fetch('https://oauth2.googleapis.com/token',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      body:new URLSearchParams({client_id:desktopId,client_secret:desktopSecret,code:body.code,
        redirect_uri:'http://127.0.0.1:'+body.port+'/',code_verifier:body.verifier,grant_type:'authorization_code'})
    })
    data=await response.json()
  }catch{fail(503)}
  if(!response.ok)fail(data?.error==='invalid_grant'?401:503)
  const idToken=data?.id_token
  await identity(pool,{nonce:body.nonce,desktop:true,idToken},session)
  return {idToken}
}

export async function identity(pool,body,session=''){
  const key=await validateChallenge(pool,body,session)
  if(typeof body.idToken!=='string'||body.idToken.length>8192)fail(400)
  let claims
  try{
    const result=await jwtVerify(body.idToken,keys,{
      issuer:['https://accounts.google.com','accounts.google.com'],audience:body.desktop===true?desktopId:audience,
      algorithms:['RS256'],requiredClaims:['sub','iat','exp','nonce'],maxTokenAge:'5m',clockTolerance:5
    })
    claims=result.payload
  }catch(e){
    if(!e.code?.startsWith('ERR_')||['ERR_JWKS_TIMEOUT','ERR_JOSE_GENERIC'].includes(e.code))fail(503)
    fail(401)
  }
  if(claims.nonce!==body.nonce||typeof claims.sub!=='string'||!claims.sub||claims.sub.length>255)fail(401)
  return {key,subject:claims.sub}
}

export async function redeem(db,proof){
  const used=await db.query('DELETE FROM lechek.google_challenges WHERE hash=$1 AND expires>now()',[proof.key])
  if(!used.rowCount)fail(401)
}
