import {readFileSync} from 'node:fs'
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
  await db.query("INSERT INTO lechek.screen_events(slot,event) VALUES(nextval('lechek.screen_counter') % 2000,$1) ON CONFLICT(slot) DO UPDATE SET event=excluded.event,created=now()",[event])
  return report?{ok:true}:event.result
}
