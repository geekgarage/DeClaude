'use strict'
const {plan,apply,win,indicators}=require('./declaude.cjs')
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
  let preview
  for await(const line of lines){
    const req=JSON.parse(Buffer.from(line,'base64').toString('utf8'))
    if(!preview){
      if(req.action!=='scan') throw Error('A preview is required.')
      const options={desktop:[],config:[],scan:[]}
      for(const {type,p} of req.folders){
        if(!Object.hasOwn(options,type)||!path.isAbsolute(p)||p.startsWith('\\\\')||path.dirname(p)===p||
           !fs.lstatSync(p).isDirectory()||path.resolve(p).toLowerCase()!==fs.realpathSync.native(p).toLowerCase())
          throw Error('Choose a local folder below the drive root. Links are unsupported. '+p)
        options[type].push(p)
      }
      const inv=win('inventory')
      preview=plan(process.env,inv,options,files=>win('identify',JSON.stringify(files))||[])
      const hits=indicators(preview.items)
      send({state:'ready',items:preview.items.map(({kind,p,dest},id)=>({id,p,category:groups[kind]||kind,
        detail:kind==='leveldb'?'Inspect and remove matching keys only':dest?'Backup before uninstall to '+dest:kind==='MSIX'?'Uninstall current user package':'Remove '+kind})),
        hits,warnings:[...preview.warnings,...log],running:!!inv.running})
      log.length=0
    }else{
      const items=select(preview.items,req)
      if(win('inventory').running) throw Error('Close Claude and scan again.')
      const errors=await apply(items,p=>win('remove',p))
      send({state:'done',errors,log})
      break
    }
  }
}
module.exports={select}
if(require.main===module) run().catch(e=>{process.stderr.write(e.message+'\n');process.exitCode=1;process.stdin.destroy()})
