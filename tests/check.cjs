const assert=require('node:assert/strict'),fs=require('fs'),vm=require('node:vm');
const html=fs.readFileSync('dist/xingren-classroom.html','utf8');
assert(!/<(?:script|link|img)\b[^>]*\b(?:src|href)="(?!data:)/i.test(html));
assert(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket\(|@import\b|url\(\s*https?:/.test(html));
const js=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);assert.equal(js.length,4);
const site=fs.readFileSync('public/index.html','utf8');
const srcScripts=[...site.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>fs.readFileSync('public/'+m[1],'utf8'));
assert.equal(srcScripts.length,4);assert(!site.includes('<script>'));assert(!/ on\w+=/i.test(site));
for(let [i,src] of srcScripts.entries())assert(js[i].includes(src));
for(let [_,path] of site.matchAll(/(?:href|src)="([^"]+)"/g))assert(fs.existsSync('public/'+path));
const data=new Map(), clicks=[], files=[], end=(tag)=>({
 tag,value:'', dataset:{}, classList:{add(){},remove(){}},style:{},textContent:'',innerHTML:'',focus(){},select(){},setSelectionRange(){},scrollIntoView(){},getBoundingClientRect:()=>({top:3}),showModal(){this.open=true},close(){this.open=false},append(){},remove(){}, setAttribute(n,v){this[n]=v;}, addEventListener(n,fn){this[n]=fn}, click(){clicks.push(this.download)}
});
let nodes,env,$,doc,clip,click,input,sim;
function start(block=false,online=false){
 nodes={}; $=id=>nodes[id]??=end(id);
 doc={body:end('body'),createElement:end,getElementById:$,querySelector:()=>end('mobile'),querySelectorAll:q=>q==='[data-preview]'?[...$('work').innerHTML.matchAll(/data-preview="(\w+)"/g)].map(m=>{let x=end('preview');x.dataset.preview=m[1];nodes['preview'+m[1]]=x;return x}):[],addEventListener(n,fn){this[n]=fn},execCommand:()=>false};
 env={console,Blob,document:doc,location:{hash:'',search:'',protocol:'file:'},innerWidth:1100, URLSearchParams,URL:{createObjectURL(x){files.push(x);return 'data:blob'},revokeObjectURL(){}},navigator:{clipboard:{writeText(text){clip=text;return Promise.resolve()}}},localStorage:{setItem(k,v){if(block)throw Error('No storage');data.set(k,v)},getItem(k){if(block)throw Error('No storage');return data.get(k)||null}},setTimeout(){},clearTimeout(){}};
 if(online){ env.URL=URL; env.location={hash:'',protocol:'https:',origin:'https://example.test',pathname:'/',search:'?step=find'}; }
 env.window=env;vm.createContext(env);(online?srcScripts:js).forEach(t=>vm.runInContext(t,env));
 assert(online?$('art').src==='assets/notes.svg':$('art').src.startsWith('data:image/svg+xml;base64,'));assert($('nav').innerHTML.includes('aria-current="step"'));assert(!/undefined/.test($('work').innerHTML));
 click=(act,att={})=>{let b=end('button');b.dataset={act,...att};doc.click({target:{closest:()=>b}})};
 input=(fill,value,type='fill')=>$('work').input({target:{id:type==='thought'?'thought':'',dataset:{[type]:fill},value}});
 sim=()=>JSON.parse([...data.values()][0]);
}
(async ()=>{
start();let C=env.ClassroomCore, c=env.ClassroomCourses[0];const basic=c.steps.filter(s=>!s.advanced);
assert.equal(basic.length,18);assert.equal(basic.slice(0,6).reduce((v,s)=>v+s.mins,0),105);assert.equal(basic.slice(6).reduce((v,s)=>v+s.mins,0),160);
assert.equal(sim().mode,'own');
assert.deepEqual(sim().own.fields,{});
assert(!sim().demo && !/相机|维修|填入这次|btnDemo|btnOwn|想试哪一步|看到什么现象/.test(html));
assert(html.includes('>我的项目</button>'));
click('project');assert.equal($('dheading').textContent,'我的项目');click('close');
assert.equal($('count').textContent,'0 / 18');
assert.equal((html.match(/data:image\/svg\+xml;base64,/g)||[]).length,3);
let oldwork=C.fresh(c,'demo');oldwork.fields.peer='【课堂模拟，两段同行样文】\\n'+"甲　相机出了故障，建议综合考虑维修费、机身状况和使用需求，再决定修还是换。\n乙　同样一台相机，偶尔拍着玩，和周六要带去拍活动，你会做同一个决定吗？前者可以先比较维修费和替代机器的价格。后者还有两个问题要问清楚，哪天能拿到手，手上有没有备用机。";oldwork.fields.peer=oldwork.fields.peer.replace('\\n','\n');oldwork.fields.proof='备份中的依据';oldwork.trial.research={note:'用户反馈记录'};oldwork.step="find";let older=JSON.parse(C.backup(c,'demo',oldwork));older.mode='demo';older.course='ip-workbuddy-v4';let restored=C.restore(c,JSON.stringify(older)).work;assert(!restored.fields.peer);assert.equal(restored.fields.proof,'备份中的依据');assert.equal(restored.step,'find');assert.equal(restored.trial.research.note,'用户反馈记录');
assert(!C.prompt(c,'demo',restored,c.steps[1]).includes('课堂模拟'));
assert(C.prompt(c,'demo',restored,c.steps[15]).includes('04-内容生产SOP.md'));
click('bridge');assert($('dbody').innerHTML.includes('复制补存指令'));click('archive',{type:'old'});assert(clip.includes('00-项目交接.md'));click('archive',{type:'resume'});assert(clip.includes('不要改写'));click('close');click('go',{step:'find'});input('ip','手工艺人');input('goal','公众号');input('scan','用户问工期');
click('copy',{p:'extra'});assert(clip.includes('公众号')&&!clip.includes('【填写'));
click('go',{step:'review'});click('lane',{n:2});assert(sim().own.fields.lane==='在线答疑');click('copy',{p:'self'});assert(clip.includes('在线答疑')&&!clip.includes('【填写'));assert(!clip.includes('课堂模拟'));
assert($('work').innerHTML.includes('你想借用对方的哪种写法？')&&$('work').innerHTML.includes('你希望读者看完后'));
let previous=JSON.parse(C.backup(c,'own',C.fresh(c,'own')));previous.course='ip-workbuddy-v41';previous.work.fields={ip:'上次的项目',source:'访谈材料',peerFinding:'上次的想法',scan:'这次的观察'};previous.work.step='review';previous.work.notes.review='之前的笔记';previous.work.done.select=true;
for(let version of ['ip-workbuddy-v41','ip-workbuddy-v42']) for (let origin of ['demo','own']) {
 previous.course=version;
 previous.mode=origin;let imported=C.restore(c,JSON.stringify(previous));assert.equal(imported.mode,'own');
 assert.equal(imported.work.fields.source,'访谈材料');assert.equal(imported.work.notes.review,'之前的笔记');
 await $('restore').change({target:{files:[{text:async()=>JSON.stringify(previous)}]}});
 assert($('dial').open);click('confirm');assert.equal(sim().own.fields.ip,'上次的项目');assert(sim().own.done.select);
 assert.equal(sim().own.step,'review');assert.equal(sim().mode,'own');
}
click('reset');click('confirm');assert.deepEqual(sim().own.fields,{});assert.equal(sim().own.step,'project');
const unique=k=>'私有_'+k+'_<a onclick=1> {{idea}} & "';
let tested=0;
for(let mode of ['own']){
 click('go',{step:'project'});if(mode==='own')assert(!JSON.stringify(sim().own).includes('相机维修 20 年'));
 for(let [i,s] of c.steps.entries()){
  let check=()=>{assert.equal(sim()[mode].step,s.id);assert($('work').innerHTML.includes(s.title),s.id);assert(!$('work').innerHTML.includes('<a onclick=1>'));assert(!/undefined/.test($('work').innerHTML),s.id)};
  check();
  for(let k of s.before||[])input(k,unique(k));
  let test=k=>{const p=k==='self'?s:s[k];if(!p?.prompt)return;const state=sim()[mode];
     for(const fld of p.fields)assert(state.fields[fld],i+' needs '+fld);
     let raw=C.prompt(c,mode,state,p);assert(!raw.includes('【填写'),s.id);click('copy',{p:k});assert.equal(clip,raw);assert(raw.includes(p.artifact)&&raw.includes('回读')&&raw.includes('未保存')&&!/课堂模拟|模拟样文|课堂练习/.test(raw));tested++;
     if(k==='self'&&[1,3].includes(i))assert(!['idea','first','mine','feel'].some(v=>raw.includes(unique(v))));
     if(k==='self'&&i===3)assert(!raw.includes(unique('firstLook')));
     if(k==='extra'&&i===3||k==='self'&&i===5)assert(raw.includes(unique('firstLook')));
     if(k==='self'&&i===9)assert(raw.includes(unique('readerEffect'))&&raw.includes(unique('peerFinding')));
     if(k==='self'&&i===8)assert(!raw.includes(unique('feel')));
     if(k==='self'&&i===10)assert(!raw.includes(unique('myStart')));
     if(k==='self'&&i===15)assert(!raw.includes(unique('sop'))&&raw.includes(unique('sopName')));
     if(k==='mid'&&i===15)assert(raw.includes(unique('sop')));
     if(k==='mid'&&i===8)assert(raw.includes(unique('feel')));
     if(k==='extra'&&i===3)assert(raw.includes(unique('mine'))&&raw.includes(unique('aiPlan')));
  };
  test('self');for (let k of s.between||[])input(k,unique(k));test('mid');test('check');if(i===11){for (const [id,label,field] of s.routes){click('route',{route:id});if(field)input(field,unique(field));test(id);}}
  if(i===4)assert($('previewself').innerHTML.includes('私有_focus_&lt;a'));
  for(let k of s.outputs||[])input(k,unique(k));
  test('extra'); for(let k of s.after||[])input(k,unique(k));test('commit');
  input('',unique('note'),'thought');input('note','备注'+s.id,'trial');input('ops','操作'+s.id,'trial');input('outcome','结果'+s.id,'trial');click('copyTrace');assert(clip.includes('结果'+s.id)&&!clip.includes('私有_'));input('time','5','trial');input('result','顺利','trial');
  click('advance');
  if(i===5){assert($('dial').open);assert($('dbody').innerHTML.includes('私有_reader'));click('go',{step:'find'})}
  if(i===17||i===18){assert($('dial').open);assert($('dbody').innerHTML.includes('导出练习记录'));click('close');if(i===17)click('go',{step:'advanced'});}
 }
 assert.equal($('count').textContent,'18 / 18');assert.equal($('progress').style.width,'100%');
 for(let act of ['report','export','backup'])click(act);
 assert.equal(files.length,clicks.length);const [r,m,j]=await Promise.all(files.slice(-3).map(x=>x.text()));
 assert(r.includes('备注reuse')&&r.includes('操作review')&&r.includes('结果project')&&r.includes('90 分钟')&&!r.includes('私有_'));assert(m.includes('私有_sop')&&m.includes('私有_note'));assert.equal(C.restore(c,j).work.trial.reuse.time,'5');assert.equal(C.restore(c,j).work.route,'fromLikes');assert.equal(C.restore(c,j).work.trial.read.outcome,'结果read');assert.equal(C.restore(c,j).work.fields.goal,unique('goal'));
 start();assert.equal(sim().mode,mode);assert($('work').innerHTML.includes('备注advanced'));click('go',{step:'project'});click('guide');assert($('dbody').innerHTML.includes('独立分析'));click('close');click('directory');assert($('dbody').innerHTML.includes('05'));click('close');
}
start(false,true);assert.equal($('shareStep').hidden,false);assert.equal(sim().own.step,'find');click('share');assert.equal(clip,'https://example.test/?course=ip-class-03&step=find');click('go',{step:'evidence'});click('share');assert.equal(clip,'https://example.test/?course=ip-class-03&step=evidence');
start(true);assert.equal($('shareStep').hidden,true);assert($('status').textContent.includes('无法保存'));click('advance');env.navigator.clipboard=null;click('copy',{p:'self'});assert($('dial').open);assert($('dbody').innerHTML.includes('手动复制')||$('dheading').textContent==='请手动复制');click('select');click('close');env.innerWidth=390;click('go',{step:'recap'});assert($('work').innerHTML.includes('comparison'));
console.log('PASS | site scripts, deep links, offline assets + one project x 19 pages + 3 legacy imports | '+tested+' prompt copies | fields, note separation, backup, restore, morning recap, manual copy, blocked storage | '+clicks.length+' export flows');
})().catch(e=>{console.error(e);process.exitCode=1})
