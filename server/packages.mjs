import {createHash} from 'node:crypto'
import {gzipSync,createGunzip} from 'node:zlib'
import {createReadStream} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

// Content-defined boundaries resynchronize after inserts in Unity's data archive.
async function* split(stream){
 const gear=new Uint32Array(256)
 let seed=1234567
 for(let i=0;i<256;i++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;gear[i]=seed}
 const part=Buffer.allocUnsafe(4194304)
 let size=0,h=0
 for await(const data of stream){
  for(let i=0;i<data.length;i++){
   part[size++]=data[i]
   h=((h<<1)+gear[data[i]])>>>0
   if(size===part.length||(size>=524288&&(h&1048575)===0)){
    yield part.subarray(0,size)
    size=0;h=0
   }
  }
 }
 if(size)yield part.subarray(0,size)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const folder=resolve(process.argv[2]||'server/public/Build')
 const file=createReadStream(folder+'/Island.data.gz')
 const data=createGunzip()
 file.on('error',err=>data.destroy(err)).pipe(data)
 await mkdir(folder+'/parts',{recursive:true})
 const parts=[]
 for await(const raw of split(data)){
  const hash=createHash('sha256').update(raw).digest('hex')
  const packed=gzipSync(raw,{level:1})
  await writeFile(folder+'/parts/'+hash+'.gz',packed)
  parts.push({hash,bytes:raw.length,transfer:packed.length})
 }
 await writeFile(folder+'/packages.json',JSON.stringify({version:1,parts}))
 console.log(parts.length,'packages, peak RSS',Math.ceil(process.resourceUsage().maxRSS/1024),'MiB')
}
