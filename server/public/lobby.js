const el=id=>document.getElementById(id)
if((/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 &&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches)el('install').hidden=false
let creating=false
const say=t=>el('message').textContent=t
function mode(create){
  creating=create
  el('login').setAttribute('aria-pressed',!create)
  el('create').setAttribute('aria-pressed',create)
  el('submit').textContent=create?'Hesab yarat':'Daxil ol'
  el('password').autocomplete=create?'new-password':'current-password'
  el('hint').textContent=create?'Ad üçün 3–24 simvol seç. a–z, 0–9 və _ istifadə et.':'Hesabınla hər cihazda qaldığın yerdən davam et.'
  say('')
}
function show(user){
  say('')
  el('resume').hidden=!user
  el('auth').hidden=el('guest').hidden=!!user
  el('title').textContent=user?user.name:'Bağa giriş'
  if(!user)return
  const p=user.profile
  el('wins').textContent=p.wins
  el('kills').textContent=p.kills
  el('medals').textContent=p.medals.toString(2).replace(/0/g,'').length+'/10'
  el('play').textContent='Bağım və dəstəm'
  el('island').textContent=['Yaz bağı','Gilas dərəsi','Bal körpüsü','Zümrüd labirint','Şaxta zirvəsi','Alov qalası'][p.active]+'  ·  Dalğa '+(p.slots[p.active].wave||1)+' / 25'
}
async function api(path,body){
  const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Lechek':'web'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)})
  if(!r.ok)throw r.status
  return r.json()
}
el('create').onclick=()=>mode(true)
el('login').onclick=()=>mode(false)
el('auth').onsubmit=async e=>{
  e.preventDefault()
  el('submit').disabled=true
  say('Gözlə…')
  try{
    const user=await api(creating?'register':'login',{name:el('username').value,password:el('password').value})
    el('password').value=''
    location.replace('/play.html')
  }catch(e){say(({400:'Ad və şifrə qaydalarını yoxla.',401:'Ad və ya şifrə səhvdir.',409:'Bu ad artıq istifadə olunur.',429:'Bir dəqiqə sonra yenidən sına.'})[e]||'Serverə qoşulmaq olmadı.')}
  finally{el('submit').disabled=false}
}
el('logout').onclick=async()=>{try{await api('logout',{});show(null)}catch{say('Çıxış alınmadı. Yenidən sına.')}}
addEventListener('pageshow',async()=>{
  try{
    const user=await api('me')
    if(location.search==='?account')show(user)
    else location.replace('/play.html')
  }catch(e){
    show(null)
    if(e!==401)say('Hesab xidməti əlçatan deyil.')
    else if(location.search==='?expired')say('Bu cihazda sessiya bitdi. Başqa cihazdan giriş edilmiş ola bilər.')
  }
})
