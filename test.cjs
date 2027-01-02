'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join,dirname}=require('node:path')
const {ClassicLevel}=require('classic-level')
const {plan,apply,trackerKey,win}=require('./declaude.cjs')
function fixture(t) {
  const root=fs.mkdtempSync(join(fs.realpathSync.native(require('node:os').tmpdir()),'declaude-test-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const home=join(root,'user'),local=join(home,'local'),app=join(home,'roaming')
  const env={USERPROFILE:home,LOCALAPPDATA:local,APPDATA:app,ProgramFiles:join(root,'Programs'),PATH:''}
  const inventory={packages:[],registered:[],roots:[]}
  const options={desktop:[],config:[],scan:[]}
  const identify=files=>files.filter(p=>fs.readFileSync(p,'utf8')==='fake code').map(path=>({path,kind:'code'}))
  function put(p,content='test'){fs.mkdirSync(dirname(p),{recursive:true});fs.writeFileSync(p,content);return p}
  const desktop=join(local,'Claude-Data','claude_pzs8sxrjxfjjc')
  return {root,home,local,desktop,env,inventory,options,put,scan:()=>plan(env,inventory,options,identify)}
}
test('preview, targeted settings and cache removal, preservation, repeat run',async t=>{
  const {home,desktop,put,scan}=fixture(t)
  const keep=[put(join(home,'.claude','projects','x','log.jsonl')),put(join(home,'.claude','history.jsonl')),
    put(join(desktop,'local-agent-mode-sessions','abc','main.py')),put(join(desktop,'claude-code-sessions','chat.jsonl')),
    put(join(desktop,'IndexedDB','untouched')),put(join(home,'.claude.json'),'{"projects":{"a":{"history":["keep"]}}}')]
  const remove=[put(join(home,'.claude','settings.json')),put(join(desktop,'ant-did')),put(join(desktop,'Network','Cookies')),
    put(join(desktop,'Cache','s-122.js')),put(join(desktop,'umber-finch.node')),put(join(home,'.local','bin','claude.exe'),'fake code')]
  const result=await scan()
  assert.ok(remove.every(fs.existsSync))
  assert.equal(await apply(result.items),0)
  assert.ok(remove.every(f=>!fs.existsSync(f)))
  assert.ok(keep.every(fs.existsSync))
  assert.equal((await scan()).items.length,0)
})
test('custom paths, registry, PATH, unknown binaries, npm and project boundaries',async t=>{
  const {root,put,inventory,env,options,scan}=fixture(t)
  inventory.roots=[join(root,'registry')]
  env.PATH=join(root,'tools')
  options.scan=[join(root,'custom')]
  options.desktop=[join(root,'moved profile')]
  env.CLAUDE_CONFIG_DIR=join(root,'moved-config')
  put(join(env.CLAUDE_CONFIG_DIR,'history.jsonl'))
  put(join(options.desktop[0],'ant-did'))
  const pkg=join(env.PATH,'node_modules','@anthropic-ai','claude-code')
  put(join(pkg,'package.json'),'{"name":"@anthropic-ai/claude-code"}')
  const del=[put(join(pkg,'cli.js')),put(join(env.PATH,'claude.cmd'),'node_modules/@anthropic-ai/claude-code/cli.js'),
    put(join(options.desktop[0],'Cache','test')),put(join(env.CLAUDE_CONFIG_DIR,'settings.json')),
    ...[inventory.roots[0],env.PATH,join(options.scan[0],'a','b')].map(d=>put(join(d,'claude.exe'),'fake code'))]
  const keep=[put(join(options.scan[0],'random','claude.exe')),put(join(options.scan[0],'repo','.git','config')),
    put(join(options.scan[0],'repo','claude.exe'),'fake code'),put(join(options.scan[0],'repo','.claude','settings.json'))]
  assert.equal(await apply((await scan()).items),0)
  assert.ok(keep.every(fs.existsSync))
  assert.ok(del.every(f=>!fs.existsSync(f)))
})
test('nested source, directory junction and changed targets are protected',async t=>{
  const {root,desktop,put,scan}=fixture(t)
  put(join(desktop,'ant-did'))
  const code=put(join(desktop,'Cache','main.py'))
  const outside=put(join(root,'outside','files'))
  fs.symlinkSync(dirname(outside),join(desktop,'Network'),'junction')
  const settings=put(join(desktop,'config.json'))
  const result=await scan()
  assert.ok(result.warnings.length>=2)
  fs.appendFileSync(settings,'changed')
  assert.equal(await apply(result.items),1)
  assert.ok([settings,code,outside].every(fs.existsSync))
})
test('real LevelDB with mixed origins, binary values, and similar names',async t=>{
  const {desktop,put,scan}=fixture(t)
  fs.mkdirSync(join(desktop,'claude-code-sessions'),{recursive:true})
  const p=join(desktop,'Local Storage','leveldb')
  fs.mkdirSync(p,{recursive:true})
  const open=()=>new ClassicLevel(p,{keyEncoding:'buffer',valueEncoding:'buffer'})
  const db=open(), key=(name,origin='claude.ai')=>Buffer.from('_https://'+origin+'\0\x01'+name)
  const keep=[key('cai_glistening_summit.next','example.com'),key('history'),key('project-sift'),key('sifter')]
  const drop=[key('cai_glistening_summit.next'),key('umber_finch'),key('_sift_session_id')]
  for(const k of [...keep,...drop]) await db.put(k,Buffer.from([1,0,254]))
  await db.close()
  assert.ok(drop.every(trackerKey))
  const snapshot=()=>fs.readdirSync(p).map(n=>[n,fs.readFileSync(join(p,n))])
  const before=snapshot()
  const preview=await scan()
  assert.deepEqual(snapshot(),before)
  assert.equal(preview.items.length,1)
  assert.equal(preview.items[0].keys.length,3)
  assert.deepEqual(require('./declaude.cjs').indicators(preview.items).sort(),['Glistening Summit','Sift','Umber Finch'])
  assert.equal(await apply(preview.items),0)
  assert.deepEqual(await scan(),{items:[],warnings:[]})
  assert.deepEqual(await scan(),{items:[],warnings:[]})
  const check=open()
  assert.equal((await check.iterator().all()).length,keep.length)
  for(const k of keep) assert.deepEqual(await check.get(k),Buffer.from([1,0,254]))
  await check.close()
})
test('MSIX data copied before mocked uninstall',async t=>{
  const {inventory,local,put,scan}=fixture(t)
  inventory.packages.push({PackageFullName:'Claude_test',InstallLocation:''})
  put(join(local,'Packages','Claude_pzs8sxrjxfjjc','LocalState','history.jsonl'))
  const {items}=await scan()
  let called=false
  assert.equal(await apply(items,name=>{
    assert.equal(name,'Claude_test')
    assert.ok(fs.existsSync(join(items[0].dest,'LocalState','history.jsonl')))
    called=true
  }),0)
  assert.ok(called)
})
test('Windows metadata rejects an unrelated real executable',{skip:process.platform!=='win32'},()=>{
  assert.deepEqual(win('identify',JSON.stringify([process.execPath])),[])
})
test('cache signatures crossing block boundaries and unrelated projects',async t=>{
  const {desktop,put,scan,home}=fixture(t)
  put(join(desktop,'ant-did'))
  put(join(desktop,'Cache','sqldb2'),'x'.repeat(512*1024-5)+'S-122.js cai_glistening_summit.next')
  put(join(home,'projects','notes.txt'),'umber-finch')
  const {indicators}=require('./declaude.cjs')
  assert.deepEqual(indicators((await scan()).items).sort(),['Glistening Summit','Sift'])
  put(join(desktop,'Cache','data_1'),'umber_finch')
  assert.equal(indicators((await scan()).items).length,3)
})
test('nested manifest and project source under custom scan root are retained',async t=>{
  const {options,root,put,scan}=fixture(t)
  options.scan=[join(root,'apps')]
  put(join(root,'apps','a','package.json'),'{}')
  put(join(root,'apps','a','claude.exe'),'fake code')
  put(join(root,'apps','a','claude_desktop_config.json'))
  put(join(root,'apps','a','config.json'))
  put(join(root,'apps','a','Cache','index.js'))
  put(join(root,'apps','a','node_modules','@anthropic-ai','claude-code','package.json'),'{"name":"@anthropic-ai/claude-code"}')
  assert.equal((await scan()).items.length,0)
})
test('desktop cleanup accepts only reviewed IDs and preserves plan order',()=>{
  const {select}=require('./desktop.cjs')
  const rows=[{p:'one'},{p:'two'},{p:'three'}]
  for(const ids of [[3],[-1],[0,0],['0'],[],[1.2],null]) assert.throws(()=>select(rows,{ids,confirm:'REMOVE'}))
  assert.throws(()=>select(rows,{ids:[1]}))
  assert.deepEqual(select(rows,{ids:[2,0],confirm:'REMOVE'}),[rows[0],rows[2]])
})

test('unreadable LevelDB warns without offering deletion',async t=>{
  const {desktop,put,scan}=fixture(t)
  fs.mkdirSync(join(desktop,'claude-code-sessions'),{recursive:true})
  const p=put(join(desktop,'Local Storage','leveldb','CURRENT'),'broken')
  const result=await scan()
  assert.equal(result.items.length,0)
  assert.match(result.warnings[0],/Could not inspect tracking keys/)
  assert.equal(fs.readFileSync(p,'utf8'),'broken')
})
test('full cleanup removes global data but preserves generated Git repos but keeps nested project settings and tools',async t=>{
  const {home,root,put,scan,options,env}=fixture(t)
  const global=join(home,'.claude'),project=join(root,'Claude','my-project')
  const keep=[put(join(project,'README.md')),put(join(project,'.git','config')),put(join(project,'.claude','settings.json')),
    put(join(project,'.claude','history.jsonl')),put(join(root,'Claude','tools','platformio.exe'))]
  put(join(global,'history.jsonl'))
  put(join(global,'projects','example','records.jsonl'))
  put(join(global,'projects','example','memory','MEMORY.md'))
  keep.push(put(join(global,'plugins','marketplaces','sample','.git','config')))
  put(join(global,'skill-workspaces','generated','repo','.git','config'))
  keep.push(put(join(global,'skill-workspaces','generated','repo','sample.py')))
  env.CLAUDE_CONFIG_DIR=join(project,'.claude')
  options.scan=[dirname(project)]
  assert.ok(!(await scan()).items.some(i=>i.p===global))
  options.full=true
  const result=await scan()
  assert.ok(result.items.some(i=>i.p===join(global,'history.jsonl')))
  assert.equal(await apply(result.items),0)
  assert.ok(!fs.existsSync(join(global,'history.jsonl')))
  for(const f of keep) assert.equal(fs.readFileSync(f,'utf8'),'test')
})
test('explicit project dependency prevents deleting global plugin directory',async t=>{
  const {home,put,scan,options,root}=fixture(t)
  const project=join(root,'repo')
  const plugin=put(join(home,'.claude','plugins','tools','utility.js'))
  put(join(project,'.claude','settings.json'),'{"path":"~/.claude/plugins/tools/utility.js"}')
  const history=put(join(home,'.claude','history.jsonl'))
  options.full=true
  options.protect=[project]
  const result=await scan()
  assert.ok(result.warnings.some(w=>w.includes('dependency')))
  assert.equal(await apply(result.items),0)
  assert.ok(fs.existsSync(plugin))
  assert.ok(!fs.existsSync(history))
})
test('entire database requires opt-in and a verified backup before deletion',async t=>{
  const {desktop,put,scan,options}=fixture(t)
  fs.mkdirSync(join(desktop,'claude-code-sessions'),{recursive:true})
  const p=join(desktop,'Local Storage','leveldb')
  fs.mkdirSync(p,{recursive:true})
  const db=new ClassicLevel(p)
  await db.put('keep','user data')
  await db.close()
  options.full=true
  assert.ok(!(await scan()).items.some(x=>x.p===p))
  options.database=true
  const action=(await scan()).items.find(x=>x.p===p)
  assert.equal(action.kind,'Local Storage')
  put(join(action.dest,'existing'))
  assert.equal(await apply([action]),1)
  assert.ok(fs.existsSync(p))
  const next=(await scan()).items.find(x=>x.p===p)
  assert.equal(await apply([next]),0)
  assert.ok(!fs.existsSync(p))
  const copy=new ClassicLevel(next.dest,{createIfMissing:false})
  try{assert.equal(await copy.get('keep'),'user data')}finally{await copy.close()}
})
test('Restart Manager identifies a real sharing violation without closing the unrelated owner',{skip:process.platform!=='win32'},async t=>{
  const {put,root}=fixture(t)
  const f=put(join(root,'locked.txt'))
  const child=require('node:child_process').spawn('powershell.exe',['-NoProfile','-Command',
    "$s=[IO.File]::Open($env:DECL_TEST,'Open','Read','None');[Console]::WriteLine('ready');[void][Console]::ReadLine();$s.Dispose()"],
    {env:{...process.env,DECL_TEST:f},windowsHide:true})
  try{
    await require('node:events').once(child.stdout,'data')
    const locks=win('locks',JSON.stringify([f]))
    const proc=locks.find(l=>l.owner.id===child.pid).owner
    assert.equal(proc.allowed,false)
    assert.throws(()=>win('stop',JSON.stringify([proc])),/unverified/)
    assert.equal(child.exitCode,null)
  }finally{
    const done=require('node:events').once(child,'exit')
    child.stdin.end('\n')
    await done
  }
})
test('confirmed shutdown rescans the executable path and discovers only recognized binaries',async t=>{
  const {root,put,inventory,env,options}=fixture(t)
  const {unlockAndRescan}=require('./declaude.cjs')
  const dir=join(root,'new location'),exe=put(join(dir,'claude.exe'))
  const extra=put(join(dir,'previous','claude.exe'))
  const keep=put(join(dir,'README.md'))
  let stopped=false
  const bridge=(mode,input)=>{
    if(mode==='stop'){stopped=true;return}
    if(mode==='inventory') return {...inventory,roots:[]}
    if(mode==='identify') return JSON.parse(input).map(path=>({kind:'code',path}))
    if(mode==='locks') return []
    throw Error(mode)
  }
  const proc={id:123,path:exe,started:'abc',allowed:false}
  await assert.rejects(unlockAndRescan({blockers:[proc]},options,bridge,env))
  assert.equal(stopped,false)
  const next=await unlockAndRescan({blockers:[{...proc,allowed:true}]},options,bridge,env)
  assert.ok(stopped)
  assert.deepEqual(next.items.map(i=>i.p).sort(),[exe,extra].sort())
  assert.ok(fs.existsSync(keep)&&fs.existsSync(exe))
})
test('standalone config removal skips a Markdown project and explicit exclusions',async t=>{
  const {root,put,options,scan}=fixture(t)
  const project=join(root,'Notes'),app=join(root,'preferences','.claude')
  const a=put(join(project,'README.md')),b=put(join(project,'.claude','history.jsonl'))
  put(join(app,'history.jsonl'))
  const protect=join(root,'exempt')
  const c=put(join(protect,'.claude','history.jsonl'))
  options.full=true
  options.config=[dirname(b),app,dirname(c)]
  options.protect=[protect]
  const preview=await scan()
  assert.deepEqual(preview.items.map(i=>i.p),[app])
  assert.equal(await apply(preview.items),0)
  assert.ok([a,b,c].every(fs.existsSync))
})

test('full cleanup only removes empty scratch directories and preserves Git metadata',async t=>{
  const {desktop,options,scan,put}=fixture(t)
  const pointer=put(join(desktop,'git-shadow','a'.repeat(64),'shadow-of'))
  const scratch=join(desktop,'scratch-workspaces')
  fs.mkdirSync(join(scratch,'01234567-aaaa-aaaa-aaaa-0123456789ab'),{recursive:true})
  assert.equal((await scan()).items.length,0)
  options.full=true
  const items=(await scan()).items
  assert.deepEqual(items.map(i=>i.kind),['Empty scratch folders'])
  assert.equal(await apply(items),0)
  assert.ok(fs.existsSync(pointer)&&!fs.existsSync(scratch))
})
test('new scratch files and unrecognized directories are preserved',async t=>{
  const {desktop,options,scan,put}=fixture(t)
  options.full=true
  const scratch=join(desktop,'scratch-workspaces')
  fs.mkdirSync(scratch,{recursive:true})
  const items=(await scan()).items
  assert.equal(items.length,1)
  const note=put(join(scratch,'notes.md'))
  assert.equal(await apply(items),1)
  assert.equal((await scan()).items.length,0)
  assert.ok(fs.existsSync(note))
  fs.unlinkSync(note)
  fs.mkdirSync(join(scratch,'my-project'))
  assert.equal((await scan()).items.length,0)
})

test('Full cleanup leaves Git objects, other apps, backup and unverified files alone',async t=>{
  const {root,local,env,options,scan,put}=fixture(t)
  env.ProgramData=join(root,'ProgramData')
  const temp=join(local,'Temp','claude')
  const files=[
    put(join(temp,'cache-break-state-00112233-0000-0000-0000-000000000000.json'),'{"sdk":{}}'),
    put(join(local,'Claude-Data','README.txt'),'This folder holds the data Claude keeps for this Windows account'),
    put(join(env.ProgramData,'Claude','Logs','cowork-service.log'),'starting CoworkVMService')
  ]
  const keep=[put(join(temp,'s','scratchpad','repo','.git','objects','a')),
    put(join(temp,'cache-break-state-00112233-0000-0000-0000-000000000001.json'),'{"other":true}'),
    put(join(local,'copilot','marketplaces','anthropics-claude-plugins-official','README.md')),
    put(join(local,'Packages','Elgato','Claude.bmp')),put(join(local,'DeClaude-preserved-backup','CURRENT')),
    put(join(local,'Google','Chrome','User Data','Default','Preferences'))]
  assert.equal((await scan()).items.length,0)
  options.full=true
  options.protect=[env.ProgramData]
  assert.ok(!(await scan()).items.some(i=>i.p===files[2]))
  options.protect=[]
  const result=await scan()
  assert.deepEqual(result.items.map(i=>i.p).sort(),files.sort())
  assert.equal(await apply(result.items),0)
  assert.ok(keep.every(f=>fs.existsSync(f)))
  assert.equal((await scan()).items.length,0)
})
test('browser bridges require opt-in and machine removals require admin',async t=>{
  const {env,inventory,options}=fixture(t)
  const {scanMachine}=require('./declaude.cjs')
  const items=['Browser bridge','Disabled service (admin)','Outbound rule (admin)','Claude registration'].map(kind=>({kind,p:kind,id:kind,target:'test'}))
  let admin=false
  const calls=[]
  function bridge(mode,input){
    if(mode==='inventory') return inventory
    if(mode==='residue') return {items,warnings:[],admin}
    if(mode==='cleanResidue'){calls.push(JSON.parse(input).id);return}
    throw Error(mode)
  }
  const scan=()=>scanMachine(options,[],bridge,env)
  assert.equal((await scan()).items.length,0)
  options.full=true
  assert.deepEqual((await scan()).items.map(i=>i.kind),['Claude registration'])
  admin=true
  assert.equal((await scan()).items.length,3)
  options.full=false
  options.browser=true
  const result=await scan()
  assert.equal(await apply(result.items,null,bridge),0)
  assert.deepEqual(calls,['Browser bridge'])
})
test('helper requires confirmation, scopes removals and pins the Claude extension ID',async()=>{
  const controls={},calls=[]
  const vm=require('node:vm')
  const context={document:{getElementById:name=>controls[name]??={}},confirm:()=>false,chrome:{
    browsingData:{remove:(where,types)=>calls.push({where,types})},
    permissions:{request:()=>true,remove:()=>true},
    management:{get:id=>({id,name:'Claude',type:'extension'}),uninstall:(id,opts)=>calls.push({id,opts})}
  }}
  vm.runInNewContext(fs.readFileSync(join(__dirname,'browser','helper.js'),'utf8'),context)
  await controls.clear.onclick()
  assert.equal(calls.length,0)
  context.confirm=()=>true
  await controls.clear.onclick()
  assert.deepEqual([...calls[0].where.origins],['https://claude.ai'])
  assert.ok(!calls[0].types.history&&!calls[0].types.passwords)
  controls.extra.checked=true
  await controls.clear.onclick()
  assert.deepEqual([...calls[1].where.origins],['https://claude.ai','https://anthropic.com','https://www.anthropic.com'])
  await controls.check.onclick()
  assert.equal(calls.length,2)
  await controls.remove.onclick()
  assert.equal(calls[2].id,'fcoeoabgfenejglbffodgkkbkcdhcgfn')
  assert.equal(calls[2].opts.showConfirmDialog,true)
})

test('new Git data vetoes package uninstall after preview',async t=>{
  const {inventory,local,put,scan}=fixture(t)
  inventory.packages.push({PackageFullName:'Claude_test',InstallLocation:''})
  const data=join(local,'Packages','Claude_pzs8sxrjxfjjc')
  put(join(data,'LocalState','history.jsonl'))
  const {items}=await scan()
  const git=put(join(data,'nested','.git','config'))
  let called=false
  assert.equal(await apply(items,()=>{called=true}),1)
  assert.equal(called,false)
  assert.ok(fs.existsSync(git))
  assert.equal((await scan()).items.length,0)
})
test('browser bridge files stay out of Full cleanup unless explicitly requested',async t=>{
  const {local,put,scan,env,options}=fixture(t)
  env.USERNAME='example'
  const dir=join(local,'claude-mcp-browser-bridge-example')
  put(join(dir,'current.log'))
  options.full=true
  assert.equal((await scan()).items.length,0)
  options.browser=true
  const {items}=await scan()
  assert.deepEqual(items.map(i=>i.p),[dir])
  const marker=put(join(dir,'sub','.git','HEAD'))
  assert.equal(await apply(items),1)
  assert.ok(fs.existsSync(marker))
})
test('Cowork repair isolates the service, reuses preview identity and reports pending restart',async()=>{
  const {scanMachine}=require('./declaude.cjs')
  const calls=[]
  let state={package:'Claude_1.2.3.4_x64__pzs8sxrjxfjjc',count:2}
  const bridge=(mode,input)=>{
    calls.push(mode)
    if(mode==='repairCheck') return state
    if(mode==='repairApply'){
      assert.equal(input,state.package)
      return {backup:'fixture',restart:true}
    }
    throw Error('Unexpected cleanup scope')
  }
  for(const opt of [{full:true},{browser:true},{database:true},{scan:['folder']},{stopClaude:true}])
    await assert.rejects(scanMachine({...opt,repair:true},[],bridge),/separately/)
  const scan=()=>scanMachine({repair:true},[],bridge)
  const {items}=await scan()
  assert.equal(items.length,1)
  assert.equal(await apply(items,null,bridge),0)
  assert.deepEqual(calls,['repairCheck','repairApply'])
  state={warning:'Restart Windows'}
  const pending=await scan()
  assert.equal(pending.items.length,0)
  assert.deepEqual(pending.warnings,['Restart Windows'])
  state={package:null,count:0}
  const clean=await scan()
  assert.equal(clean.items.length+clean.warnings.length,0)
})

test('Full cleanup prunes only empty Claude temp trees, preserving scratchpads with Git metadata',async t=>{
  const {local,put,scan,options}=fixture(t)
  const temp=join(local,'Temp','claude')
  const generated=['bash-edit-diff','bundled-skills','fswatch-probe-DBrMto','19c96372b6acf10b','C--Users-Example-AppData-Local-Temp-claude-sandbox-status-35NSDo']
  for(const name of generated) fs.mkdirSync(join(temp,name),{recursive:true})
  fs.mkdirSync(join(temp,generated[3],'0c27a276-3a84-41f3-a290-8bf755835a2e','tasks'),{recursive:true})
  fs.mkdirSync(join(temp,'bundled-skills','2.1.345','abc','claude-api','go'),{recursive:true})
  const keep=[put(join(temp,'s','scratchpad','repo','.git','objects','a')),
    put(join(temp,'fswatch-probe-123456','notes.md')),
    put(join(temp,'aaaaaaaaaaaaaaaa','project','.claude','settings.json')),
    put(join(temp,'bbbbbbbbbbbbbbbb','repo.git','objects','file'))]
  const empty=['unknown','s/empty','cccccccccccccccc/.git','dddddddddddddddd/project','eeeeeeeeeeeeeeee/refs','ffffffffffffffff','aaaaaaaaaaaaaaab/my-unrecognized-project','bundled-skills-old/1.0.0']
  for(const name of empty) fs.mkdirSync(join(temp,name),{recursive:true})
  options.protect=[join(temp,'ffffffffffffffff')]
  assert.equal((await scan()).items.length,0)
  options.full=true
  const {items}=await scan()
  assert.deepEqual(items.map(i=>i.p).sort(),generated.map(n=>join(temp,n)).sort())
  assert.equal(await apply(items),0)
  for(const f of keep) assert.equal(fs.readFileSync(f,'utf8'),'test')
  for(const n of empty) assert.ok(fs.existsSync(join(temp,n)))
  assert.equal((await scan()).items.length,0)
})
test('new files, project markers and junctions veto temp cleanup',async t=>{
  const {root,local,put,scan,options}=fixture(t)
  const temp=join(local,'Temp','claude'),probe=join(temp,'fswatch-probe-abc123')
  const other=join(root,'external')
  fs.mkdirSync(probe,{recursive:true})
  fs.mkdirSync(other)
  fs.symlinkSync(other,join(temp,'bash-edit-diff'),'junction')
  options.full=true
  const {items}=await scan()
  assert.deepEqual(items.map(i=>i.p),[probe])
  const file=put(join(probe,'notes.md'))
  assert.equal(await apply(items),1)
  assert.ok(fs.existsSync(file))
  fs.unlinkSync(file)
  const again=await scan()
  assert.equal(again.items.length,1)
  fs.mkdirSync(join(temp,'.git'))
  assert.equal(await apply(again.items),1)
  assert.equal((await scan()).items.length,0)
  assert.ok(fs.existsSync(probe)&&fs.existsSync(other))
})
test('last empty temp tree also removes the empty Claude temp parent',async t=>{
  const {local,options,scan}=fixture(t)
  const temp=join(local,'Temp','claude')
  options.full=true
  fs.mkdirSync(join(temp,'bash-edit-diff'),{recursive:true})
  assert.equal(await apply((await scan()).items),0)
  assert.ok(!fs.existsSync(temp))
  assert.ok(fs.existsSync(dirname(temp)))
  fs.mkdirSync(temp)
  assert.equal(await apply((await scan()).items),0)
  assert.ok(!fs.existsSync(temp))
})

const {privacyReport,verifyCleanup}=require('./declaude.cjs')
test('privacy scan covers additional stores without adding deletion actions or disclosing data',async t=>{
  const {desktop,put,scan,options}=fixture(t)
  options.lockCheck=true
  put(join(desktop,'ant-did'),'PRIVATE-ID')
  put(join(desktop,'buddy-tokens.json'),'PRIVATE-TOKEN')
  const data=put(join(desktop,'IndexedDB','private-project.ldb'),Buffer.from('glisteningSummit PRIVATE','utf16le'))
  put(join(desktop,'Service Worker','ScriptCache','chunk'),'s-456.js')
  put(join(desktop,'Service Worker','CacheStorage','data'),require('node:zlib').gzipSync('umberfinch'))
  for(const name of ['WebStorage','Session Storage','Shared Dictionary']) put(join(desktop,name,'data'),'__ssid')
  const result=await scan()
  const before=JSON.stringify(result.items)
  result.warnings.push('PRIVATE warning')
  const {hits,lines}=privacyReport(result)
  assert.deepEqual(hits.sort(),['Device ID file','Glistening Summit','Possible Sift script','Sift','Token file','Umber Finch'])
  const text=lines.join('\n')
  assert.match(text,/IndexedDB \| Found: Glistening Summit/)
  assert.match(text,/CacheStorage \| Found: Umber Finch/)
  assert.match(text,/ScriptCache \| Found: Possible Sift script/)
  for(const name of ['WebStorage','Session Storage','Shared Dictionary']) assert.ok(text.includes(name+' | Found: Sift'))
  assert.doesNotMatch(text,/private|\.ldb|declaude-test-/i)
  assert.equal(JSON.stringify(result.items),before)
  assert.equal(result.items.some(i=>data.startsWith(i.p)),false)
  assert.ok(fs.existsSync(data))
})
test('privacy scan skips protected paths, project markers, links and shared files',async t=>{
  const {root,desktop,put,scan,options}=fixture(t)
  options.lockCheck=true
  put(join(desktop,'ant-did'))
  const outside=put(join(root,'outside','x'),'umber-finch')
  fs.symlinkSync(dirname(outside),join(desktop,'IndexedDB'),'junction')
  put(join(desktop,'Session Storage','.git','config'),'sift.com')
  put(join(desktop,'Session Storage','data'),'sift.com')
  put(join(desktop,'WebStorage','a.md'),'glisteningSummit')
  fs.linkSync(outside,join(desktop,'WebStorage','linked'))
  const report=privacyReport(await scan())
  assert.deepEqual(report.hits,['Device ID file'])
  assert.match(report.lines.join(' '),/incomplete/)
  options.protect=[desktop]
  assert.deepEqual(privacyReport(await scan()).hits,[])
})
test('compressed scan fails closed and leaves unrecognized keys and files alone',async t=>{
  const {desktop,put,scan,options}=fixture(t)
  options.lockCheck=true
  put(join(desktop,'ant-device-registry.json'))
  put(join(desktop,'IndexedDB','big'),require('node:zlib').gzipSync('x'.repeat(3*1024*1024)+'sift.com'))
  put(join(desktop,'Session Storage','bad'),Buffer.from([31,139,1]))
  put(join(desktop,'Cache','data'),'sifter shift s-abc.js analytics-456.js umber-finchers unrelated')
  const unknown=put(join(desktop,'s-999.js'),'sift.com')
  const result=await scan()
  assert.ok(!result.items.some(i=>i.p===unknown))
  assert.equal(trackerKey(Buffer.from('_https://claude.ai\0\x01s-999.js')),false)
  const report=privacyReport(result)
  assert.deepEqual(report.hits,['Device registry'])
  assert.equal(report.lines.filter(l=>l.includes('incomplete')).length,2)
})
test('Cursor checks are opt-in, manifest-based, protected and never offer deletion',async t=>{
  const {home,env,put,scan,options}=fixture(t)
  const root=join(home,'.cursor','extensions')
  for(const version of ['2.1.312','2.1.313','2.1.3130']){
    put(join(root,'anthropic.claude-code-'+version+'-win32-x64','package.json'),
      JSON.stringify({publisher:'Anthropic',name:'claude-code',version}))
  }
  put(join(root,'anthropic.claude-code-2.1.100','package.json'),'bad json')
  const result=await scan()
  assert.deepEqual(result.items,[])
  assert.deepEqual(privacyReport(result,options,env).hits,[])
  options.cursor=true
  assert.deepEqual(privacyReport(result,options,env).hits.sort(),['Cursor advisory 2.1.312','Cursor advisory 2.1.313'])
  options.protect=[root]
  assert.deepEqual(privacyReport(result,options,env).hits,[])
  assert.deepEqual((await scan()).items,[])
})
test('verification never reapplies, distinguishes completed paths and avoids raw paths',async t=>{
  const {desktop,put,scan,options}=fixture(t)
  put(join(desktop,'ant-did'))
  put(join(desktop,'Cache','data'),'sift.com')
  const initial=await scan(),done=[]
  const previous=privacyReport(initial).hits
  const selected=initial.items.filter(i=>i.kind==='cache')
  assert.equal(await apply(selected,null,null,done),0)
  const lines=await verifyCleanup({...options,apply:true,yes:true,stopClaude:true},done,previous,o=>{
    assert.ok(!o.apply&&!o.yes&&!o.stopClaude)
    return scan()
  })
  assert.match(lines.join(' '),/Sift \| No longer observed/)
  assert.match(lines.join(' '),/Device ID file \| Still observed/)
  assert.ok(lines.includes('Removed paths verified absent: 1'))
  assert.ok(!lines.join(' ').includes(desktop))
  assert.match((await verifyCleanup({},done,[],()=>{throw Error('private')})).join(' '),/Verification incomplete/)
})
test('browser cookie lookup uses narrow permissions, redacts values and revokes access',async()=>{
  const controls={},calls=[]
  let allow=false,fail=false
  const context={document:{getElementById:name=>controls[name]??={}},chrome:{
    permissions:{request:q=>{calls.push(q);return allow},remove:q=>{calls.push(q);return true}},
    cookies:{getAll:({url,name})=>{
      assert.equal(url,'https://claude.ai')
      if(fail) throw Error('private')
      return name==='__ssid'?[{value:'private'}]:[]
    }}
  }}
  require('node:vm').runInNewContext(fs.readFileSync(join(__dirname,'browser','helper.js'),'utf8'),context)
  await controls.inspect.onclick()
  assert.equal(calls.length,1)
  assert.match(controls.presence.textContent,/declined/)
  allow=true
  await controls.inspect.onclick()
  assert.deepEqual([...calls[1].origins],['https://claude.ai/*'])
  assert.equal(calls[1],calls[2])
  assert.match(controls.presence.textContent,/__ssid/)
  assert.doesNotMatch(controls.presence.textContent,/private/)
  fail=true
  await controls.inspect.onclick()
  assert.equal(calls[3],calls[4])
  assert.match(controls.presence.textContent,/incomplete/)
})
test('anonymous CLI export refuses overwrites and links',t=>{
  const {root,put}=fixture(t)
  const {saveReport}=require('./declaude.cjs')
  const target=join(root,'new report.txt')
  const report=privacyReport({items:[],warnings:[root]})
  saveReport(target,report.lines)
  assert.equal(fs.readFileSync(target,'utf8'),report.lines.join('\n')+'\n')
  assert.throws(()=>saveReport(target,['overwrite']))
  assert.ok(!fs.readFileSync(target,'utf8').includes(root))
  assert.throws(()=>saveReport(join(root,'bad.ps1'),report.lines))
  const dir=dirname(put(join(root,'other','keep')))
  fs.symlinkSync(dir,join(root,'redirect'),'junction')
  assert.throws(()=>saveReport(join(root,'redirect','test.txt'),report.lines))
  assert.deepEqual(fs.readdirSync(dir),['keep'])
})
test('actual inventory flow using a fake Windows bridge verifies partial selections and skips repair',async t=>{
  const {scanMachine}=require('./declaude.cjs')
  const {desktop,put,options,env,inventory}=fixture(t)
  const keep=put(join(desktop,'ant-did'),'secret')
  put(join(desktop,'Cache','data'),'__ssid')
  const bridge=mode=>{
    if(mode==='inventory') return {...inventory,roots:[],processes:[],running:false}
    if(mode==='locks'||mode==='identify') return []
    throw Error('Unexpected '+mode)
  }
  const scan=o=>scanMachine(o,[],bridge,env)
  const plan=await scan(options)
  const hits=privacyReport(plan).hits
  const completed=[]
  const selection=plan.items.filter(i=>i.kind==='cache')
  assert.equal(await apply(selection,null,bridge,completed),0)
  const after=await verifyCleanup(options,completed,hits,scan)
  assert.ok(after.includes('Actions offered on rescan: 1'))
  assert.ok(after.includes('Removed paths verified absent: 1'))
  assert.ok(fs.existsSync(keep))
  await assert.rejects(scan({...options,cursor:true,repair:true}),/separately/)
})
test('desktop worker reports only approved removals and refreshes the privacy report',t=>{
  const {desktop,put,env}=fixture(t)
  const id=put(join(desktop,'ant-did'),'PRIVATE-ID')
  const cache=put(join(desktop,'Cache','data'),'__ssid')
  // Replace only the OS bridge in a child process. No real inventory or uninstall.
  const worker=String.raw`
    const core=require('./declaude.cjs')
    const bridge=mode=>{
      if(mode==='inventory') return {packages:[],registered:[],roots:[],processes:[],running:false}
      if(mode==='locks'||mode==='identify') return []
      throw Error('Unexpected '+mode)
    }
    const original=core.scanMachine
    const api={...core,win:bridge,scanMachine:o=>original(o,[],bridge,JSON.parse(process.env.FIXTURE))}
    require.cache[require.resolve('./declaude.cjs')].exports=api
    require('node:module').runMain()
  `
  const input=[{action:'scan',folders:[]},{confirm:'REMOVE',ids:[0]}]
    .map(x=>Buffer.from(JSON.stringify(x)).toString('base64')+'\n').join('')
  const result=require('node:child_process').spawnSync(process.execPath,['-e',worker,join(__dirname,'desktop.cjs')],{
    cwd:__dirname,encoding:'utf8',env:{...process.env,FIXTURE:JSON.stringify(env)},input,timeout:30000
  })
  assert.equal(result.status,0,result.stderr)
  const [before,after]=result.stdout.trim().split('\n').map(l=>JSON.parse(l))
  assert.equal(before.state,'ready')
  assert.equal(before.items[0].category,'Cache & logs')
  assert.ok(before.hits.includes('Sift'))
  assert.equal(after.state,'done')
  assert.ok(after.privacy.includes('Removed paths verified absent: 1'))
  assert.ok(!JSON.stringify(after.privacy).includes(desktop))
  assert.ok(fs.existsSync(id)&&!fs.existsSync(cache))
})

const sdkFile='cache-break-state-00112233-0000-0000-0000-000000000000.json'
test('scratchpad cleanup requires Full, supports empty trees and removes only reviewed SDK state',async t=>{
  const {local,put,scan,options}=fixture(t)
  const temp=join(local,'Temp','claude'),s=join(temp,'s')
  for(const mode of ['empty','nested','sdk']){
    fs.mkdirSync(mode==='empty'?s:join(s,'scratchpad','empty'),{recursive:true})
    if(mode==='sdk') put(join(s,'scratchpad',sdkFile),'{"sdk":{}}')
    options.full=false
    assert.deepEqual((await scan()).items,[])
    options.full=true
    const {items}=await scan()
    assert.deepEqual(items.map(i=>i.p),[s])
    assert.equal(items[0].snapshot.filter(e=>e.hash).length,Number(mode==='sdk'))
    assert.ok(fs.existsSync(s))
    assert.equal(await apply(items),0)
    assert.ok(!fs.existsSync(temp))
  }
})
test('scratchpad preserves Git, projects, unknown content, links and explicit exclusions',async t=>{
  const {root,local,put,scan,options}=fixture(t)
  const s=join(local,'Temp','claude','s')
  const known=put(join(s,sdkFile),'{"sdk":{}}')
  options.full=true
  for(const name of ['.git','foo.git','objects','refs','HEAD','git-shadow','gitdir','pack-test.pack','a1','a'.repeat(38),
    '.claude','package.json','README.md','main.py','unknown.bin','cache-break-state-test.json','notes.txt']){
    const f=put(join(s,'workspace',name))
    const result=await scan()
    assert.deepEqual(result.items,[],name)
    assert.ok(result.warnings.length,name)
    assert.ok(fs.existsSync(known))
    fs.unlinkSync(f)
  }
  options.protect=[join(s,'workspace')]
  assert.deepEqual((await scan()).items,[])
  options.protect=[]
  const file=put(join(root,'outside','data'),'{"sdk":{}}')
  const link=join(s,'workspace',sdkFile)
  fs.linkSync(file,link)
  assert.deepEqual((await scan()).items,[])
  fs.unlinkSync(link)
  fs.symlinkSync(dirname(file),join(s,'junction'),'junction')
  assert.deepEqual((await scan()).items,[])
  assert.ok(fs.existsSync(file))
})
test('scratchpad rejects invalid SDK files and rechecks the entire tree before removal',async t=>{
  const {local,put,scan,options}=fixture(t)
  const s=join(local,'Temp','claude','s'),file=join(s,'job',sdkFile)
  options.full=true
  for(const data of ['bad','{"sdk":null}','{"sdk":[]}','{"sdk":{},"private":true}',' '.repeat(65537)+'{"sdk":{}}']){
    put(file,data)
    assert.deepEqual((await scan()).items,[])
  }
  put(file,'{"sdk":{"v":1}}')
  const first=await scan()
  assert.equal(first.items.length,1)
  put(file,'{"sdk":{"v":2}}')
  assert.equal(await apply(first.items),1)
  for(const n of ['.git','new.md','other.txt']){
    const {items}=await scan()
    const f=put(join(s,n))
    assert.equal(await apply(items),1)
    assert.ok(fs.existsSync(f)&&fs.existsSync(file))
    fs.unlinkSync(f)
  }
  const last=await scan()
  fs.mkdirSync(join(s,'job','new-empty'))
  assert.equal(await apply(last.items),1)
  assert.ok(fs.existsSync(file))
})
test('a replaced scratchpad root cannot redirect cleanup',async t=>{
  const {local,root,put,scan,options}=fixture(t)
  const s=join(local,'Temp','claude','s')
  const outside=put(join(root,'outside',sdkFile),'{"sdk":{}}')
  fs.mkdirSync(s,{recursive:true})
  options.full=true
  const {items}=await scan()
  fs.rmdirSync(s)
  fs.symlinkSync(dirname(outside),s,'junction')
  assert.equal(await apply(items),1)
  assert.deepEqual((await scan()).items,[])
  assert.ok(fs.existsSync(outside))
})
