import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import sharp from 'sharp'
const profiles=JSON.parse(readFileSync(new URL('./config/Screens.json',import.meta.url),'utf8'))
const invalid=()=>{throw Object.assign(Error(),{status:422})}
const fields=['left','right','top','bottom','dpi','gesture','android','width','height']
const measured=['boardLeft','boardRight','boardTop','boardBottom','headerBottom','pickerTop','dockGap','cellWidth','cellHeight']
export function screenInfo(body,report=false){
  if(typeof body.model!=='string'||!body.model.trim()||body.model.length>96||/[\x00-\x1f]/.test(body.model))invalid()
  if(typeof body.version!=='string'||!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(body.version))invalid()
  const data={model:body.model.trim(),version:body.version}
  for(const key of report?[...fields,...measured]:fields){
    const n=body[key]
    if(!Number.isInteger(n)||n<0||n>16384)invalid()
    data[key]=n
  }
  const {model,width,height,left,right,top,bottom}=data
  if(width<=height||height<240||left+right>=width||top+bottom>=height)invalid()
  const ratio=width/height
  const exact=profiles.find(p=>p.models.some(name=>model.toUpperCase()===name||model.toUpperCase().endsWith(' '+name))&&Math.abs(p.aspect-ratio)<.15)
  const preset=exact??profiles.filter(p=>!p.models.length).sort((a,b)=>Math.abs(a.aspect-ratio)-Math.abs(b.aspect-ratio))[0]
  const {models,aspect,...settings}=preset
  const result={...settings,exact:!!exact}
  const issues=[]
  if(report){
    if(typeof body.applied!=='string'||!/^[a-z0-9-]{1,32}$/.test(body.applied)||!Number.isInteger(body.revision))invalid()
    data.applied=body.applied
    data.revision=body.revision
    if(body.applied!==preset.id||body.revision!==preset.revision)issues.push('stale-profile')
    const upper=data.boardTop-data.headerBottom,lower=data.pickerTop-data.boardBottom
    if(upper<0)issues.push('header-overlap')
    if(lower<0)issues.push('picker-overlap')
    if(data.boardLeft<left||data.boardRight>width-right)issues.push('side-overlap')
    if(data.dockGap<Math.max(bottom,data.gesture))issues.push('gesture-overlap')
    if(data.dockGap-Math.max(bottom,data.gesture)>height*.045)issues.push('bottom-gap')
    if(Math.abs(upper-lower)>height*.065)issues.push('row-spacing')
    if(!data.cellWidth||!data.cellHeight)issues.push('cell-size')
  }
  return {data,result,issues,phase:report?'layout':'boot'}
}
export async function screenEvent(db,body,report){
  const event=screenInfo(body,report)
  const cached=!report&&body.applied===event.result.id&&body.revision===event.result.revision
  if(!report)event.delivery=cached?'cached':'download'
  await db.query("INSERT INTO lechek.screen_events(slot,event) VALUES(nextval('lechek.screen_counter') % 2000,$1) ON CONFLICT(slot) DO UPDATE SET event=excluded.event,created=now()",[event])
  return report?{ok:true}:cached?null:event.result
}

// Images have their own bounded history. Normal layout reports never contain image data.
const fresh="created > now() - interval '7 days'"
export const purgeCaptures=db=>db.query('DELETE FROM lechek.battle_captures WHERE NOT ('+fresh+')')
export async function screenHistory(db){
  return (await db.query(`SELECT created,event,NULL::uuid AS image FROM lechek.screen_events
    UNION ALL SELECT created,event,id FROM lechek.battle_captures WHERE ${fresh}
    ORDER BY created DESC LIMIT 200`)).rows
}
export async function readCapture(db,id){
  const {rows}=await db.query('SELECT jpeg FROM lechek.battle_captures WHERE id=$1 AND '+fresh,[id])
  return rows[0]?.jpeg
}
let decoding=0
export async function storeCapture(db,body){
  const {consent,scene,zoom,bugs,quality,jpeg}=body
  if(consent!==true||!['battle','selection','crowd','zoom'].includes(scene)||
    !Number.isInteger(zoom)||zoom<100||zoom>236||!Number.isInteger(bugs)||bugs<0||bugs>5000||
    ![0,1,2].includes(quality)||typeof jpeg!=='string'||jpeg.length>524288||!jpeg.startsWith('/9j/'))invalid()
  const event=screenInfo(body,true)
  const input=Buffer.from(jpeg,'base64')
  if(input.toString('base64')!==jpeg||input.readUInt16BE(input.length-2)!==0xffd9)invalid()
  if(decoding>=2)throw Object.assign(Error(),{status:429})
  let output
  ++decoding
  try{
    const image=sharp(input,{limitInputPixels:1440*1440,failOn:'warning'})
    const {format,width,height}=await image.metadata()
    const w=Math.min(body.width,1440)
    if(format!=='jpeg'||width!==w||Math.abs(height-w*body.height/body.width)>1)invalid()
    // Re-encode to discard all metadata and reject malformed or oversized frames.
    output=await image.jpeg({quality:85}).toBuffer()
    if(output.length>393216)invalid()
  }catch{invalid()}finally{--decoding}
  event.phase='capture'
  Object.assign(event.data,{scene,zoom,bugs,quality})
  // Zoom intentionally crops the board. Its edges do not diagnose the unzoomed layout.
  if(zoom>100)event.issues=event.issues.filter(s=>!['row-spacing','side-overlap','header-overlap','picker-overlap'].includes(s))
  await db.query(`INSERT INTO lechek.battle_captures(slot,id,event,jpeg)
    VALUES(nextval('lechek.capture_counter') % 200,$1,$2,$3)
    ON CONFLICT(slot) DO UPDATE SET id=excluded.id,event=excluded.event,jpeg=excluded.jpeg,created=now()`,
    [randomUUID(),event,output])
  return {ok:true}
}
