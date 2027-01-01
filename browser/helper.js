'use strict'
const id='fcoeoabgfenejglbffodgkkbkcdhcgfn'
const el=name=>document.getElementById(name)
const management={permissions:['management']}
function bind(button,output,action){
  el(button).onclick=async()=>{
    el(button).disabled=true
    el(output).textContent=''
    try{await action()}catch(e){el(output).textContent=e.message}
    finally{el(button).disabled=false}
  }
}
function selectedSites(){
  const sites=['https://claude.ai']
  if(el('extra').checked) sites.push('https://anthropic.com','https://www.anthropic.com')
  return sites
}
bind('inspect','presence',async()=>{
  const sites=selectedSites()
  const access={permissions:['cookies'],origins:sites.map(site=>site+'/*')}
  if(!await chrome.permissions.request(access)) throw Error('Permission declined. No check performed.')
  try{
    const rows=[]
    for(const url of sites){
      const names=[]
      for(const name of ['__ssid','_sift_session_id']){
        if((await chrome.cookies.getAll({url,name})).length) names.push(name)
      }
      rows.push(url+' - '+(names.join(', ')||'no matching names observed'))
    }
    el('presence').textContent=rows.join(' | ')
  }catch{throw Error('Cookie check incomplete.')}
  finally{
    if(!await chrome.permissions.remove(access)) throw Error('Check permissions in the browser or remove the helper.')
  }
})
el('extra').onchange=()=>{el('presence').textContent=''}
bind('clear','result',async()=>{
  const origins=selectedSites()
  if(!confirm('Permanently remove site data for '+origins.join(', ')+'? Cookies also cover subdomains.')) return
  el('result').textContent='Clearing site data...'
  await chrome.browsingData.remove({origins,since:0},{
    cookies:true,localStorage:true,indexedDB:true,cache:true,cacheStorage:true,serviceWorkers:true,fileSystems:true
  })
  el('presence').textContent=''
  el('result').textContent='Browser cleanup completed for '+origins.join(', ')+'.'
})
bind('check','status',async()=>{
  el('remove').hidden=true
  if(!await chrome.permissions.request(management)) throw Error('Permission declined. No changes made.')
  try{
    let app
    try{app=await chrome.management.get(id)}
    catch{throw Error('Claude extension not found or unavailable in this profile.')}
    if(app.id!==id||app.name!=='Claude'||app.type!=='extension') throw Error('Unexpected extension. Preserved.')
    el('status').textContent='Found Claude '+app.version+'.'
    el('remove').hidden=false
  }finally{
    if(el('remove').hidden) await chrome.permissions.remove(management)
  }
})
bind('remove','status',async()=>{
  if(el('remove').hidden) return
  try{
    await chrome.management.uninstall(id,{showConfirmDialog:true})
    el('status').textContent='Claude extension removed.'
  }finally{
    el('remove').hidden=true
    await chrome.permissions.remove(management)
  }
})
bind('finish','status',()=>chrome.management.uninstallSelf({showConfirmDialog:true}))
