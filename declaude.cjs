'use strict'
const fs = require('node:fs')
const path = require('node:path')
const {join, dirname, basename, resolve} = path
const {spawnSync} = require('node:child_process')
const {parseArgs} = require('node:util')
const {createInterface} = require('node:readline/promises')
const {ClassicLevel} = require('classic-level')

const norm = p => resolve(p).toLowerCase()
const inside = (p, root) => norm(p) === norm(root) || norm(p).startsWith(norm(root) + path.sep)
const exists = fs.existsSync
const names = p => exists(p) ? fs.readdirSync(p) : []
const strings = s => s.trim().split(/\s*\|\s*/)
const protectedName = /^(?:\.git|\.svn|\.hg|\.claude|projects?|worktrees?|sessions?|.*-sessions|history|file-history|uploads|workspaces?|src|source|scratch-workspaces|git-shadow|git-worktrees|documents|desktop|downloads|pictures|videos|music|onedrive|repos?)$/i
const source = /\.(?:jsonl|sln|csproj|py|rs|go|java|cpp|cs|ts|tsx|jsx|ipynb|vue|rb|php|ps1|docx?|xlsx?|pdf|md|zip|7z|bak)$/i
function win(mode, input='') {
  const cmd = join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const r = spawnSync(cmd,['-NoProfile','-NonInteractive','-File',join(__dirname,'windows.ps1'),mode],
    {input,encoding:'utf8',maxBuffer:16*1024*1024,windowsHide:true})
  if (r.error || r.status !== 0) throw r.error || Error(r.stderr || 'Windows inventory failed')
  return r.stdout.trim() ? JSON.parse(r.stdout.replace(/^\uFEFF/,'')) : null
}
// Never follow an ancestor junction, including one introduced after discovery.
function safe(p) {
  if (!path.isAbsolute(p) || p.startsWith('\\\\') || p.slice(2).includes(':')) return false
  for (let q=resolve(p);;q=dirname(q)) {
    if (fs.lstatSync(q).isSymbolicLink()) return false
    if (dirname(q)===q) break
  }
  return norm(fs.realpathSync.native(p)) === norm(p)
}
function json(p) {
  try { if (safe(p) && fs.statSync(p).size < 16e6) return JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')) }
  catch {}
  return null
}
function walk(p, visit, descend=()=>true) {
  if (!safe(p)) throw Error('Link or redirected path: '+p)
  const stat=fs.lstatSync(p)
  if (stat.isDirectory()) {
    if (!descend(p)) return
    for (const n of names(p)) walk(join(p,n),visit,descend)
  } else if (stat.isFile()) visit(p,stat)
  else throw Error('Unexpected file type: '+p)
}
// Do not treat arbitrary folders named Claude as app data.
function projectMarker(d,ignoreConfig=false) {
  return ['.git','.hg','.svn','package.json','pyproject.toml','Cargo.toml','go.mod','pom.xml','CLAUDE.md','CMakeLists.txt','.claude']
    .some(n=>(!ignoreConfig||n!=='.claude')&&exists(join(d,n)))
}
function projectAncestor(p,u) {
  for(let d=dirname(p);dirname(d)!==d && norm(d)!==norm(u) && norm(d)!==norm(require("node:os").homedir());d=dirname(d)) {
    const configParent=basename(p).toLowerCase()==='.claude' && d===dirname(p)
    if((configParent && names(d).some(n=>/\.(md|sln|csproj|py|js|ts|cpp|rs|go|java|kt|php)$/i.test(n))) ||
       projectMarker(d,configParent) || /^(projects?|repos?|workspaces?|src|source|git-worktrees|scratch-workspaces|git-shadow)$/i.test(basename(d))) return true
  }
  return false
}
function fullGuard(p,kind) {
  const code=kind==='Code profile'
  const rootConfig=code && basename(p).toLowerCase()==='.claude'
  function visit(d,managed){
    for(const n of names(d)){
      const f=join(d,n),st=fs.lstatSync(f)
      const owned=managed || (basename(p)==='local-agent-mode-sessions' && d===p && n==='skills-plugin') || (rootConfig && d===p && /^(plugins|skill-workspaces|skills)$/i.test(n))
      if(st.isSymbolicLink()||(!st.isFile()&&!st.isDirectory())||(!owned&&st.nlink>1&&st.isFile()))
        throw Error('Linked or shared file preserved: '+f)
      if(/^(?:.*\.git|\.gitmodules|\.gitconfig|\.gitignore|\.gitattributes|git-shadow|git-worktrees)$/i.test(n) ||
         (n==='objects' && (exists(join(d,'HEAD'))||exists(join(d,'refs')))))
        throw Error('Git data preserved: '+f)
      if(!owned && (
          /^(\.git|\.svn|\.hg|\.claude|\.gitmodules|.*\.git|git-shadow|git-worktrees|scratch-workspaces|worktrees|repos?|src|source|workspace|workspaces|project)$/i.test(n) ||
          (/^projects$/i.test(n)&&!(rootConfig&&d===p)) ||
          /^(pyproject\.toml|Cargo\.toml|go\.mod|pom\.xml|CMakeLists\.txt|package\.json|.*\.sln|.*\.csproj)$/i.test(n) ||
          (n.toLowerCase()==='claude.md' && !(rootConfig && d===p)) ||
          (!code && /\.(md|py|rs|go|java|cpp|cs|ts|tsx|jsx|vue|rb|php|ps1|ipynb|js|html|sh|c|h)$/i.test(n)) ||
          (code && /\.(md|py|rs|go|java|cpp|ts|js|cs)$/i.test(n) && !/^(?:CLAUDE|changelog)\.md$/i.test(n) &&
            !/^(?:\.cloud-memory-backups|projects|commands|agents|memory|plans|cache|skills|plugins|skill-workspaces)$/i.test(rootConfig?path.relative(p,f).split(path.sep)[0]:basename(p)))))
        throw Error('Project or workspace preserved: '+f)
      if(st.isDirectory()) visit(f,owned)
    }
  }
  visit(p,kind==='Claude tools'||(kind==='App data' && ['rpm','terminal-shell-integration'].includes(basename(p))))
}
function projectReferences(env,options,warn) {
  const u=env.USERPROFILE,base=join(u,'.claude')
  const dirs=new Set([...(options.protect||[]),...(options.scan||[]),...Object.keys(json(join(u,'.claude.json'))?.projects||{})])
  const installed=json(join(base,'plugins','installed_plugins.json'))
  for(const records of Object.values(installed?.plugins||{}))
    if(Array.isArray(records)) for(const entry of records) if(entry.projectPath) dirs.add(entry.projectPath)
  // Read only project path metadata, never search conversations for plugin names.
  const history=join(base,'projects')
  if(exists(history)&&safe(history)){
    for(const name of names(history)) {
      const d=join(history,name)
      if(!safe(d)||!fs.statSync(d).isDirectory()) continue
      for(const file of names(d).filter(n=>n.endsWith('.jsonl'))){
        const f=join(d,file)
        if(!safe(f)) continue
        const fd=fs.openSync(f,'r'),buf=Buffer.alloc(32768)
        try{
          const head=buf.toString('utf8',0,fs.readSync(fd,buf))
          const m=head.match(/"cwd"\s*:\s*("(?:\\.|[^"\\])*")/)
          if(m) dirs.add(JSON.parse(m[1]))
        }finally{fs.closeSync(fd)}
      }
    }
  }
  const retained=new Set()
  for(const d of dirs){
    if(typeof d!=='string'||!path.isAbsolute(d)||d.startsWith('\\\\')||!exists(d)||!safe(d)||norm(d)===norm(u)) continue
    for(const name of ['plugins','skill-workspaces','skills']){
      const location=join(base,name)
      if(inside(d,location)) retained.add(location)
      for(const child of ['.claude','.claude/plugins','.claude/skills','.claude/skill-workspaces']){
        const f=join(d,child)
        if(exists(f)&&inside(fs.realpathSync.native(f),location)) retained.add(location)
      }
    }
    for(const n of ['.claude/settings.json','.claude/settings.local.json','.mcp.json','CLAUDE.md','package.json']){
      const f=join(d,n)
      if(!exists(f)||!safe(f)||!fs.statSync(f).isFile()||fs.statSync(f).size>2e6) continue
      const text=fs.readFileSync(f,'utf8').replace(/\\+/g,'/').toLowerCase()
      if(/"enabledplugins"\s*:\s*\{[^}]*:\s*true/.test(text))
        warn('Claude plugin integration will be unavailable after uninstall. Project settings stay intact: '+f)
      for(const name of ['plugins','skill-workspaces','skills']) if(text.includes('.claude/'+name)) retained.add(join(base,name))
    }
  }
  return [...retained]
}
// Collect only empty Claude scratch directory trees. Never unlink files here.
function scratchFolders(p){
  const folders=[]
  const reject=f=>{throw Error('Preserved scratch workspace: '+f)}
  if(basename(p)!=='scratch-workspaces') reject(p)
  walk(p,reject,d=>{
    const rel=path.relative(p,d)
    const parts=rel.split(path.sep)
    if(rel && (parts.length>3 || parts.some((n,i)=>i===2
      ? !/^scratch-\d{4}-\d\d-\d\d-[a-f0-9]+$/.test(n)
      : !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(n)))) reject(d)
    folders.push(d)
    return true
  })
  return folders
}
const sdkStateName=/^cache-break-state-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.json$/i
// The whole scratch tree must qualify. Never run recursive deletion on it.
const scratchKind='Claude temp scratchpad'
const gitMarker=/^(?:\.git.*|.*\.git|git-shadow|git-worktrees|objects|refs|HEAD|gitdir|commondir|packed-refs|hooks|worktrees|[a-f0-9]{2}|[a-f0-9]{38,64}|pack-.*\.(?:pack|idx))$/i
function scratchState(file){
  const st=fs.lstatSync(file,{bigint:true})
  const invalid=()=>{throw Error('Unrecognized or shared SDK state preserved: '+file)}
  if(!sdkStateName.test(basename(file))||!safe(file)||!st.isFile()||st.nlink!==1n||st.size>65536n) invalid()
  const fd=fs.openSync(file,'r')
  try{
    const opened=fs.fstatSync(fd,{bigint:true})
    if(opened.ino!==st.ino||opened.dev!==st.dev||opened.nlink!==1n||!safe(file)) invalid()
    const bytes=Buffer.alloc(Number(st.size))
    if(fs.readSync(fd,bytes,0,bytes.length,0)!==bytes.length) invalid()
    let data
    try{data=JSON.parse(bytes.toString('utf8'))}catch{invalid()}
    if(!data||Object.keys(data).length!==1||!data.sdk||typeof data.sdk!=='object'||Array.isArray(data.sdk)) invalid()
    return require('node:crypto').createHash('sha256').update(bytes).digest('hex')
  }finally{fs.closeSync(fd)}
}
function scratchPlan(p){
  const parent=dirname(p)
  if(basename(p)!=='s'||basename(parent)!=='claude'||basename(dirname(parent))!=='Temp'||
     !safe(p)||!fs.lstatSync(p).isDirectory()) throw Error('Unexpected scratchpad path or link: '+p)
  if(projectMarker(parent)||names(parent).some(n=>gitMarker.test(n)))
    throw Error('Git or project marker in temp parent: '+parent)
  const entries=[]
  function visit(f,depth){
    if(depth>32||entries.length>=4096) throw Error('Scratchpad exceeds inspection limit: '+p)
    if(!safe(f)) throw Error('Linked scratchpad entry preserved: '+f)
    const st=fs.lstatSync(f,{bigint:true})
    const entry={path:f,id:[st.dev,st.ino,st.mtimeNs,st.ctimeNs].join(':')}
    entries.push(entry)
    if(st.isDirectory()){
      if(projectMarker(f)) throw Error('Project or Git marker preserved in: '+f)
      const children=fs.readdirSync(f).sort()
      for(const name of children){
        const child=join(f,name)
        if(gitMarker.test(name)) throw Error('Possible Git data preserved: '+child)
        if(protectedName.test(name)||source.test(name)||/^\.(?:vscode|idea)$/i.test(name))
          throw Error('Project or user data preserved: '+child)
        visit(child,depth+1)
      }
    }else{
      if(!st.isFile()||!sdkStateName.test(basename(f))) throw Error('Unknown scratchpad file preserved: '+f)
      entry.hash=scratchState(f)
    }
  }
  visit(p,0)
  return entries
}
function scratchDetail(snapshot){
  const files=snapshot.filter(entry=>entry.hash)
  return files.length?'Remove scratch folders and '+files.length+' verified SDK state file(s)':'Remove empty scratch folders'
}
function removeScratch(p,preview,current){
  if(!Array.isArray(current)||JSON.stringify(preview)!==JSON.stringify(current))
    throw Error('Scratchpad changed since preview: '+p)
  for(const entry of current.reverse()){
    const f=entry.path
    if(!inside(f,p)||!safe(f)) throw Error('Scratchpad path changed: '+f)
    const st=fs.lstatSync(f,{bigint:true})
    if(!entry.id.startsWith([st.dev,st.ino,''].join(':'))) throw Error('Scratchpad entry replaced: '+f)
    if(entry.hash){
      if(projectAncestor(f,require('node:os').homedir())||scratchState(f)!==entry.hash)
        throw Error('Scratchpad SDK state changed: '+f)
      fs.unlinkSync(f)
    }else fs.rmdirSync(f)
  }
}
// Other generated children of LocalAppData\Temp\claude.
const tempName=/^(?:bash-edit-diff|bundled-skills|fswatch-probe-[a-z0-9]{6}|[a-f0-9]{16}|[a-z]--[^\\/:]+-claude-sandbox-status-[a-z0-9]{6})$/i
function emptyTempFolders(p){
  const folders=[]
  const reject=f=>{throw Error('Preserved nonempty or unknown Claude temp folder: '+f)}
  if(names(dirname(p)).some(n=>/^(?:.*\.git|\.git.*|objects|refs)$/i.test(n))) reject(p)
  if(!tempName.test(basename(p)) || basename(dirname(p))!=='claude' ||
     basename(dirname(dirname(p)))!=='Temp') reject(p)
  walk(p,reject,d=>{
    const n=basename(d)
    if(dirname(d)===p){
      const root=basename(p)
      if(/^[a-f0-9]{16}$/i.test(root) && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(n)) reject(d)
      if(/^bundled-skills$/i.test(root) && !/^\d+\.\d+\.\d+/.test(n)) reject(d)
    }
    if(d!==p && (protectedName.test(n)||/^(\.git.*|.*\.git|objects|refs|hooks|gitdir|\.hg|\.svn|\.claude|\.vscode|\.idea)$/i.test(n))) reject(d)
    folders.push(d)
    return true
  })
  return folders
}
function guard(p, kind) {
  if (!safe(p) || dirname(p)===p || inside(__dirname,p)) throw Error('Unsafe path: '+p)
  if(kind===scratchKind) return scratchPlan(p)
  if (!fs.statSync(p).isDirectory()) {
    if (fs.statSync(p).nlink>1 && kind!=='binary') throw Error('Shared file: '+p)
    return
  }
  if(kind==='Empty Claude temp folders') return emptyTempFolders(p)
  if(kind==='Empty scratch folders') return scratchFolders(p)
  if(kind==='Code profile'||kind==='Claude tools'||kind==='App data') return fullGuard(p,kind)
  if(kind==='Local Storage') kind='leveldb'
  const install = kind==='npm' || kind==='desktop install'
  walk(p,(f,s)=>{
    const n=basename(f)
    const known = /^(?:changelog\.md|my-closed-issues\.json|login-path-[a-f0-9]+\.sh|dump-organizations\.json|scope_v\d+\.json|queue-v\d+\.json|[0-9a-f-]{36}-[a-f0-9]+-ccd?(?:\.badges)?\.json|snapshot-(?:bash|zsh)-(?:\d+-)?[a-z0-9]+\.sh)$/i.test(n)
    if (kind==='desktop install' && /\.(?:js|py|rs|go|ts|java|cpp|cs|ps1|ipynb|sh|vue|rb|php|tsx|jsx|html|sql|css)$/i.test(n))
      throw Error('Possible source in Desktop folder: '+f)
    if (s.nlink>1 || /\.jsonl$/i.test(n) || (!install && !known && (source.test(n) || /\.(js|html|css|json|txt|xml|sql|sh|c|h|kt|swift|yaml|yml|toml)$/i.test(n)) && !/^s-122\.js$/i.test(n)))
      throw Error('Possible user file: '+f)
    if (kind==='leveldb' && !/^(?:\d+\.(?:ldb|sst|log|dbtmp)|CURRENT|LOCK|LOG(?:\.old)?|MANIFEST-\d+)$/i.test(n))
      throw Error('Unknown database file: '+f)
  },d=>{
    if (d!==p && (protectedName.test(basename(d)) || kind==='leveldb')) throw Error('Protected subtree: '+d)
    if (names(d).some(n=>/^(.*\.git|\.gitmodules|\.gitignore|\.gitconfig|\.gitattributes|\.claude|CLAUDE\.md|history\.jsonl)$/i.test(n))) throw Error('Project marker: '+d)
    return true
  })
}
const tracking = /^(?:cai[_-])?(?:glistening[._ -]?summit|umber[._ -]?finch)(?:[._:-].*)?$|^_*(?:sift(?:[._:-].*)?|ssid)$/i
function trackingFamily(k) {
  const split=k.indexOf(0)
  if (split<0 || !/^_https:\/\/(?:[\w-]+\.)*(?:claude\.ai|anthropic\.com)(?::443)?$/i.test(k.subarray(0,split).toString())) return false
  const body=k.subarray(split+1)
  const name=body[0]===0 ? body.subarray(1).toString('utf16le') : body.subarray(body[0]===1?1:0).toString()
  if (!tracking.test(name)) return false
  if (/umber/i.test(name)) return 'Umber Finch'
  if (/glistening/i.test(name)) return 'Glistening Summit'
  return 'Sift'
}
function trackerKey(k) {return Boolean(trackingFamily(k))}

// Opening LevelDB can rewrite its logs. Only open a disposable copy during scans.
async function previewKeys(p) {
  guard(p,'leveldb')
  const files=()=>names(p).filter(n=>!['LOCK','LOG','LOG.old'].includes(n)).sort().map(n=>{
    const f=join(p,n),s=fs.lstatSync(f)
    if(!s.isFile()||s.nlink!==1) throw Error('Unexpected database file')
    return [n,s.ino,s.size,s.mtimeMs]
  })
  const before=files()
  if(!before.some(([n])=>n==='CURRENT')) throw Error('Missing LevelDB manifest pointer')
  const temp=fs.mkdtempSync(join(require('node:os').tmpdir(),'declaude-preview-'))
  try {
    for(const [n] of before) fs.copyFileSync(join(p,n),join(temp,n),fs.constants.COPYFILE_EXCL)
    if(JSON.stringify(before)!==JSON.stringify(files())) throw Error('Database changed during scan')
    const manifest=fs.readFileSync(join(temp,'CURRENT'),'utf8').trim()
    if(!/^MANIFEST-\d+$/.test(manifest)||!exists(join(temp,manifest))) throw Error('Invalid database manifest')
    const db=new ClassicLevel(temp,{createIfMissing:false,keyEncoding:'buffer'})
    try {
      const keys=[]
      for await(const k of db.keys()) if(trackerKey(k)) keys.push(k)
      return keys
    } finally {await db.close()}
  } finally {fs.rmSync(temp,{recursive:true,force:true,maxRetries:3})}
}
function keyAction(keys) {
  return 'Remove '+keys.length+' matching key'+(keys.length===1?'':'s')
}
async function cleanDB(p,expected) {
  guard(p,'leveldb')
  const open=()=>new ClassicLevel(p,{createIfMissing:false,keyEncoding:'buffer',valueEncoding:'buffer'})
  let db=open()
  try {
    const rows=await db.iterator().all()
    const drop=rows.filter(([k])=>trackerKey(k))
    if(expected && (expected.length!==drop.length || drop.some(([k],i)=>!k.equals(expected[i]))))
      throw Error('Matching keys changed. Scan again.')
    if (!drop.length) return 0
    const keep=rows.filter(([k])=>!trackerKey(k))
    await db.batch(drop.map(([key])=>({type:'del',key})),{sync:true})
    await db.compactRange(Buffer.from([0]),Buffer.from([255]))
    await db.close()
    db=open()
    const after=await db.iterator().all()
    if (after.length!==keep.length || after.some(([k,v],i)=>!k.equals(keep[i][0]) || !v.equals(keep[i][1])))
      throw Error('Storage verification failed. Stop and review '+p)
    return drop.length
  } finally { await db.close() }
}
function inspectPackage(data){
  if(!exists(data)) return false
  let occupied=false
  walk(data,()=>{occupied=true},dir=>{
    if(projectMarker(dir)||names(dir).some(n=>/^(.*\.git|\.gitmodules|\.gitignore|\.gitattributes|\.gitconfig|git-shadow|git-worktrees)$/i.test(n)))
      throw Error('Package contains project or Git data. Preserved: '+dir)
    return true
  })
  return occupied
}
const caches=strings('Cache|Code Cache|GPUCache|GPUPersistentCache|DawnGraphiteCache|DawnWebGPUCache|GrShaderCache|ShaderCache|Crashpad|Service Worker/CacheStorage|Service Worker/ScriptCache|Network|logs|sentry')
const prefs=strings('claude_desktop_config.json|config.json|Preferences|Local State|ant-device-registry.json|ant-did|buddy-tokens.json|ccd-ids.json|fcache|DIPS|DIPS-journal|Cookies|Cookies-journal|last-good-load.json|window-state.json|launch-image-pages.json|artifact-apps-installed-win32.json|slate-mooring.json|ssh-remote-server-state.json|remote-control-state.json|ready-for-second-start|mark_lastQuitCleanup|mark_launch_in_progress|declarative_performance_observer.db|declarative_performance_observer.db-journal')
async function plan(env,inventory,options,identify) {
  const dbPaths=[],profiles=[],dbChecks=[]
  const list=new Map(), warnings=new Set(), candidates=new Set(), desktop=new Set()
  const u=env.USERPROFILE, local=env.LOCALAPPDATA, roaming=env.APPDATA
  const warn=e=>warnings.add(String(e.message||e))
  const attempt=fn=>{try{fn()}catch(e){warn(e)}}
  const protectedRoots=(options.protect||[]).map(x=>resolve(x))
  if(options.full){
    try{
      for(const keep of projectReferences(env,options,warn)){
        protectedRoots.push(keep)
        warn('Project dependency preserved: '+keep)
      }
    }catch(e){
      for(const n of ['plugins','skill-workspaces','skills']) protectedRoots.push(join(u,'.claude',n))
      warn('Could not check project dependencies. Preserved tools: '+e.message)
    }
  }
  const protectedTarget=p=>protectedRoots.some(r=>inside(p,r)||inside(r,p))
  const roots=[u,local,roaming,env.SystemRoot,env.ProgramFiles].filter(Boolean)
  const packageRoots=inventory.packages.map(x=>x.InstallLocation).filter(Boolean)
  function add(p,kind='file',dir=false) {
    if (!exists(p) || list.has(norm(p))) return
    attempt(()=>{
      if(protectedTarget(p)) return
      if (roots.some(r=>inside(r,p)) || packageRoots.some(r=>inside(p,r))) return
      if (fs.lstatSync(p).isDirectory()!==dir) throw Error('Unexpected type: '+p)
      if(projectAncestor(p,u) && !inside(p,join(u,'.claude'))) throw Error('Project tree preserved: '+p)
      const snapshot=guard(p,kind)
      const s=fs.statSync(p)
      list.set(norm(p),{p,kind,dir,snapshot,ino:s.ino,size:s.size,mtime:s.mtimeMs})
    })
  }
  function codeProfile(d) {
    if(!options.full||!exists(d)||!safe(d)||protectedRoots.some(r=>inside(d,r))) return
    if(norm(d)!==norm(join(u,'.claude')) && (basename(d).toLowerCase()!=='.claude' || projectAncestor(d,u))) return
    if(exists(join(d,'.git'))||exists(join(d,'package.json'))) return
    if(!protectedTarget(d)) try {guard(d,'Code profile');add(d,'Code profile',true);return} catch {}
    // Split around protected subtrees without moving a user's checkout.
    for(const n of names(d)){
      const f=join(d,n)
      if(/^(plugins|skills|skill-workspaces)$/i.test(n)){add(f,'Claude tools',true);continue}
      if(/^(worktrees|repos?|src|source|workspaces?|project|\.git.*|\.claude)$/i.test(n)){
        warn('Preserved workspace: '+f);continue
      }
      if(!/^(?:\.cloud-memory-backups|backups|cache|debug|downloads|file-history|history\.jsonl|plugins|projects|session-env|sessions|shell-snapshots|skills|spares|state|telemetry|uploads|statsig|plans|tasks|todos|paste-cache|agents|commands|hooks|memory|settings(?:\.local)?\.json|CLAUDE\.md|\.credentials\.json|\.claude\.json|\.last-.*|.*\.json)$/i.test(n)){
        warn('Unrecognized Code data preserved: '+f);continue
      }
      add(f,'Code profile',fs.lstatSync(f).isDirectory())
    }
  }
  function consider(p) {
    if(!exists(p)||protectedTarget(p)||projectAncestor(p,u)) return
    if (exists(p) && safe(p) && fs.statSync(p).isFile() && !packageRoots.some(r=>inside(p,r))) candidates.add(resolve(p))
  }
  function npm(prefix) {
    const pkg=join(prefix,'node_modules','@anthropic-ai','claude-code')
    if (json(join(pkg,'package.json'))?.name!=='@anthropic-ai/claude-code') return
    if (projectAncestor(join(prefix,'claude.exe'),u) || basename(prefix).toLowerCase()==='node_modules' || exists(join(prefix,'package.json')) || exists(join(prefix,'.git'))) {warn('Project-local npm install preserved: '+prefix);return}
    add(pkg,'npm',true)
    if (!list.has(norm(pkg))) return
    for(const n of ['claude','claude.cmd','claude.ps1']) {
      const file=join(prefix,n)
      if(exists(file) && safe(file) && fs.statSync(file).size<32768 &&
         /node_modules[\\/]@anthropic-ai[\\/]claude-code[\\/]/i.test(fs.readFileSync(file,'utf8'))) add(file,'npm shim')
    }
  }
  function versions(d) {
    if (!exists(d) || !safe(d)) return
    for(const n of names(d)) if (/^\d+\.\d+\.\d+([-.]\w+)*$/.test(n)) consider(join(d,n))
  }
  function profile(d,explicit=false) {
    if (!exists(d) || !safe(d) || protectedTarget(d) || projectAncestor(d,u)) return
    const marker=exists(join(d,'claude_desktop_config.json')) || exists(join(d,'ant-device-registry.json')) ||
      exists(join(d,'claude-code-sessions')) || exists(join(d,'ant-did'))
    const knownProfile=[join(local,'Claude-Data','claude_pzs8sxrjxfjjc'),join(roaming,'Claude'),join(local,'Claude'),join(local,'Claude-3p')].some(x=>norm(x)===norm(d))
    if(!marker && !explicit && !(knownProfile && (options.full||options.database||exists(join(d,'Local Storage','leveldb','CURRENT'))))) return
    if (!marker && !knownProfile) {warn('Unrecognized profile: '+d);return}
    if (roots.some(r=>inside(r,d)) || exists(join(d,'.git')) || exists(join(d,'package.json'))) {warn('Protected profile path: '+d);return}
    if (!explicit && ![join(roaming,'Claude'),join(local,'Claude'),join(local,'Claude-3p'),join(local,'Claude-Data','claude_pzs8sxrjxfjjc')].some(x=>norm(x)===norm(d)) && !exists(join(d,'Local State')) && !exists(join(d,'claude-code-sessions'))) return
    if (desktop.has(norm(d))) return
    desktop.add(norm(d))
    profiles.push(d)
    if(options.full){
      for(const n of names(d)){
        const f=join(d,n)
        if(/^Local Storage$/i.test(n)) continue
        if(norm(d)===norm(join(local,'Claude-Data','claude_pzs8sxrjxfjjc'))){
          if(n==='scratch-workspaces'){add(f,'Empty scratch folders',true);continue}
        }
        if(/^(git-shadow|scratch-workspaces|git-worktrees|projects?|worktrees|workspaces?|\.claude|\.git)$/i.test(n)){
          warn('Preserved workspace: '+f);continue
        }
        if(fs.lstatSync(f).isDirectory()){
          if([...caches,...strings('blob_storage|claude-code|claude-code-spare|claude-code-sessions|downloads-under-way|Extension State|File System|IndexedDB|local-agent-mode-sessions|plugin-list|rpm|scheduled-task-grants|Session Storage|Shared Dictionary|shared_proto_db|spaces-present|terminal-shell-integration|VideoDecodeStats|WebStorage|Service Worker|Dictionaries|Partitions|Storage|Network Action Predictor')].includes(n))
            add(f,'App data',true)
        }else if(/^(ccd-.*\.json|claude-code-image-pages\.json|cowork-.*\.json|mark[-_].*|plan-usage-history\.json|remote-file-download-parts\.json)$/i.test(n)) add(f,'App data')
      }
    }
    for (const n of caches) add(join(d,n),'cache',true)
    for (const n of prefs) add(join(d,n),'desktop data')
    for (const n of names(d)) if (/^(?:umber[ _.-]?finch|glistening[ _.-]?summit|s-122\.js)(?:\.(?:dll|exe|node|bin|json|js))?$/i.test(n)) add(join(d,n),'indicator')
    const db=join(d,'Local Storage','leveldb')
    if(exists(db)) {
      add(db,options.database?'Local Storage':'leveldb',true)
      const action=list.get(norm(db))
      if(action) dbPaths.push(db)
      if(options.database && action) action.dest=join(local,'DeClaude-preserved-'+require('node:crypto').randomUUID())
    }
    for (const folder of ['claude-code','claude-code-spare']) {
      const bin=join(d,folder)
      if (exists(bin)) attempt(()=>walk(bin,f=>{
        if (basename(f).toLowerCase()==='claude.exe') consider(f)
        else if (/^(\.predownloaded|\.verified|\.payload|predownload-version)$/.test(basename(f))) add(f,'installer metadata')
      },q=>!protectedName.test(basename(q))))
    }
  }
  function config(d,standard=false) {
    if (!exists(d) || !safe(d)) return
    if (roots.some(r=>inside(r,d)) || protectedRoots.some(r=>inside(d,r)) || exists(join(d,'.git')) || exists(join(d,'package.json'))) {warn('Protected config path: '+d);return}
    if(!standard && (projectAncestor(d,u)||protectedTarget(d))) {warn('Project-local configuration preserved: '+d);return}
    if(!standard && basename(d).toLowerCase()==='.claude' && !options.config.some(p=>norm(p)===norm(d)) &&
        !exists(join(d,'.credentials.json')) && !exists(join(d,'.claude.json'))){
      warn('Ambiguous .claude folder preserved: '+d);return
    }
    if (!standard && !['.claude.json','.credentials.json','history.jsonl'].some(n=>exists(join(d,n)))) {warn('Unrecognized Code config: '+d);return}
    codeProfile(d)
    for(const n of strings('settings.json|settings.local.json|.credentials.json|.last-update-result.json|.last-cleanup|mcp-needs-auth-cache.json')) add(join(d,n),'code settings')
    for(const n of strings('cache|telemetry|debug|statsig|shell-snapshots')) add(join(d,n),'cache',true)
    const dirs=[d,join(d,'backups')]
    if (standard) dirs.push(u)
    for (const base of dirs) if(exists(base)&&safe(base)) for(const n of names(base)) {
      if(!/^\.claude\.json(?:\.(?:backup|bak)(?:[.-]\d+)?)?$/.test(n)) continue
      const f=join(base,n),obj=json(f)
      if (!options.full && (!obj || obj.history?.length || Object.values(obj.projects||{}).some(v=>v?.history?.length))) warn('Mixed or unreadable settings preserved: '+f)
      else add(f,'code settings')
    }
  }
  const standard=join(u,'.claude')
  if(options.full){
    // Inspect only the current account’s local Claude temp directory.
    const temp=join(local,'Temp','claude')
    const leftover=(p,kind,signature)=>attempt(()=>{
      if(!exists(p)||!safe(p)||projectAncestor(p,u)||protectedTarget(p)) return
      const st=fs.lstatSync(p)
      if(!st.isFile()||st.nlink!==1) return
      if(signature){
        const buf=Buffer.alloc(512),fd=fs.openSync(p,'r')
        try{fs.readSync(fd,buf)}finally{fs.closeSync(fd)}
        if(!signature.test(buf.toString('utf8'))) return warn('Unrecognized file preserved: '+p)
      }
      add(p,kind)
    })
    if(env.ProgramData) leftover(join(env.ProgramData,'Claude','Logs','cowork-service.log'),'Cowork log',/CoworkVMService/i)
    leftover(join(local,'Claude-Data','README.txt'),'Desktop notice',/^This folder holds the data Claude keeps for this Windows account/)
    attempt(()=>{
      if(!exists(temp)||!safe(temp)) return
      if(projectMarker(temp)||projectAncestor(temp,u)) return
      const children=names(temp)
      if(!children.length) add(temp,'Empty app folder',true)
      for(const name of children){
        if(tempName.test(name)){add(join(temp,name),'Empty Claude temp folders',true);continue}
        if(sdkStateName.test(name))
          leftover(join(temp,name),'Temporary state',/^\s*\{\s*"sdk"\s*:/)
        else if(name==='s'){
          const scratch=join(temp,name)
          if(protectedTarget(scratch)) warn('Protected scratchpad path: '+scratch)
          else if(!exists(scratch)) warn('Unavailable scratchpad or broken link: '+scratch)
          else add(scratch,scratchKind,true)
        }
      }
    })
    for(const d of [join(local,'Claude'),join(roaming,'Claude'),join(local,'Claude-3p'),join(local,'Claude-Data','claude_pzs8sxrjxfjjc')])
      if(exists(d)&&safe(d)&&!names(d).length) add(d,'Empty app folder',true)
    for(const f of [join(u,'.cache','claude'),join(u,'.local','state','claude'),join(u,'.local','share','claude'),join(local,'claude-cli-nodejs')]){
      if(exists(f)&&!projectAncestor(f,u)) add(f,'App data',true)
    }
    for(const n of names(u)) if(/^\.claude\.json(?:\.(?:backup|bak)(?:[.-]\d+)?)?$/.test(n)) add(join(u,n),'code settings')
  }
  if(options.browser&&env.USERNAME&& !/[\\/:]/.test(env.USERNAME)){
    const bridge=join(local,'claude-mcp-browser-bridge-'+env.USERNAME)
    if(exists(bridge)&&!projectAncestor(bridge,u)) add(bridge,'App data',true)
  }
  attempt(()=>config(standard,true))
  if (!exists(standard) && exists(join(u,'.claude.json'))) {
    const f=join(u,'.claude.json'), obj=json(f)
    if(obj && !obj.history?.length && !Object.values(obj.projects||{}).some(v=>v?.history?.length)) add(f,'code settings')
    else warn('Mixed settings preserved: '+f)
  }
  for(const d of [env.CLAUDE_CONFIG_DIR,...options.config].filter(Boolean)) if(norm(d)!==norm(standard)) attempt(()=>config(d))
  for(const d of [join(roaming,'Claude'),join(local,'Claude'),join(local,'Claude-3p'),join(local,'Claude-Data','claude_pzs8sxrjxfjjc'),join(local,'Packages','Claude_pzs8sxrjxfjjc','LocalCache','Roaming','Claude')]) attempt(()=>profile(d))
  for (const d of options.desktop) attempt(()=>profile(d,true))
  add(join(local,'Claude','logs'),'cache',true)
  const logs=join(local,'claude-cli-nodejs','Cache')
  if(exists(logs)) attempt(()=>walk(logs,f=>{
    if(/^mcp-logs-[\w-]+$/i.test(basename(dirname(f))) && /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.jsonl$/.test(basename(f))) add(f,'MCP diagnostic log')
  },d=>!protectedName.test(basename(d))))
  versions(join(u,'.local','share','claude','versions'))
  const bins=[join(u,'.local','bin'),join(roaming,'npm'),env.NPM_CONFIG_PREFIX,...(env.PATH||'').split(';')].filter(Boolean)
  for(const raw of bins) attempt(()=>{
    const d=raw.replace(/^"|"$/g,'')
    if(!path.isAbsolute(d)||d.startsWith('\\\\')) return
    consider(join(d,'claude.exe'));npm(d)
  })
  const seen=new Set()
  function scan(d,depth) {
    if(!exists(d)||protectedTarget(d)||seen.has(norm(d))||!safe(d)||!fs.statSync(d).isDirectory()) return
    seen.add(norm(d))
    const files=names(d)
    if (projectMarker(d)) {warn('Project skipped: '+d);return}
    if(files.includes('node_modules')) npm(d)
    if((files.includes('claude_desktop_config.json') || files.includes('ant-device-registry.json')) &&
       (files.includes('Local State') || files.includes('claude-code-sessions') || files.includes('ant-did'))) profile(d)
    if(basename(d).toLowerCase()==='versions' && basename(dirname(d)).toLowerCase()==='claude') versions(d)
    for(const n of files) {
      const f=join(d,n)
      if (/^(claude|claude-code|claude-desktop)\.exe$/i.test(n)) consider(f)
      if(!depth || protectedName.test(n) || /^(node_modules|WindowsApps|Windows|AppData|Local Storage|IndexedDB|Cache|Code Cache|Network|\.local-share)$/i.test(n)) continue
      attempt(()=>{if(fs.lstatSync(f).isDirectory())scan(f,depth-1)})
    }
  }
  for(const d of [join(local,'Claude'),join(local,'Programs','Claude Code'),join(u,'.local','bin'),join(local,'Programs','Claude'),join(local,'Anthropic','Claude'),join(env.ProgramFiles,'Claude'),...inventory.roots]) attempt(()=>scan(d,4))
  for(const d of options.scan) {seen.clear();attempt(()=>scan(d,Infinity))}
  if(candidates.size) {
    const matches=identify([...candidates])
    for(const {path:f,kind} of matches) {
      if(!candidates.has(f)) continue
      candidates.delete(f)
      if(kind==='code') add(f,'binary')
      else {
        const d=dirname(f)
        if(exists(join(d,'resources','app.asar')) && /^app-\d+\.\d+\.\d+/i.test(basename(d))) add(d,'desktop install',true)
        else {
          add(f,'binary')
          if(exists(join(d,'resources','app.asar'))) {
            for(const n of ['app.asar','app.asar.unpacked/umber-finch.node','s-122.js']) add(join(d,'resources',n),'Desktop bundle')
          }
          warn('Review remaining Desktop installation files: '+d)
        }
      }
    }
    for(const f of candidates) warn('Unverified executable preserved: '+f)
  }
  for(const name of inventory.registered) warn('Review classic installer registration in Windows Installed apps: '+name)
  for(const item of inventory.packages) {
    const data=join(local,'Packages','Claude_pzs8sxrjxfjjc')
    if(protectedTarget(data)){warn('Protected package data: '+data);continue}
    attempt(()=>{
      if(exists(data)&&projectAncestor(data,u)) throw Error('Package inside project preserved: '+data)
      const occupied=inspectPackage(data)
      if(occupied) list.set(item.PackageFullName,{p:item.PackageFullName,kind:'MSIX',data,dest:join(local,'DeClaude-preserved-'+Date.now())})
      else list.set(item.PackageFullName,{p:item.PackageFullName,kind:'MSIX',data})
    })
  }
  for(const [id,item] of list) {
    if(item.kind!=='leveldb') continue
    try {
      if(inventory.running) throw Error('Close Claude and scan again')
      item.keys=await previewKeys(item.p)
      dbChecks.push(true)
      if(!item.keys.length) list.delete(id)
    } catch(e) {
      list.delete(id)
      dbChecks.push(false)
      warn('Could not inspect tracking keys in '+item.p+' - '+e.message)
    }
  }
  const items=[...list.values()]
  const result={items:items.filter(i=>!items.some(j=>j.dir && j!==i && inside(i.p,j.p))),warnings:[...warnings]}
  if(options.full){
    const parents=[...desktop].filter(d=>[join(local,'Claude'),join(roaming,'Claude'),join(local,'Claude-3p'),join(local,'Claude-Data','claude_pzs8sxrjxfjjc')].some(x=>norm(x)===d))
    for(const item of result.items) {
      item.prune=parents.filter(d=>inside(item.p,d)&&!protectedTarget(d))
      if(item.kind==='Local Storage') item.prune.unshift(dirname(item.p))
      if([scratchKind,'Temporary state','Empty Claude temp folders'].includes(item.kind)&&!protectedTarget(dirname(item.p)))
        item.prune.push(dirname(item.p))
    }
  }
  if(options.lockCheck) Object.assign(result,{dbPaths,profiles,dbChecks})
  return result
}

function processLabel(proc) {
  return proc.name+' (PID '+proc.id+') '+(proc.path||'path unavailable')
}
async function scanMachine(options,extraRoots=[],bridge=win,env=process.env) {
  if(options.repair){
    if(options.cursor||options.full||options.browser||options.database||options.stopClaude||['desktop','config','scan','protect'].some(k=>options[k]?.length))
      throw Error('Run Cowork repair separately from all other cleanup options.')
    const state=bridge('repairCheck')
    return {running:false,blockers:[],warnings:state.warning?[state.warning]:[],items:state.package?[{
      kind:'Cowork repair (admin)',p:'CoworkVMService - '+state.package+' ('+state.count+' registry entries)',target:state.package
    }]:[]}
  }
  const inventory=bridge('inventory')
  inventory.roots.push(...extraRoots)
  const result=await plan(env,inventory,{...options,lockCheck:true},fs=>bridge('identify',JSON.stringify(fs))||[])
  const candidates=new Set()
  for(const item of [...result.items,...result.dbPaths.map(p=>({p,kind:'leveldb'}))]){
    if(item.kind==='MSIX') continue
    try {walk(item.p,f=>candidates.add(f))} catch(e){result.warnings.push(e.message)}
  }
  const processes=new Map()
  for(const owner of inventory.processes||[]){
    if(owner.allowed) processes.set(owner.id,owner)
    else result.warnings.push('Unverified process left running: '+processLabel(owner))
  }
  const retained=new Set()
  if(candidates.size){
    const files=[...candidates]
    for(let i=0;i<files.length;i+=10000){
      const locks=bridge('locks',JSON.stringify(files.slice(i,i+10000)))||[]
      for(const {file,owner} of locks){
        result.warnings.push('Locked: '+file+' - '+processLabel(owner))
        if(owner.allowed) processes.set(owner.id,owner)
        else for(const item of result.items) if(item.kind!=='MSIX' && inside(file,item.p)) retained.add(item)
      }
    }
  }
  result.items=result.items.filter(i=>!retained.has(i))
  if(options.full||options.browser){
    const extra=bridge('residue',JSON.stringify({full:!!options.full,browser:!!options.browser}))
    result.warnings.push(...extra.warnings)
    for(const item of extra.items){
      if(item.kind==='Browser bridge'?!options.browser:!options.full) continue
      if(!extra.admin && item.kind.endsWith('(admin)')){
        result.warnings.push('Requires administrator: '+item.p)
        continue
      }
      result.items.push({...item,windows:true})
    }
  }
  result.blockers=[...processes.values()]
  result.running=Boolean(inventory.running||result.blockers.length)
  if(result.running && !result.blockers.length) result.warnings.push('Close remaining Claude sessions manually and scan again.')
  return result
}
async function unlockAndRescan(preview,options,bridge=win,env=process.env) {
  if(!preview.blockers.length||preview.blockers.some(p=>!p.allowed||!p.path||!p.started)) throw Error('No verified processes to close')
  const roots=preview.blockers.map(p=>dirname(p.path))
  bridge('stop',JSON.stringify(preview.blockers))
  const next=await scanMachine(options,roots,bridge,env)
  next.warnings.unshift('Rechecked installation paths after closing Claude: '+[...new Set(roots)].join(', '))
  return next
}
function preservePackage(p, destination) {
  if(!exists(p)) return
  const files=[]
  walk(p,(f,s)=>{
    if (s.nlink>1) throw Error('Shared file in package: '+f)
    files.push(f)
  })
  if (!files.length) return
  if (!destination) throw Error('New package data detected. Scan again.')
  if (!safe(dirname(destination)) || inside(destination,p)) throw Error('Unsafe backup location')
  fs.mkdirSync(destination)
  const hash=f=>{
    const crypto=require('node:crypto'), h=crypto.createHash('sha256')
    const fd=fs.openSync(f,'r'), block=Buffer.alloc(1024*1024)
    try {let n;while((n=fs.readSync(fd,block))>0) h.update(block.subarray(0,n))}
    finally {fs.closeSync(fd)}
    return h.digest('hex')
  }
  for(const f of files) {
    const target=join(destination,path.relative(p,f))
    fs.mkdirSync(dirname(target),{recursive:true})
    fs.copyFileSync(f,target,fs.constants.COPYFILE_EXCL)
    if(hash(f)!==hash(target)) throw Error('Backup verification failed for '+f)
  }
  console.log('Verified backup saved at '+destination)
}
async function apply(items,removePackage,bridge=win,completed=[]) {
  let errors=0
  for(const item of items) {
    const {p,kind,dir}=item
    try {
      if(kind==='Cowork repair (admin)'){
        const report=bridge('repairApply',item.target)
        if(!report?.backup||!report.restart) throw Error('Unexpected repair result. Rescan.')
        console.log('Registration removed. Restart Windows and rescan to verify. Backup: '+report.backup)
        continue
      }
      if(item.windows){
        bridge('cleanResidue',JSON.stringify({id:item.id,target:item.target,kind}))
      }else if(kind==='MSIX') {
        if(errors) throw Error('Earlier errors, skipping package removal')
        if(inspectPackage(item.data)&&!item.dest) throw Error('New package data. Scan again.')
        preservePackage(item.data,item.dest)
        removePackage(p)
      } else {
        if([scratchKind,'Temporary state','Desktop notice','Cowork log','Empty Claude temp folders','Empty app folder'].includes(kind)&&projectAncestor(p,require('node:os').homedir()))
          throw Error('Project marker appeared after preview')
        const snapshot=guard(p,kind)
        const s=fs.statSync(p)
        if(s.ino!==item.ino || s.isDirectory()!==dir || s.mtimeMs!==item.mtime || s.size!==item.size)
          throw Error('Changed since preview: '+p)
        if(kind==='Local Storage'){
          if(!item.dest || !names(p).length) throw Error('Cannot back up empty or unidentified Local Storage')
          preservePackage(p,item.dest)
          guard(p,kind)
          if(names(p).length!==names(item.dest).length || names(p).some(n=>!fs.readFileSync(join(p,n)).equals(fs.readFileSync(join(item.dest,n)))))
            throw Error('Storage changed during backup. Original preserved.')
        }
        if(kind==='leveldb') {
          const count=await cleanDB(p,item.keys)
          console.log('Removed '+count+' tracking key'+(count===1?'':'s')+' and checked other records: '+p)
          completed.push(item)
          continue
        }
        if(kind===scratchKind) removeScratch(p,item.snapshot,snapshot)
        else if(kind==='Empty scratch folders'||kind==='Empty Claude temp folders'){
          if(!Array.isArray(snapshot)||JSON.stringify(snapshot)!==JSON.stringify(item.snapshot))
            throw Error('Workspace changed since preview')
          // Nonrecursive removal leaves any newly created content intact.
          for(const f of snapshot.reverse()){
            if(!safe(f)||!inside(f,p)) throw Error('Workspace path changed')
            fs.rmdirSync(f)
          }
        }
        else if(kind==='Empty app folder') fs.rmdirSync(p)
        else if(dir) fs.rmSync(p,{recursive:true})
        else fs.unlinkSync(p)
        if(exists(p)) throw Error('Removal failed: '+p)
      }
      for(const d of item.prune||[]) if(exists(d)&&safe(d)&&!names(d).length) fs.rmdirSync(d)
      completed.push(item)
      console.log('Removed '+p)
    } catch(e) {errors++;console.error('Skipped '+p+' | '+e.message)}
  }
  return errors
}
function privacyReport(result,options={},env=process.env) {
  const cursorRoot=options.cursor?join(env.USERPROFILE,'.cursor','extensions'):null
  let protectedCursor=false
  if(cursorRoot){
    try{
      protectedCursor=(options.protect||[]).some(r=>inside(cursorRoot,r)||inside(r,cursorRoot)) ||
        !safe(cursorRoot)||projectAncestor(cursorRoot,env.USERPROFILE)
    }catch{protectedCursor=true}
  }
  return require('./privacy.cjs').inspect(result,{safe,projectMarker,trackingFamily,protectedName,source,cursorRoot,protectedCursor})
}
function indicators(items) {
  return privacyReport({items}).hits.filter(h=>['Sift','Umber Finch','Glistening Summit'].includes(h))
}
// A fresh read-only plan never reuses a user's consent to apply the first plan.
async function verifyCleanup(options,completed,previous=[],scan=scanMachine,errors=0){
  const summary=['Completed actions: '+completed.length,'Cleanup errors: '+errors]
  try{
    const next=await scan({...options,apply:false,yes:false,stopClaude:false})
    const report=privacyReport(next,options)
    for(const label of previous){
      summary.push(label+' | '+(report.hits.includes(label)?'Still observed':'No longer observed (not proof of erasure)'))
    }
    let absent=0,remaining=0,unknown=0
    for(const item of completed){
      if(item.windows||item.kind==='MSIX'||item.kind==='leveldb'){
        if(next.items.some(i=>i.kind===item.kind&&i.p===item.p)) remaining++
        else unknown++
        continue
      }
      try{
        if(fs.lstatSync(item.p,{throwIfNoEntry:false})) remaining++
        else absent++
      }catch{unknown++}
    }
    return [...summary,'Removed paths verified absent: '+absent,'Still present or offered again: '+remaining,
      'Other actions without path verification: '+unknown,'Actions offered on rescan: '+next.items.length,...report.lines]
  }catch{return [...summary,'Verification incomplete. Run a fresh scan.']}
}
function checkDestination(file){
  if(!file||!safe(dirname(resolve(file)))||fs.existsSync(file)||!/^[^:]+\.txt$/i.test(basename(file)))
    throw Error('Choose a new local .txt report path.')
}
function saveReport(file,lines){
  checkDestination(file)
  fs.writeFileSync(file,lines.join('\n')+'\n',{flag:'wx',mode:0o600})
}
async function main() {
  if(process.platform!=='win32') throw Error('This edition supports Windows only.')
  const {values:o}=parseArgs({options:{
    cursor:{type:'boolean'},report:{type:'string'},repair:{type:'boolean'},browser:{type:'boolean'},full:{type:'boolean'},database:{type:'boolean'},stopClaude:{type:'boolean'},
    protect:{type:'string',multiple:true,default:[]},scan:{type:'string',multiple:true,default:[]},desktop:{type:'string',multiple:true,default:[]},
    config:{type:'string',multiple:true,default:[]},apply:{type:'boolean'},yes:{type:'boolean'}
  }})
  if(o.yes&&!o.apply) throw Error('--yes requires --apply')
  for(const d of [...o.scan,...o.desktop,...o.config,...o.protect]) {
    if(!safe(d)||!fs.statSync(d).isDirectory()||dirname(d)===d) throw Error('Use an absolute local folder, not a drive root or link: '+d)
  }
  if(o.report && o.repair) throw Error('Privacy reports are unavailable during service repair.')
  const publish=lines=>{
    console.log(lines.join('\n'))
    if(o.report) saveReport(o.report,lines)
  }
  if(o.report!==undefined) checkDestination(o.report)
  let previous=[]
  let result=await scanMachine(o)
  if(result.blockers.length){
    console.log('Verified Claude processes:',result.blockers.map(processLabel).join('\n'))
    if(o.stopClaude && o.apply){
      if(!o.yes){
        const rl=createInterface({input:process.stdin,output:process.stdout})
        try {if((await rl.question('Unsaved work may be lost. Type STOP to close these Claude processes, force if needed and rescan: '))!=='STOP') return}
        finally {rl.close()}
      }
      result=await unlockAndRescan(result,o)
    }
  }
  console.log('\nDeClaude | '+(o.apply?'REVIEW BEFORE REMOVAL':'READ-ONLY PREVIEW'))
  for(const {p,kind,dest,keys,snapshot} of result.items) {
    console.log('  '+(kind==='leveldb'?keyAction(keys):kind)+'  '+p)
    if(kind===scratchKind) console.log('  '+scratchDetail(snapshot))
    if(dest) console.log('  Verified backup required before removal: '+dest)
  }
  if(o.repair) console.log('Only orphaned Cowork service registrations are checked. Repair backs up the keys. Restart Windows manually after repair.')
  if(o.repair){
    if(!result.items.length&&!result.warnings.length) console.log('CoworkVMService is absent.')
  }else{
    const report=privacyReport(result,o)
    previous=report.hits
    if(o.apply&&result.items.length) console.log(report.lines.join('\n'))
    else publish(report.lines)
    console.log('Matches do not establish execution. Compressed or encrypted data can hide markers.')
  }
  for(const warning of result.warnings) console.warn('Review: '+warning)
  console.log(result.items.length+' actions, '+result.warnings.length+' items for review.')
  if(result.running) console.warn('Close Claude Desktop and Claude Code before cleanup.')
  if(o.full) console.warn('Full cleanup includes global Claude history, plugins, skills and generated workspaces. These are not backed up.')
  if(o.database) console.warn('Local Storage removal includes all records after a verified backup.')
  if(!o.apply || !result.items.length) return
  if(result.running) throw Error('Claude is running.')
  if(!o.yes) {
    const rl=createInterface({input:process.stdin,output:process.stdout})
    try {if((await rl.question(o.repair?'Back up and remove verified orphan service registrations. Type REMOVE to continue: ':'Permanent removal, including local sign-in and settings. Type REMOVE to continue: '))!=='REMOVE') return}
    finally {rl.close()}
  }
  if(!o.repair&&win('inventory').running) throw Error('Claude is running.')
  const completed=[]
  const errors=await apply(result.items,p=>win('remove',p),win,completed)
  console.log('Completed with '+errors+' errors. Review any skipped paths above.')
  if(errors) process.exitCode=1
  if(!o.repair) publish(await verifyCleanup(o,completed,previous,scanMachine,errors))
}
module.exports={scratchKind,scratchDetail,saveReport,privacyReport,verifyCleanup,scanMachine,unlockAndRescan,processLabel,keyAction,indicators,plan,apply,trackerKey,cleanDB,preservePackage,guard,win}
if(require.main===module) main().catch(e=>{console.error(e.message);process.exitCode=1})
