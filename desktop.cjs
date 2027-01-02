'use strict'
const {scratchKind,scratchDetail,keyAction,scanMachine,unlockAndRescan,processLabel,apply,win,privacyReport,verifyCleanup}=require('./declaude.cjs')
const fs=require('node:fs')
const path=require('node:path')
const readline=require('node:readline')
const groups={
 'cache':'Cache & logs','MCP diagnostic log':'Cache & logs','desktop data':'Desktop data',
 'code settings':'Code settings','leveldb':'Tracking keys','indicator':'Tracking file',
 'MSIX':'Windows app','binary':'Application','npm':'npm package','npm shim':'npm launcher'
}
function select(items,request) {
  const ids=request.ids
  if(request.confirm!=='REMOVE'||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||
    ids.some(i=>!Number.isInteger(i)||i<0||i>=items.length)) throw Error('Invalid selection. Scan again.')
  const chosen=new Set(ids)
  return items.filter((_,i)=>chosen.has(i))
}
async function run(){
  const lines=readline.createInterface({input:process.stdin,crlfDelay:Infinity})
  const send=data=>process.stdout.write(JSON.stringify(data)+'\n')
  const log=[]
  console.log=console.warn=console.error=(...s)=>log.push(s.join(' '))
  let preview,options,previous
  for await(const line of lines){
    const req=JSON.parse(Buffer.from(line,'base64').toString('utf8'))
    if(!preview || req.action==='unlock'){
      if(preview){
        if(req.confirm!=='STOP') throw Error('Confirmation required')
        preview=await unlockAndRescan(preview,options)
      }else{
      if(req.action!=='scan') throw Error('A preview is required.')
      options={cursor:req.cursor===true,repair:req.repair===true,desktop:[],config:[],scan:[],protect:[],browser:req.browser===true,full:req.full===true,database:req.database===true}
      for(const {type,p} of req.folders){
        if(!Object.hasOwn(options,type)||!Array.isArray(options[type])||!path.isAbsolute(p)||p.startsWith('\\\\')||path.dirname(p)===p||
           !fs.lstatSync(p).isDirectory()||path.resolve(p).toLowerCase()!==fs.realpathSync.native(p).toLowerCase())
          throw Error('Choose a local folder below the drive root. Links are unsupported. '+p)
        options[type].push(p)
      }
      preview=await scanMachine(options)
      }
      const {hits,lines}=options.repair?{hits:[],lines:[]}:privacyReport(preview,options)
      previous=hits
      send({state:'ready',items:preview.items.map(({kind,p,dest,keys,snapshot},id)=>({id,p,category:groups[kind]||kind,
        detail:kind===scratchKind?scratchDetail(snapshot):kind==='Cowork repair (admin)'?'Back up and remove orphan registration. Restart required':kind==='Code profile'?'Remove global data including saved history and tools':kind==='Local Storage'?'Remove entire database after backup to '+dest:kind==='leveldb'?keyAction(keys):dest?'Backup before uninstall to '+dest:kind==='MSIX'?'Uninstall current user package':'Remove '+kind})),
        hits,privacy:lines,warnings:[...preview.warnings,...log],running:preview.running,blockers:preview.blockers.map(processLabel)})
      log.length=0
    }else{
      if(preview.running) throw Error('Close Claude and rescan.')
      const items=select(preview.items,req)
      if(!options.repair&&win('inventory').running) throw Error('Close Claude and scan again.')
      const completed=[]
      const errors=await apply(items,p=>win('remove',p),win,completed)
      const privacy=options.repair?[]:await verifyCleanup(options,completed,previous,scanMachine,errors)
      send({state:'done',errors,log,privacy})
      break
    }
  }
}
module.exports={select}
if(require.main===module) run().catch(e=>{process.stderr.write(e.message+'\n');process.exitCode=1;process.stdin.destroy()})
