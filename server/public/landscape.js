// Keep the same WebGL instance alive through rotations.
window.gardenTouch = (navigator.maxTouchPoints>0 && matchMedia('(pointer: coarse)').matches) || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
if(window.gardenTouch&&location.pathname==='/play.html'){
  const root=document.documentElement
  root.classList.add('touch')
  let portrait=false
  window.gardenPortrait=on=>{
    portrait=on
    if(document.fullscreenElement)screen.orientation?.unlock?.()
    orient()
  }
  function orient(){
    window.gardenBlocked=portrait?innerWidth>innerHeight:innerWidth<=innerHeight
    const title=document.querySelector('#turn h2')
    if(title){
      title.textContent=portrait?'Telefonu şaquli tut':'Telefonu yana çevir'
      document.querySelector('#turn p').textContent=portrait?'Ortaq mod şaquli oynanılır.':'Ləçək üfüqi rejimdə oynanılır.'
    }
    root.classList.toggle('turn',window.gardenBlocked)
    const main=document.querySelector('main,canvas')
    if(main)main.inert=window.gardenBlocked
  }
  orient()
  addEventListener('resize',orient)
  addEventListener('pageshow',orient)
  addEventListener('DOMContentLoaded',()=>{
    const canvas=document.querySelector('#garden')
    if(canvas){
      const bounds=document.createElement('div')
      bounds.id='garden-insets'
      document.body.append(bounds)
      function measure(){
        const view=canvas.getBoundingClientRect(),safe=bounds.getBoundingClientRect()
        if(view.width&&view.height)window.gardenInsets=[
          (safe.left-view.left)/view.width,(view.bottom-safe.bottom)/view.height,(safe.top-view.top)/view.height
        ]
      }
      const observer=new ResizeObserver(measure)
      observer.observe(bounds)
      observer.observe(canvas)
      measure()
    }
    const prompt=document.createElement('aside')
    prompt.id='turn'
    prompt.innerHTML=`<img src="/island.png" alt=""><div class="handset"></div>
      <h2>Telefonu yana çevir</h2><p>Ləçək yalnız üfüqi rejimdə oynanılır.</p>`
    document.body.append(prompt)
    if(document.fullscreenEnabled&&screen.orientation?.lock){
      const button=document.createElement('button')
      button.textContent='Tam ekranda aç'
      button.onclick=async()=>{
        try{
          if(!document.fullscreenElement)await root.requestFullscreen()
          await screen.orientation.lock(portrait?'portrait':'landscape')
        }catch{button.hidden=true}
        orient()
      }
      prompt.append(button)
    }
    orient()
  })
}
