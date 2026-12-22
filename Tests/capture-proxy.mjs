// Run against the deployed HTTPS proxy without a player session or any images.
import assert from 'node:assert/strict'
const base = new URL(process.argv[2])
assert.equal(base.protocol,'https:')
for (const [route,bytes,status] of [
  ['capture',185000,401],
  ['capture',530432,401],
  ['capture',530433,413],
  ['report',49153,413],
]) {
  const response = await fetch(new URL('/api/screen/'+route,base),{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'Content-Type':'application/json','X-Lechek':'native'},
    body:'{}'.padEnd(bytes),
  })
  await response.text()
  assert.equal(response.status,status,route+' '+bytes+' bytes')
  if(status===401)assert.match(response.headers.get('content-type'),/^application\/json/)
}
console.log('Capture proxy limits passed')
