import {createHash} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

// Content-defined boundaries resynchronize after inserts in Unity's data archive.
export function* split(data){
 const gear=new Uint32Array(256)
 let seed=1234567
 for(let i=0;i<256;i++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;gear[i]=seed}
 let start=0,h=0
 for(let i=0;i<data.length;i++){
  h=((h<<1)+gear[data[i]])>>>0
  const size=i+1-start
  if(size>=4194304||(size>=524288&&(h&1048575)===0)){
   yield data.subarray(start,i+1)
   start=i+1;h=0
  }
 }
 if(start<data.length)yield data.subarray(start)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const folder=resolve(process.argv[2]||'server/public/Build')
 const data=gunzipSync(await readFile(folder+'/Island.data.gz'))
 await mkdir(folder+'/parts',{recursive:true})
 const parts=[]
 for(const raw of split(data)){
  const hash=createHash('sha256').update(raw).digest('hex')
  const packed=gzipSync(raw,{level:1})
  await writeFile(folder+'/parts/'+hash+'.gz',packed)
  parts.push({hash,bytes:raw.length,transfer:packed.length})
 }
 await writeFile(folder+'/packages.json',JSON.stringify({version:1,parts}))
 console.log(parts.length,'packages')
}
