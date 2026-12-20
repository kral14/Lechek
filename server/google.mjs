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

export async function identity(pool,body,session=''){
  if(typeof body.idToken!=='string'||body.idToken.length>8192||typeof body.nonce!=='string'||!/^[a-f0-9]{64}$/.test(body.nonce))fail(400)
  const key=fingerprint(body.nonce,session)
  const valid=await pool.query('SELECT 1 FROM lechek.google_challenges WHERE hash=$1 AND expires>now()',[key])
  if(!valid.rowCount)fail(401)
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
