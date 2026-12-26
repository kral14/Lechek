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
  el('google').hidden=!!user
  if(!user)prepareGoogle()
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
  el('island').textContent=(p.active===18?'Sonsuz':['İlan yolu','İkili yol','Çarpaz yol','Spiral','Dəyişən yol','Üç giriş'][p.active%6]+' · '+['Normal','Elit','Zor'][Math.floor(p.active/6)])+' · Dalğa '+(p.slots[p.active].wave||1)+(p.active===18?'':' / 25')
}
let proof,googleReady=false,googleBusy=false,expires=0
async function prepareGoogle(){
  if(googleReady||googleBusy)return
  const start=el('googleStart')
  if(/^\d+\.\d+\.\d+\.\d+$/.test(location.hostname)&&location.hostname!=='127.0.0.1'){
    start.onclick=()=>say('Google ilə giriş bu IP ünvanında işləmir. Hələlik oyunçu adı ilə daxil ol və ya qonaq kimi oyna.')
    return
  }
  googleBusy=true
  start.onclick=()=>say('Google bağlantısı hazırlanır…')
  try{
    if(!window.google?.accounts?.id)await new Promise((ok,fail)=>{
      const s=document.createElement('script')
      s.src='https://accounts.google.com/gsi/client'
      s.onload=ok;s.onerror=fail
      document.head.append(s)
    })
    const {nonce,clientId}=await api('google/challenge',{})
    expires=Date.now()+290000
    const gis=window.google.accounts.id
    gis.initialize({client_id:clientId,nonce,auto_select:false,callback:({credential})=>{
      if(!credential)return
      proof={nonce,idToken:credential}
      finishGoogle()
    }})
    start.hidden=true
    gis.renderButton(el('google'),{theme:'outline',size:'large',shape:'pill',text:'continue_with',width:Math.min(360,el('google').clientWidth)})
    googleReady=true
    setTimeout(()=>{
      if(proof)return
      el('google').replaceChildren(start)
      start.hidden=false
      googleReady=false
      start.onclick=()=>{say('');prepareGoogle()}
    },290000)
  }catch{
    start.hidden=false
    start.onclick=()=>{say('');prepareGoogle()}
    say('Google bağlantısı alınmadı. Yenidən cəhd edə bilərsən.')
  }finally{googleBusy=false}
}
async function finishGoogle(name){
  if(!proof||googleBusy)return
  if(Date.now()>=expires){location.reload();return}
  googleBusy=true
  el('confirmName').disabled=true
  say('Google hesabı yoxlanılır…')
  try{
    const result=await api('google/login',{...proof,name})
    if(!result.needsName){proof=null;location.replace('/play.html');return}
    el('auth').hidden=el('google').hidden=el('guest').hidden=true
    el('googleName').hidden=false
    el('title').textContent='Google ilə qeydiyyat'
    say('')
  }catch(e){
    say(({409:'Bu ad artıq istifadə olunur.',400:'Oyunçu adını yoxla.',401:'Təsdiq müddəti bitdi. Səhifəni yenilə.',429:'Bir dəqiqə sonra yenidən sına.'})[e]||'Google girişi alınmadı. Yenidən sına.')
  }finally{googleBusy=false;el('confirmName').disabled=false}
}
el('googleName').onsubmit=e=>{e.preventDefault();finishGoogle(el('nickname').value.trim())}
el('cancelGoogle').onclick=()=>location.reload()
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
