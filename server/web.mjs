import {stat} from 'node:fs/promises'
import {createReadStream} from 'node:fs'
import {createHash} from 'node:crypto'
import {pipeline} from 'node:stream/promises'
const mime={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',svg:'image/svg+xml',
 webmanifest:'application/manifest+json',png:'image/png',wasm:'application/wasm',data:'application/octet-stream',mp4:'video/mp4'}
const files=new Set(['index.html','play.html','manifest.webmanifest','icon.svg','icon-180.png','icon-192.png','icon-512.png','GoogleG.png',
 'island.png','garden.css','landscape.css','landscape.js','lobby.js','session.js','Build/Island.loader.js','StreamingAssets/IceQueen.mp4'])
const gz=new Set(['Build/Island.data','Build/Island.wasm','Build/Island.framework.js'])
const tags=new Map()
async function digest(file){
 const h=createHash('sha256')
 for await(const chunk of createReadStream(file))h.update(chunk)
 return '"'+h.digest('hex')+'"'
}
export async function page(req,res,path){
 const name=path==='/'?'index.html':path.slice(1)
 const part=/^Build\/parts\/[a-f0-9]{64}$/.test(name)
 const compressed=part||gz.has(name)
 if(!compressed&&!files.has(name)&&name!=='Build/packages.json'&&name!=='packages.js')return res.writeHead(404).end()
 if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end()
 const file=new URL('./public/'+name+(compressed?'.gz':''),import.meta.url)
 const info=await stat(file).catch(()=>null)
 if(!info)return res.writeHead(404).end()
 const key=info.size+'-'+info.mtimeMs
 if(tags.get(name)?.key!==key)tags.set(name,{key,value:digest(file)})
 const etag=await tags.get(name).value
 res.setHeader('ETag',etag)
 res.setHeader('Cache-Control','no-cache')
 if(req.headers['if-none-match']===etag)return res.writeHead(304).end()
 res.setHeader('Content-Type',part?mime.data:name==='Build/packages.json'?'application/json':mime[name.split('.').pop()])
 if(compressed)res.setHeader('Content-Encoding','gzip')
 let start=0,end=info.size-1
 if(name.endsWith('.mp4')){
  res.setHeader('Accept-Ranges','bytes')
  const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
  if(m){
   start=+m[1];if(m[2])end=Math.min(end,+m[2])
   if(start>end)return res.writeHead(416,{'Content-Range':'bytes */'+info.size}).end()
   res.statusCode=206
   res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+info.size)
  }
 }
 res.setHeader('Content-Length',end-start+1)
 if(req.method==='HEAD')return res.end()
 await pipeline(createReadStream(file,{start,end}),res).catch(()=>res.destroy())
}
