import {readFileSync} from 'node:fs'
import {createHash, timingSafeEqual} from 'node:crypto'

const read=name=>JSON.parse(readFileSync(new URL('./config/'+name+'.json',import.meta.url),'utf8'))
export const flowers=read('Flowers'), tulips=read('Tulips')
const buds=['Lalə','Şeh','Boranı','Süsən','Kaktus','Nilufər','Günəbaxan','Qızılgül','Orxideya','Sarmaşıq','Pəri çiçəyi']
const bugs=['Xallı','Qaçağan','Zirehli','Uçan','Kraliça']
const levels=['Səviyyə 1','Səviyyə 2','Səviyyə 3']
const waves=Array.from({length:25},(_,i)=>'Dalğa '+(i+1))
const order=[0,1,0,2,4,1,3,2,0,4,3,1,2,3,4,0,2,3,1,4,2,3,1,2,4]
const fields=[]
export const defaults={}
function add(group,key,title,labels,values,min,max,decimal=false,choices=null){
  if(labels.length!==values.length)throw Error('Invalid balance field '+key)
  fields.push({group,key,title,labels,min,max,decimal,choices})
  defaults[key]=values
}
const plant='Çiçəklər',enemy='Böcəklər',wave='Dalğalar',shop='Mağaza',lab='Laboratoriya',prize='Mükafatlar'
add(plant,'cost','Əkin · qızıl',buds,[35,55,75,95,65,85,105,70,110,80,90],5,500)
add(plant,'damage','Baza zərəri',buds.slice(0,10),[14,15,42,29,18,50,50,28,32,17],1,999)
add(plant,'radius','Əhatə · xana',buds,[1.9,2.32,1.95,1.8,1.75,2.1,2,1.7,2.75,2.15,2.15],.5,6,true)
add(plant,'interval','Atış fasiləsi · ms',buds.slice(1,10),[1100,1900,1280,1180,1750,1600,980,1680,850],100,3000)
add(plant,'slowMs','Ləngimə · ms',['Şeh','Orxideya','Sarmaşıq'],[1960,1600,1450],100,3000)
add(plant,'fairy','Pəri bonusu · %',levels,[30,55,85],1,200)
for(const [key,title,min,max] of [
  ['tulipDelayMs','Lalə · fasilə (ms)',100,3000],['slowPercent','Ləngimə · %',1,95],
  ['pumpkinSplash','Boranı · sahə (%)',1,200],['irisChain','Süsən · zəncir (%)',1,200],
  ['cactusSecondary','Kaktus · əlavə hədəf (%)',1,200],['lilyAirBonus','Nilufər · uçanlara bonus (%)',1,300],
  ['sunflowerArmor','Günəbaxan · zireh (%)',1,400],['roseSplash','Qızılgül · sahə (%)',1,200]
])add(plant,key,title,levels,flowers[key],min,max)
add(plant,'powerScale','Zərər · bazanın faizi',levels.slice(1),[180,310],100,600)
add(plant,'rangeStep','Səviyyəyə görə məsafə',['Hər səviyyə · xana'],[.27],0,1,true)
add(plant,'extraHit','Əlavə hədəfə zərər · %',['Şeh','Orxideya'],[69,75],1,200)
add(plant,'armorHit','Zirehə zərər · %',['Boranı','Orxideya'],[125,145],1,400)
add(plant,'sunBonus','Günəbaxan · bonus (%)',['Zirehli və Kraliça'],[50],0,200)
add(plant,'bounce','Lalə · sıçrayış (%)',['Forma 2 · ikinci hədəf','Forma 3 · ikinci hədəf','Forma 3 · üçüncü hədəf'],[25,35,15],1,100)
add(enemy,'hp','Baza canı',bugs,[58,40,155,58,620],1,1800)
add(enemy,'speed','Sürət · xana/san',bugs,[1.2,2.05,.87,1.52,.68],.1,5,true)
add(enemy,'bounty','Məğlubiyyət · qızıl',bugs,[6,5,11,7,45],0,60)
add(wave,'order','Əsas düşmən',waves,order,0,4,false,bugs)
add(wave,'count','Böcək sayı',waves,order.map((t,i)=>15+i+(t===4?0:4)),1,48)
add(wave,'gold','Dalğa sonu · qızıl',waves,waves.map((_,i)=>22+i*2),0,500)
add(wave,'startGold','Başlanğıc qızılı',['Bütün adalar'],[160],5,2500)
add(shop,'flowerPrice','Çiçək · elmas',buds.slice(3),flowers.tiers.slice(3).map(t=>flowers.prices[t]),1,999)
for(const n of [2,3])add(shop,'level'+n,'Səviyyə '+n+' · elmas',buds,flowers.tiers.map(t=>flowers['level'+n][t]),1,999)
add(shop,'castPrice','Atış effekti · elmas',tulips.effects.slice(1,4).map(t=>t.name),tulips.effects.slice(1,4).map(t=>t.price),1,999)
for(const [i,key,unit,max] of [[0,'solar','%',100],[1,'pierce','%',100],[2,'freeze','ms',450],[3,'critical','%',400]]){
  const e=tulips.effects[i]
  add(lab,key,e.name+' · '+unit,['İlkin güc','Hər səviyyədə artım'],[e.power,e.step],1,max)
}
add(lab,'upgrade','Effekt · elmas',['2-ci səviyyə','3-cü səviyyə','4-cü səviyyə'],tulips.upgrades,1,999)
add(lab,'labPrice','Gücləndirmə',['Cəhd · mavi elmas','Forma 2 · qırmızı elmas','Forma 3 · yaşıl yaqut'],[1,3,2],1,99)
add(lab,'labBonus','Hər səviyyədə artım',['Zərər · %','Atış sürəti · %','Məsafə · 0,01 xana','Pəri bonusu · %'],[8,6,10,5],1,30)
add(lab,'chance','Uğur şansı · %',['Minimum','Hər səviyyədə azalma'],[10,10],0,100)
add(prize,'blue','Mavi elmas',['1 000 eyni növ böcək','100 eyni növ əkin','Ada qələbəsi'],[1,1,5],0,100)
add(prize,'red','Qırmızı elmas',['500 böcək','1 qələbə'],[1,1],0,100)
add(prize,'green','Yaşıl yaqut',['2 000 böcək','3 qələbə'],[1,1],0,100)

