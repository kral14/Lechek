// A paused game or an open shop may not send a save for a long time.
if(location.search!=='?guest'){
  let pending=false
  const checkSession=async()=>{
    if(pending||document.hidden)return
    pending=true
    try{
      const response=await fetch('/api/session',{headers:{'X-Lechek':'web'},cache:'no-store',signal:AbortSignal.timeout(8000)})
      if(response.status===401)location.replace('/?expired')
    }catch{/* Retry after temporary network failures. */}
    finally{pending=false}
  }
  setInterval(checkSession,5000)
  addEventListener('pageshow',checkSession)
  document.addEventListener('visibilitychange',checkSession)
}
