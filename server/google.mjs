import {createRemoteJWKSet,jwtVerify} from 'jose'
import {randomBytes,createHash} from 'node:crypto'

// Public OAuth audience for Lechek Web. No client secret is used for ID tokens.
const audience='1000422476975-7omp8bv0avksfr83fmhpgem4edgtnp1e.apps.googleusercontent.com'
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'),{timeoutDuration:4500})
const fail=status=>{throw Object.assign(Error(),{status})}
const fingerprint=(nonce,session)=>createHash('sha256').update(nonce+':'+session).digest('hex')

export async function challenge(pool,session=''){
  const nonce=randomBytes(32).toString('hex')
  await pool.query('DELETE FROM lechek.google_challenges WHERE expires<=now()')
  await pool.query("INSERT INTO lechek.google_challenges(hash,expires) VALUES ($1,now()+interval '5 minutes')",
    [fingerprint(nonce,session)])
  return {nonce,clientId:audience}
}

// Only a fresh phone sign-in can issue a code. No device session changes here.
const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export async function issueCode(db,proof){
  await redeem(db,proof)
  const code=Array.from(randomBytes(12),n=>alphabet[n&31]).join('')
  await db.query('DELETE FROM lechek.google_codes WHERE expires<=now()')
  await db.query(`INSERT INTO lechek.google_codes(hash,subject,expires)
    VALUES($1,$2,now()+interval '3 minutes')
    ON CONFLICT(subject) DO UPDATE SET hash=excluded.hash,expires=excluded.expires`,
    [fingerprint(code,'phone'),proof.subject])
  return {code,seconds:180}
}

// Exchange once. Bind the short-lived proof to login or to the current linking session.
export async function exchangeCode(pool,code,session){
  if(typeof code!=='string'||!/^[2-9A-HJ-NP-Z]{12}$/.test(code))fail(400)
  const nonce=randomBytes(32).toString('hex')
  const q=await pool.query(`WITH used AS (
    DELETE FROM lechek.google_codes WHERE hash=$1 AND expires>now() RETURNING subject
  ) INSERT INTO lechek.google_challenges(hash,expires,approved_sub)
    SELECT $2,now()+interval '3 minutes',subject FROM used`,
    [fingerprint(code,'phone'),fingerprint(nonce,session)])
  if(!q.rowCount)fail(401)
  return {nonce,approved:true}
}

export async function identity(pool,body,session=''){
  if(typeof body.nonce!=='string'||!/^[a-f0-9]{64}$/.test(body.nonce))fail(400)
  const key=fingerprint(body.nonce,session)
  const valid=await pool.query('SELECT approved_sub FROM lechek.google_challenges WHERE hash=$1 AND expires>now()',[key])
  if(!valid.rowCount)fail(401)
  if(valid.rows[0].approved_sub)return {key,subject:valid.rows[0].approved_sub}
  if(typeof body.idToken!=='string'||body.idToken.length>8192)fail(400)
  let claims
  try{
    const result=await jwtVerify(body.idToken,keys,{
      issuer:['https://accounts.google.com','accounts.google.com'],audience,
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