const fail=status=>{throw Object.assign(Error(),{status})}
export function validateBalance(s){
  if(!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).length!==fields.length)fail(422)
  for(const {key,labels,min,max,decimal} of fields){
    const a=s[key]
    if(!Array.isArray(a)||a.length!==labels.length||a.some(v=>!Number.isFinite(v)||v<min||v>max||
        (decimal?Math.round(v*100)/100!==v:!Number.isInteger(v))))fail(422)
  }
  if(s.powerScale[0]>s.powerScale[1]||s.bounce[0]>s.bounce[1]||s.bounce[2]>s.bounce[1])fail(422)
  if(s.critical[0]<100)fail(422)
  for(const key of ['solar','pierce','freeze','critical']){
    if(s[key][0]+3*s[key][1]>fields.find(f=>f.key===key).max)fail(422)
  }
  if(!s.chance[0]||s.startGold[0]<Math.max(...s.cost.slice(0,3)))fail(422)
  if(s.order.some((kind,i)=>kind===4&&s.count[i]<(i>=14?10:4)))fail(422)
  for(const key of ['slowPercent','fairy','pumpkinSplash','irisChain','cactusSecondary','lilyAirBonus','sunflowerArmor']){
    if(s[key][0]>s[key][1]||s[key][1]>s[key][2])fail(422)
  }
  if(s.tulipDelayMs[0]<s.tulipDelayMs[1]||s.tulipDelayMs[1]<s.tulipDelayMs[2])fail(422)
}
validateBalance(defaults)

export function authorizeBalance(req){
  const secret=process.env.BALANCE_ADMIN_TOKEN
  if(!secret||!/^[!-~]{32,256}$/.test(secret))fail(503)
  const hash=value=>createHash('sha256').update(value).digest()
  if(!timingSafeEqual(hash(req.headers.authorization||''),hash('Bearer '+secret)))fail(401)
}
export async function readBalance(db,revision){
  if(revision===0)return {revision:0,settings:defaults}
  const {rows}=revision===undefined?
    await db.query('SELECT revision,settings FROM lechek.balance_versions ORDER BY revision DESC LIMIT 1'):
    await db.query('SELECT revision,settings FROM lechek.balance_versions WHERE revision=$1',[revision])
  if(revision!==undefined&&!rows.length)fail(422)
  return rows[0]??{revision:0,settings:defaults}
}
export async function balanceEditor(db,body){
  if(body){
    validateBalance(body.settings)
    await db.query("SELECT pg_advisory_xact_lock(hashtext('lechek.balance'))")
  }
  const previous=await readBalance(db)
  if(!body)return {...previous,fields,defaults}
  if(body.revision!==previous.revision)fail(409)
  const revision=previous.revision+1
  await db.query('INSERT INTO lechek.balance_versions(revision,settings) VALUES($1,$2)',[revision,body.settings])
  return {revision,settings:body.settings,fields,defaults}
}
