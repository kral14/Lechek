async function gardenPackages(note,bar){
 note.textContent='Paketlər yoxlanılır…'
 if(!window.crypto?.subtle)return '/Build/Island.data'
 const res=await fetch('/Build/packages.json',{cache:'no-store'})
 if(!res.ok)throw Error('Manifest '+res.status)
 const {version,parts}=await res.json()
 if(version!==1||!parts?.length||parts.some(p=>!/^[a-f0-9]{64}$/.test(p.hash)||!(p.bytes>0&&p.bytes<=4194304)))throw Error('Manifest')
 let store
 try{store=await caches.open('lechek-parts-v1')}catch{}
 const urls=parts.map(p=>location.origin+'/Build/parts/'+p.hash)
 const keys=await store?.keys().catch(()=>[])||[]
 const saved=new Set(keys.map(k=>k.url))
 let total=parts.reduce((n,p,i)=>n+(saved.has(urls[i])?0:p.transfer),0)
 const chunks=[],mb=n=>(n/1e6).toFixed(1)
 let next=0,done=0,loaded=0
 const display=()=>{bar.value=done/parts.length;note.textContent=total?'Paketlər endirilir · '+mb(loaded)+' / '+mb(total)+' MB':'Paketlər yoxlanılır · '+done+' / '+parts.length}
 async function checked(r,p){
  if(!r?.ok)return
  const bytes=await r.arrayBuffer()
  if(bytes.byteLength!==p.bytes)return
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  if(hash===p.hash)return new Blob([bytes])
 }
 async function worker(){
  while(next<parts.length){
   const i=next++,p=parts[i],url=urls[i]
   let chunk
   if(saved.has(url)){
    try{chunk=await checked(await store.match(url),p)}catch{}
    if(!chunk)total+=p.transfer
   }
   if(!chunk){
    for(let attempt=0;attempt<3&&!chunk;attempt++){
     try{chunk=await checked(await fetch(url,{cache:'no-store'}),p)}catch{}
    }
    if(!chunk)throw Error('Package '+i)
    loaded+=p.transfer
    try{await store?.put(url,new Response(chunk))}catch{}
   }
   chunks[i]=chunk;done++;display()
  }
 }
 display()
 await Promise.all([worker(),worker(),worker()])
 const keep=new Set(urls)
 for(const key of keys)if(!keep.has(key.url))await store.delete(key).catch(()=>{})
 note.textContent='Bağ hazırlanır…'
 return URL.createObjectURL(new Blob(chunks,{type:'application/octet-stream'}))
}
