import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, cpSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync, spawnSync} from 'node:child_process';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../',import.meta.url));
const read = path => readFileSync(path,'utf8');
function load(dir) {
  const files = [...read(join(dir,'public/index.html')).matchAll(/<script src="([^"]+)"><\/script>/g)];
  const page = vm.createContext({});
  page.window = page;
  for (const [,path] of files) {
    const script = new vm.Script(read(join(dir,'public',path)),{filename:path});
    if (path !== 'assets/app.js') script.runInContext(page);
  }
  page.ClassroomCore.validate(page.ClassroomCourses);
  return {C:page.ClassroomCore,courses:page.ClassroomCourses};
}
const {C,courses} = load(root);
const ip = courses.find(c=>c.id==='ip-class-03');
const byId = id => ip.steps.find(s=>s.id===id);

test('每门课的字段、提示词、资源和起点都有效',()=>{
  for (const c of courses) {
    if (c.art) assert.ok(existsSync(join(root,'public/assets',c.art)));
    for (const mode of ['demo','own']) {
      const work = C.fresh(c,mode);
      for (const s of c.steps.filter(s=>s.prompt)) {
        const prompt = C.prompt(c,mode,work,s);
        assert.doesNotMatch(prompt,/\{\{|\}\}/);
        assert.doesNotMatch(prompt,/【课堂模拟/);
      }
    }
  }
  assert.throws(()=>C.validate([ip,ip]),/重复/);
});

test('第三课从空白项目开始，样稿和第一轮调研只带入项目与目标',()=>{
  assert.equal(ip.steps[0].id,'project');
  assert.equal(ip.steps.filter(s=>!s.advanced).length,18);
  const w = C.fresh(ip,'own');
  assert.equal(Object.keys(w.fields).length,0);
  Object.assign(w.fields,{ip:'我来做手工陶艺',goal:'寻找客户',idea:'此前的计划',firstLook:'初步印象'});
  for(const id of ['draft','plan']) {
    const text=C.prompt(ip,'own',w,byId(id));
    assert.match(text,/手工陶艺/);
    assert.match(text,/寻找客户/);
    assert.doesNotMatch(text,/此前的计划|初步印象/);
  }
});

test('独立分析之后才给 AI 看感受，提炼方法时只用指定材料',()=>{
  const w = C.fresh(ip,'own');
  w.fields.feel = '我记得一句很特别的话';
  w.notes.read = '未经选择的观察';
  w.fields.peerFinding = '同行角度的判断';
  w.fields.readerEffect = '期待的读者反应';
  const text = step=>C.prompt(ip,'own',w,step);
  assert.ok(!text(byId('read')).includes(w.fields.feel));
  assert.ok(text(byId('read').mid).includes(w.fields.feel));
  assert.match(text(byId('method')),/同行角度的判断/);
  assert.match(text(byId('method')),/期待的读者反应/);
  assert.doesNotMatch(text(byId('method')),/未经选择的观察/);
});

test('粘贴的网页片段、变量和特殊字符只作为文本',()=>{
  const w = C.fresh(ip,'own');
  w.fields.ip = '<img onerror="alert()">{{topic}}$&';
  w.fields.topic = '不要替换这次输入中的变量';
  const rich = C.prompt(ip,'own',w,byId('find'),true);
  assert.doesNotMatch(rich,/<img/);
  assert.match(rich,/&lt;img.*\{\{topic\}\}/);
  assert.ok(C.prompt(ip,'own',w,byId('find')).includes(w.fields.ip));
});

test('备份和 Markdown 完整保留步骤、进度、资料与多行笔记',()=>{
  const w = C.fresh(ip,'own');
  w.fields.first = '第一稿';
  w.step = 'review';
  w.done.find = true;
  w.notes.review = '第一行\n第二行';
  const imported = C.restore(ip,C.backup(ip,'own',w));
  assert.equal(imported.mode,'own');
  assert.deepEqual(imported.work,w);
  const md = C.markdown(ip,'own',w);
  assert.match(md,/第一稿/);
  assert.match(md,/先搜，再看内容形式（已完成）/);
  assert.match(md,/第一行\n    第二行/);
});

test('跨课备份、错误项目和无效数据会被拒绝',()=>{
  const second = {...ip,id:'second'};
  assert.notEqual(C.storageKey(ip),C.storageKey(second));
  const w = C.fresh(ip,'own');
  assert.throws(()=>C.restore(second,C.backup(ip,'own',w)),/另一门课/);
  assert.throws(()=>C.restore(ip,C.backup(ip,'wrong',w)),/备份/);
  assert.throws(()=>C.restore(ip,C.backup(ip,'own',{...w,fields:[]})),/不完整/);
  assert.throws(()=>C.restore(ip,'invalid'));
});

test('新增课程后保留旧课、禁止覆盖，离线版包含全部课程和插图',t=>{
  const dir = mkdtempSync(join(tmpdir(),'classroom-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for (const path of ['public','scripts']) cpSync(join(root,path),join(dir,path),{recursive:true});
  const cmd = ['scripts/new-course.mjs','qa-next-course','第二门课 </script>','练习'];
  execFileSync(process.execPath,cmd,{cwd:dir});
  assert.notEqual(spawnSync(process.execPath,cmd,{cwd:dir}).status,0);
  const added = load(dir).courses;
  assert.equal(added.length,courses.length+1);
  assert.equal(added.at(-1).id,'qa-next-course');
  execFileSync(process.execPath,['scripts/offline.mjs'],{cwd:dir});
  const html = read(join(dir,'dist/xingren-classroom.html'));
  assert.doesNotMatch(html,/<script src=|<link rel="stylesheet"|(?:href|src)="assets\//i);
  const page = vm.createContext({});
  page.window = page;
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
  for (const [i,[,code]] of scripts.entries()) {
    const script = new vm.Script(code);
    if (i < scripts.length-1) script.runInContext(page);
  }
  assert.ok(scripts.at(-1)[1].includes('window.OfflineArt='));
  assert.ok(scripts.at(-1)[1].includes('"notes.svg":"data:image/svg+xml;base64,'));
  assert.equal(JSON.stringify(page.ClassroomCourses),JSON.stringify(added));
});

test('部署目录只包含网页资源',()=>{
  const config = JSON.parse(read(join(root,'vercel.json')));
  assert.equal(config.outputDirectory,'public');
  assert.equal(config.framework,null);
  assert.ok(existsSync(join(root,config.outputDirectory,'index.html')));
  assert.ok(!existsSync(join(root,config.outputDirectory,'scripts/publish-github.sh')));
});

test('可选原话随成稿、复核与交接保留，旧项目没有原话也能继续',()=>{
  const w = C.fresh(ip,'own');
  const write = byId('write');
  assert.ok(byId('evidence').outputs.includes('voiceLine'));
  delete w.fields.voiceLine;
  for (const part of [write,write.check]) {
    assert.match(C.prompt(ip,'own',w,part),/没有指定原话/);
  }
  w.fields.voiceLine = '先让我看看你上回做的那一份。';
  const restored = C.restore(ip,C.backup(ip,'own',w)).work;
  for (const part of [write,write.check]) {
    assert.ok(C.prompt(ip,'own',restored,part).includes(w.fields.voiceLine));
  }
  assert.ok(C.projectMemo(ip,restored).includes(w.fields.voiceLine));
  assert.ok(C.markdown(ip,'own',restored).includes(w.fields.voiceLine));
});
