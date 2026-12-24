import {readFile,writeFile,readdir,unlink,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../server/',import.meta.url))
const file=root+'public/Build/Island.data.gz', dir=root+'webdata/'
const digest=b=>createHash('sha256').update(b).digest('hex')+'  Island.data.gz\n'
await mkdir(dir,{recursive:true})
const parts=(await readdir(dir)).filter(n=>/^part-\d{3}$/.test(n)).sort()
if(process.argv[2]==='pack'){
 const data=await readFile(file)
 assert(data[0]===31&&data[1]===139)
 const size=40*1024*1024
 let n=0
 for(let i=0;i<data.length;i+=size)await writeFile(dir+'part-'+String(n++).padStart(3,'0'),data.subarray(i,i+size))
 for(const old of parts)if(Number(old.slice(5))>=n)await unlink(dir+old)
 await writeFile(dir+'checksum',digest(data))
}else if(process.argv[2]==='unpack'){
 const data=Buffer.concat(await Promise.all(parts.map(p=>readFile(dir+p))))
 assert.equal(digest(data).trim(),(await readFile(dir+'checksum','utf8')).trim())
 await mkdir(root+'public/Build',{recursive:true})
 await writeFile(file,data)
}else throw Error('Use pack or unpack')
