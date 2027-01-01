'use strict'
// Detection only. These patterns must never authorize removal.
const fs=require('node:fs')
const {join,basename}=require('node:path')
const {gunzipSync}=require('node:zlib')

// Context and evidence levels for each family are in README, Privacy incidents.
// Rules describe candidate strings, not confirmed network events.
const rules=[
  ['Umber Finch',/umber[ ._-]?finch(?![a-z])/i],
  ['Possible Sift script',/\bs-(?!122\.js\b)\d{1,6}\.js\b/i],
  ['Sift',/s-122\.js\b|_sift_session_id|__ssid|\bsift(?:science)?\.com\b/i],
  ['Glistening Summit',/glistening[ ._-]?summit(?![a-z])/i]
]
const devices=new Map([
  ['ant-device-registry.json','Device registry'],['ant-did','Device ID file'],
  ['ccd-ids.json','Desktop ID file'],['buddy-tokens.json','Token file']
])
const areas=['Cache','Code Cache','Network','Service Worker/CacheStorage',
  'Service Worker/ScriptCache','IndexedDB','Session Storage','WebStorage','Shared Dictionary']
const MiB=1024*1024
const cursorVersions=['2.1.312','2.1.313']

// Only constant labels leave this module. No paths, raw keys, IDs or file data.
function inspect({items,profiles=[],dbChecks=[],warnings=[]},context){
  const {safe,projectMarker,trackingFamily,protectedName,source,cursorRoot}=context
  const rows=new Map()
  let budget=256*MiB, entries=12000, expanded=16*MiB
  function row(area){
    if(!rows.has(area)) rows.set(area,{area,hits:new Set(),partial:false})
    return rows.get(area)
  }
  function check(r,text){
    for(const [label,re] of rules) if(re.test(text)) r.hits.add(label)
  }
  function file(p,r,stat){
    if(!stat.isFile()||stat.nlink!==1||!budget){r.partial=true;return}
    check(r,basename(p))
    const fd=fs.openSync(p,'r')
    try{
      const current=fs.fstatSync(fd)
      if(current.ino!==stat.ino||current.dev!==stat.dev||current.nlink!==1||!safe(p)) throw Error()
      const block=Buffer.allocUnsafe(Math.min(512*1024,stat.size))
      let tail='',pos=0
      while(pos<stat.size&&budget){
        const n=fs.readSync(fd,block,0,Math.min(block.length,stat.size-pos,budget),pos)
        if(!n) break
        budget-=n
        const text=tail+block.toString('latin1',0,n)
        if(!pos && n>=2 && block[0]===31 && block[1]===139){
          if(n!==stat.size||expanded<2*MiB){r.partial=true;return}
          expanded-=2*MiB
          check(r,gunzipSync(block.subarray(0,n),{maxOutputLength:2*MiB}).toString('latin1').replaceAll('\0',''))
        }
        check(r,text)
        if(text.includes('\0')) check(r,text.replaceAll('\0',''))
        tail=text.slice(-96)
        pos+=n
      }
      if(pos!==stat.size||fs.fstatSync(fd).mtimeMs!==stat.mtimeMs) r.partial=true
    }finally{fs.closeSync(fd)}
  }
  function visit(p,r,depth=0){
    try{
      if(--entries<0||!budget||depth>12||!safe(p)) throw Error()
      const st=fs.lstatSync(p)
      if(!st.isDirectory()) return file(p,r,st)
      if(projectMarker(p)||protectedName.test(basename(p))) throw Error()
      const dir=fs.opendirSync(p)
      try{
        let entry
        while((entry=dir.readSync())){
          if(entries<=0||!budget){r.partial=true;break}
          if(protectedName.test(entry.name)||source.test(entry.name)||/^\.git/i.test(entry.name)){
            r.partial=true;entries--;continue
          }
          visit(join(p,entry.name),r,depth+1)
        }
      }finally{dir.closeSync()}
    }catch{r.partial=true}
  }
  for(const item of items){
    const {p,kind}=item
    if(kind==='desktop data'&&devices.has(basename(p))) row('Local metadata').hits.add(devices.get(basename(p)))
    if(kind==='indicator'||kind==='Desktop bundle') visit(p,row('Desktop components'))
    if(kind==='desktop install') visit(join(p,'resources','app.asar'),row('Desktop components'))
    if(kind==='leveldb') for(const key of item.keys) row('Local Storage').hits.add(trackingFamily(key))
    if(kind==='Local Storage') row('Local Storage').partial=true
    if(!profiles.length && ['cache','App data'].includes(kind)&&areas.includes(basename(p))) visit(p,row(basename(p)))
  }
  for(const ok of dbChecks){
    const storage=row('Local Storage')
    if(!ok) storage.partial=true
  }
  for(const profile of profiles){
    try{
      if(!safe(profile)||projectMarker(profile)) throw Error()
    }catch{row('Desktop profile').partial=true;continue}
    for(const area of areas){
      const p=join(profile,area)
      try{
        if(area.startsWith('Service Worker/')){
          const parent=join(profile,'Service Worker')
          if(!fs.lstatSync(parent,{throwIfNoEntry:false})) continue
          if(!safe(parent)||projectMarker(parent)) throw Error()
        }
        if(fs.lstatSync(p,{throwIfNoEntry:false})) visit(p,row(area))
      }catch{row(area).partial=true}
    }
    for(const name of ['Cookies','Cookies-journal']){
      const p=join(profile,name)
      try{if(fs.lstatSync(p,{throwIfNoEntry:false})) visit(p,row('Desktop cookies'))}
      catch{row('Desktop cookies').partial=true}
    }
  }
  if(cursorRoot){
    const r=row('Cursor extension manifests')
    try{
      if(context.protectedCursor||!safe(cursorRoot)||projectMarker(cursorRoot)) throw Error()
      for(const name of fs.readdirSync(cursorRoot)){
        if(--entries<0) throw Error()
        if(!/^anthropic\.claude-code-\d+\.\d+\.\d+(?:-[a-z0-9-]+)?$/i.test(name)) continue
        try{
          const p=join(cursorRoot,name,'package.json')
          if(!safe(p)) throw Error()
          const st=fs.lstatSync(p)
          if(!st.isFile()||st.nlink!==1||st.size>2*MiB||st.size>budget) throw Error()
          budget-=st.size
          const fd=fs.openSync(p,'r')
          let meta
          try{
            const opened=fs.fstatSync(fd)
            if(!safe(p)||opened.ino!==st.ino||opened.dev!==st.dev||opened.size!==st.size||opened.nlink!==1) throw Error()
            const bytes=Buffer.alloc(st.size)
            if(fs.readSync(fd,bytes,0,bytes.length,0)!==bytes.length) throw Error()
            meta=JSON.parse(bytes.toString('utf8'))
          }finally{fs.closeSync(fd)}
          if(meta.publisher?.toLowerCase()!=='anthropic'||meta.name!=='claude-code'||typeof meta.version!=='string') throw Error()
          if(cursorVersions.includes(meta.version)) r.hits.add('Cursor advisory '+meta.version)
        }catch{r.partial=true}
      }
    }catch{r.partial=true}
  }
  const hits=[...new Set([...rows.values()].flatMap(r=>[...r.hits]))]
  const lines=['DeClaude | Local privacy report','Matches do not prove execution or transmission. Local cleanup cannot recall sent data.']
  for(const {area,hits,partial} of rows.values()){
    const status=hits.size?'Found: '+[...hits].join(', '):partial?'No confirmed result':'No match observed'
    lines.push(area+' | '+status+(partial?' (incomplete or not inspected)':''))
  }
  if(!rows.size) lines.push('No eligible sources inspected.')
  lines.push('Only observed areas are listed. Unlisted locations were not inspected.')
  lines.push('Binary and compressed data may hide markers. A script name alone is inconclusive.')
  if(warnings.length) lines.push('Scan warnings present. Review locally for skipped locations.')
  if(!cursorRoot) lines.push('Cursor | Not inspected (optional)')
  if(hits.some(h=>h.startsWith('Cursor advisory'))) {
    lines.push('A version match alone cannot confirm compromise. No extension will be removed.',
      'See https://cursor.com/blog/claude-code-extension-security-notice')
  }
  lines.push('Browser profiles | Not inspected here. Use the optional browser helper.')
  return {hits,lines}
}
module.exports={inspect}
