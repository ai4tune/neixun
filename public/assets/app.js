'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const C = window.ClassroomCore;
  const {escape:esc, number:num} = C;
  const courses = window.ClassroomCourses;
  C.validate(courses);

  const params = new URLSearchParams(location.search);
  const course = courses.find(c => c.id === params.get('course')) || courses[0];
  const { steps, fields, project } = course;
  const key = C.storageKey(course);
  const http = /^https?:$/.test(location.protocol);
  const icon = name => `<svg class="ico" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${window.ClassroomIcons[name]}"/></svg>`;
  const btn = (act, label, cls='link', symbol='', attrs='') =>
    `<button type="button" data-act="${act}" class="${cls}" ${attrs}>${symbol?icon(symbol):''}${esc(label)}</button>`;
  const jump = (id, label, cls) => btn('go', label, cls, '', `data-step="${id}"`);
  const stepExists = id => steps.some(s => s.id === id);
  const initial = () => ({mode:'own', own:C.fresh(course,'own')});
  let state = initial();
  let storageAvailable = true;
  let timer, onConfirm, onApply;

  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data?.mode === 'own') state.own = C.normalize(course,'own',data.own);
  } catch { storageAvailable = false; }

  const current = () => state.own;
  const step = () => steps.find(s => s.id === current().step);
  const doneCount = () => basics.filter(s => current().done[s.id]).length;
  const noteInfo = () => storageAvailable
    ? '笔记仅保存在当前浏览器，可在“随堂笔记”中备份。'
    : '浏览器无法保存，请在关闭前下载笔记备份。';

  function save() {
    try { localStorage.setItem(key, JSON.stringify(state)); storageAvailable = true; }
    catch { storageAvailable = false; }
    $('status').textContent = noteInfo();
    $('foot').textContent = noteInfo();
  }

  function toast(message) {
    $('toast').textContent = message;
    $('toast').classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => $('toast').classList.remove('show'), 2500);
  }

  function dialog(title, body, actions='') {
    $('dheading').textContent = title;
    $('dbody').innerHTML = body;
    $('dbottom').innerHTML = actions;
    if (!$('dial').open) $('dial').showModal();
    $('dbody').scrollTop = 0;
  }
  const close = () => $('dial').close();
  function confirmAction(title, message, callback) {
    onConfirm = callback;
    dialog(title, `<p>${esc(message)}</p>`, btn('records','取消','soft') + btn('confirm','确认','border'));
  }

  function field(k, editMode) {
    const value = esc((editMode ? state[editMode] : current()).fields[k]);
    const [label, hint, rows] = fields[k];
    const id = (editMode ? 'edit-' : 'fill-') + k;
    const attr = `id="${id}" placeholder="${esc(hint)}" ${editMode ? '' : `data-fill="${k}"`}`;
    const control = k==='lane' && !editMode ? `<input ${attr} readonly value="${value}" aria-label="选中的材料类型">` : rows === 1 ? `<input ${attr} value="${value}">` :
      `<textarea ${attr} rows="${rows}">${value}</textarea>`;
    return `<div><label class="label" for="${id}">${esc(label)}</label>${control}</div>`;
  }

  function edit(keys) {
    const title=keys===project?'我的项目':'调整本步材料';
    onApply = () => {
      for (const k of keys) current().fields[k] = $('edit-'+k).value.trim();
      close();
      render();
      toast('已更新 · 我的项目');
    };
    dialog(title,
      `<p>只填写你有权使用的内容，先去掉联系方式等个人信息。暂时不确定的可以留空。</p><div class="fields">${keys.map(k => field(k,'own')).join('')}</div>`,
      btn('close','取消','soft') + btn('apply','保存并更新','solid'));
  }

  const basics=steps.filter(s=>!s.advanced);
  const report = (work=current()) => C.trialReport(course,work);
  function directory() {
    const groups=[...new Set(steps.map(s=>s.group))];
    return groups.map((g,j)=>{
      const list=steps.filter(s=>s.group===g), here=list.includes(step());
      return `<details class="unit" ${here?'open':''}><summary>
        <span>${!list[0].advanced?num(j+1)+'　':''}${esc(g)}</span>
        <small>${!list[0].advanced?list.filter(s=>current().done[s.id]).length+'/'+list.length:'选做'}</small></summary>
        ${list.map(s=>`<button type="button" data-act="go" data-step="${s.id}" ${s===step()?'aria-current="step"':''}>
          <span class="num">${num(steps.indexOf(s))}</span>${esc(s.name)}
          <span class="check ${current().done[s.id]?'yes':''}" aria-label="${current().done[s.id]?'已完成':'未完成'}">${current().done[s.id]?icon('check'):''}</span>
        </button>`).join('')}</details>`
    }).join('');
  }

  function updateNav() {
    $('nav').innerHTML = directory();
    $('count').textContent = `${doneCount()} / ${basics.length}`;
    $('mobtext').textContent = `已完成 ${doneCount()} / ${basics.length}`;
    $('progress').style.width = $('mobprogress').style.width = `${100*doneCount()/basics.length}%`;
  }

function activeFields(keys=[]) {
    return keys.length ? `<div class="fields">${keys.map(k=>field(k)).join('')}</div>` : '';
  }
  function past(k) {
    return `<div class="old"><b>${esc(fields[k][0])}</b><p>${esc(current().fields[k]||'还没有记录')}</p></div>`;
  }
  function showPast(keys, open=false) {
    return keys?.length ? `<details ${open?'open':''} class="previous"><summary>回看前面的记录</summary>${keys.map(past).join('')}</details>` : '';
  }
  function promptBody(s,p,key) {
    const miss=p.fields.filter(k=>!C.cleanInput(current().fields[k])&&!p.optional?.[k]);
    const editKeys=p.fields.filter(k=>!C.allFields(s).includes(k));
    const edit=editKeys.length ? btn('adjust','调整资料','link','pen',`data-p="${key}"`) : '';
    return `<div class="promptbox">
      <div class="phead row"><h3 class="flex">${icon('prompt')}${esc(p.label||'提示词')}</h3>
        <div class="flex tools">${edit}${btn('copy',miss.length?'复制模板':p.copyLabel||'复制提示词','solid','copy',`data-p="${key}"`)}</div>
      </div>
      <div class="dest">${icon('info')}<span>${esc(p.place)}　·　${esc(p.artifact)}${p.updateIndex?' ＋ 更新交接':''}</span></div>
      ${miss.length?`<div class="missing">还需补充　${miss.map(k=>esc(fields[k][0].replace(/[？。]$/u,''))).join('、')}。可以先复制模板再补上。</div>`:''}
      <div class="prompt" tabindex="0" role="region" aria-label="完整提示词">${C.prompt(course,state.mode,current(),p,true)}</div>
    </div>`;
  }
  function promptArea(s,key) {
    return `<div data-preview="${key}">${promptBody(s,key==='self'?s:s[key],key)}</div>`;
  }
  function refreshPrompts(k) {
    const s=step();
    document.querySelectorAll('[data-preview]').forEach(el=>{
      const key=el.dataset.preview, p=key==='self'?s:s[key];
      if (p.fields.includes(k)) el.innerHTML=promptBody(s,p,key);
    });
  }
  function pairs(s) {
    return (s.pairs||[]).map(([title,k,l])=>`<section class="comparison"><h3>${esc(title)}</h3><div class="pair">
      ${past(k)}${past(l)}</div></section>`).join('');
  }
  function trialFields(s) {
    const t=current().trial[s.id]||{};
    const choices=['','顺利','补充后完成','有卡点','需要重练','未完成'];
    if(t.result&&!choices.includes(t.result))choices.push(t.result);
    return `<details class="trial" id="trial"><summary>练习记录 · 操作、结果、意见<span id="trialMark">${Object.values(t).some(v=>v.trim())?'已记录':'选填'}</span></summary>
    <p class="traceHelp">${esc(s.trace)} 写多少都可以，这里的文字不会带进提示词。</p>
     <div class="tracegrid">
       <label>实际用时（分钟）<input type="number" inputmode="decimal" min="0" step="0.5" data-trial="time" placeholder="实际用时" value="${esc(t.time)}"></label>
       <label>操作情况<select data-trial="result">${choices.map(x=>`<option value="${esc(x)}" ${t.result===x?'selected':''}>${esc(x||'未记录')}</option>`).join('')}</select></label>
       <label class="whole">我实际做了什么<textarea rows="2" data-trial="ops" placeholder="例如，我另开了对话，删掉一句指令，又追问了一次。">${esc(t.ops)}</textarea></label>
       <label class="whole">结果或关键节选<textarea rows="3" data-trial="outcome" placeholder="可记结果、贴脱敏原句或写附件名。附件需另外发送。">${esc(t.outcome)}</textarea></label>
       <label class="whole">遇到了什么问题，准备怎么调整？<textarea rows="2" data-trial="note" placeholder="哪一步需要改？什么做法值得保留？">${esc(t.note)}</textarea></label>
       <div class="whole row traceBtns"><span>只复制本步心得与进度，分享前请脱敏。</span>${btn('copyTrace','复制本步心得','border','copy')}</div>
     </div></details>`;
  }
  function styleRoute(s){
    const route=current().route||'tryVoice';
    const opt=s.routes.find(r=>r[0]===route)||s.routes[0];
    return `<div class="segment"><h3>8 分钟 · 根据已有材料，任选一种办法</h3>
      <div class="routes" role="group" aria-label="选择文风素材">${s.routes.map(([id,label])=>btn('route',label,'routeBtn','',`aria-pressed="${route===id}" data-route="${id}"`)).join('')}</div>
      ${opt[2]?activeFields([opt[2]]):''}${promptArea(s,opt[0])}
      <p class="fieldnote">只写一两句试风格。选出喜欢和不喜欢的地方，把你的选择告诉 WorkBuddy，再取回一条能反复使用的规则。</p></div>`;
  }
  function options(s){
    switch(s.id){
      case 'layout':return `<details class="res"><summary>排版工具 · 任选一种，联网打开</summary>
        <div class="resourceList">
          <a href="https://md.doocs.org/" target="_blank" rel="noreferrer noopener"><b>Doocs 微信排版 ↗</b><span>基础 · 将 Markdown 粘进去，检查手机段落和重点。</span></a>
          <a href="https://www.135editor.com/" target="_blank" rel="noreferrer noopener"><b>135 编辑器 ↗</b><span>备选 · 从现成模板中选一个简单版式。</span></a>
          <a href="https://github.com/JimLiu/baoyu-skills/tree/main/skills/baoyu-markdown-to-html" target="_blank" rel="noreferrer noopener"><b>baoyu-markdown-to-html ↗</b><span>进阶 · 查看第三方 Skill 说明。课后检查权限和依赖再试。</span></a>
        </div><p class="fieldnote">外部网站只放获准使用的脱敏内容。离线时用本地文档预览也可以。</p></details>`;
      case 'write':return `<div class="row inlineAct"><span>已核实且无须改动？</span>${btn('fillFinal','用待审稿填入交付版本','link')}</div>`;
      case 'recap':return `<div class="row inlineAct"><span>想亲手修改 SOP？</span>${btn('fillSop','用原版填入修订框','link')}</div>`;
      default:return '';
    }
  }
  function sopLink(k){
    return `<div class="row inlineAct"><span>只导出你在上面填入的 SOP 全文</span>${btn('sopDownload',k==='sop'?'下载 SOP':'下载修订版 SOP','border','export',`data-k="${k}"`)}</div>`;
  }
  function sessionLine(s){
    return `<div class="sessionline"><div><b>${esc(s.session)}</b><span>${esc(s.hint)}</span></div>${btn('bridge','项目接续','link')}</div>`;
  }
  function archiveCard(title,type,caption){
    return `<section class="archiveCard"><h3>${esc(title)}</h3><p>${esc(caption)}</p>
      <details><summary>预览发送内容</summary><div class="prompt" tabindex="0">${esc(C.handoff(course,current(),type))}</div></details>
      ${btn('archive',type==='resume'?'复制接续指令':type==='sync'?'复制本页决定与补存指令':'复制补存指令','border','copy',`data-type="${type}"`)}</section>`;
  }
  function bridge(){
    dialog('项目接续',`<div class="bridge"><p>所有任务选同一个项目文件夹。更换会话前先确认能打开「00-项目交接.md」。</p>
    <p id="loadError" role="alert"></p><div class="bridgeStart">${btn('load','导入笔记备份','link','book')}</div>
    ${archiveCard('旧内容只在聊天里','old','回原对话发送。分散在多个对话的资料，分别补存到同一文件夹。')}
    ${archiveCard('决定已经填在网页里','sync','将本页已填的项目决定和稿件一并发给主会话。先预览再复制。不会带入练习记录或未选取的参考原文。')}
    ${archiveCard('换了会话，想接着做','resume','新会话先读文件，复述目标、决定和下一步。第 03、08 步的独立分析和第 15 步的换题测试直接用各自的首条指令。')}
    <p class="fieldnote">也可将下方下载的交接摘录放进项目文件夹。它只含网页内已经填过的内容，请不要覆盖已有的完整交接文件。</p>
    <details class="ledger"><summary>会话与文件清单</summary>
    ${steps.map((s,i)=>`<div class="maprow"><b>${num(i)}　${esc(s.name)}</b><p>${esc(s.session)} · ${esc(s.file||'本页笔记')}${s.commit?' → '+esc(s.commit.artifact):''}</p></div>`).join('')}</details></div>`,
    btn('memo','下载交接摘录','border','export')+btn('close','继续练习','solid'));
  }
  function observation(s){
    if(s.id!=='find')return '';
    return `<div class="scanhelp"><b>先写你看到了什么，再判断值不值得试。</b>
      <span>有原文，圈一句。只有视频，记下一个动作。有答疑，记下第一个问题。只有形式，就先把它当成待验证的想法。</span>
    </div>`;
  }
  function pathPicker(){
    const chosen=current().fields.lane;
    return `<div class="choosePath" role="group" aria-label="选择可用材料">
      <div class="lanes">${course.lanes.map((l,i)=>btn('lane',l,'routeBtn','',`data-n="${i}" aria-pressed="${l===chosen}"`)).join('')}</div>
      <div class="laneText">${esc(([
        '只挑一处。它让读者更清楚自己该怎么选了吗？',
        '找一帧能说明判断的画面，改成一张实拍加一句解释。只能看到标题时，不猜过程。',
        '先找一个真实提问，再看对方第一句追问。没有原话，就设计一个需要验证的问题。',
        '挑一个常见问题，看作者怎么解释、读者接下来能做什么。',
        '记录用户用词，或借同行业以外的一个追问方法。不要搬用别人的结论。'
      ][course.lanes.indexOf(chosen)])||'选择手上最有用的一种材料。只有形式线索也能做这一步。')}</div></div>`;
  }
  function stepURL() {
    const url = new URL(location.pathname,location.origin);
    url.searchParams.set('course',course.id);
    url.searchParams.set('step',step().id);
    return url.href;
  }
  function render() {
    if (http && (params.has('step') || legacy)) {
      try { history.replaceState(null, '', stepURL()); } catch {}
    }
    save();
    updateNav();
    const s=step(),i=steps.indexOf(s);
    const details=(t,b,open=false)=>`<details ${open?'open':''}><summary>${esc(t)}</summary>${b}</details>`;
    const next=s.end||!steps[i+1] ? '完成并复盘' : i===5 ? '完成上午练习' : '完成并继续';
    const which=s.advanced?'课后进阶':`${i<6?'上午':'下午'}　基础`;
    $('work').innerHTML=`
      <div class="row topline"><div class="tagline flex">${esc(which)}<span class="sep">/</span>${esc(s.group)}<span class="sep">/</span>${num(i)}</div><div class="flex miniBar"><span class="time">${s.mins?'建议 '+s.mins+' 分钟':'选做'}</span>${btn('feedback','记心得','feedback','pen')}</div></div>
      <h2 id="title" tabindex="-1" class="title">${esc(s.title)}</h2>
      <p class="lead">${esc(s.lead)}</p>
      ${sessionLine(s)}
      ${pairs(s)}${showPast(s.show,['contract','review','find'].includes(s.id))}
      ${s.id==='review'?'<div id="pathPick">'+pathPicker()+'</div>':''}
      ${activeFields(s.before)}
      ${s.id==='find'?details('想换个搜法？生成一组搜索词',promptArea(s,'self')):s.prompt?promptArea(s,'self'):''}
      ${s.tip?`<div class="stepTip">${icon('info')}<span>${esc(s.tip)}</span></div>`:''}
      ${activeFields(s.between)}
      ${s.routes?'<div id="styleBlock">'+styleRoute(s)+'</div>':''}
      ${s.check?promptArea(s,'check'):''}
      ${s.mid?details(s.mid.label,promptArea(s,'mid')):''}
      ${s.help?details(s.helpLabel||'思考提示',`<p>${esc(s.help)}</p>`):''}
      ${showPast(s.showAfter,s.id==='plan'||s.id==='layout')}
      ${options(s)}
      <div class="decision">
        <h3 id="myq">${icon('note')}${esc(s.question)}</h3>
        ${observation(s)}
        ${activeFields(s.outputs)}
        ${s.id==='sop'?sopLink('sop'):''}
        ${s.outputs?.length?`<label for="thought" class="muted supplement">补充笔记（选填）</label>`:''}
        <textarea id="thought" ${s.outputs?.length?'':'aria-labelledby="myq"'} rows="${s.outputs?.length?2:3}" placeholder="${esc(s.noteHint||'记下你的选择和理由…')}">${esc(current().notes[s.id])}</textarea>
      </div>
      ${s.extra?details(s.extra.label,promptArea(s,'extra'),['recap','find','select'].includes(s.id)):''}
      ${s.after?activeFields(s.after)+sopLink('newSop'):''}
      ${s.commit?promptArea(s,'commit'):''}
      ${s.end?`<div class="endActions">${btn('report','导出练习记录','border','export')}${jump('advanced','课后进阶练习','link')}</div>`:''}
      ${trialFields(s)}
      <footer>
        ${i?jump(steps[i-1].id,'上一步','navbtn'):btn('guide','使用指南','navbtn')}
        <div class="flex">
          ${current().done[s.id]?btn('unfinish','撤销完成','link'):steps[i+1]&&!s.end?jump(steps[i+1].id,'先跳过','navbtn'):''}
          ${btn('advance',next,'solid','check')}
        </div>
      </footer>`;
  }

  function go(id) {
    if (!stepExists(id)) return;
    close();
    current().step = id;
    render();
    if (innerWidth <= 800) document.querySelector('.mobile').scrollIntoView();
    else if ($('work').getBoundingClientRect().top < 0) $('work').scrollIntoView();
    $('title').focus({preventScroll:true});
  }

  function guide(){
    const rows=[
      ['新项目或已有进度','从头开始时新建一个工作文件夹。接着上次做，就用原来的文件夹。V4.2 的 JSON 备份可在随堂笔记里导入，或点「项目接续」补存旧对话。'],
      ['上午 120 分钟','接手项目 45 分钟，蒸馏行业 60 分钟，另留 15 分钟机动。第 05 步完成后再进入下午。'],
      ['下午 180 分钟','蒸馏高手 60 分钟，用已有资料交付图文 45 分钟，复用 SOP 40 分钟，迁移与收尾 15 分钟，机动 20 分钟。第 18 步课后选做。'],
      ['怎样配合 WorkBuddy','网页不会自动收发消息或直接改动项目文件。按提示复制到指定会话，核对真实文件路径和回读内容。若回复未保存，就把返回的全文按指定文件名手动存进项目。'],
      ['会话怎么切换','01 新建主会话。03 新建调研会话，04 在这里继续。05–07 回主会话。08 新建独立分析会话。09–14 回主会话。15 新建换题会话，16 继续。所有会话指向同一项目文件夹。'],
      ['记录练习过程','点「记心得」，选填用时、操作、结果节选和意见。可复制本步或导出全部练习记录。只包含进度和这些手填内容。完整笔记和备份另含项目资料，分享前请脱敏。'],
      ['保留成果','页面不会自动读取 WorkBuddy 的结果。资料只留在当前浏览器，移动离线文件或清理数据前请下载 JSON 备份。']
    ];
    dialog('使用指南',`<div class="guide">${rows.map(([h,t],i)=>`<i>${i+1}</i><div><h3>${esc(h)}</h3><p>${esc(t)}</p></div>`).join('')}</div>`,
      jump(steps[0].id,'从头练习','border')+btn('close','继续练习','solid'));
  }

  function records() {
    const list = steps.map((s,i) => {
      const out = C.allFields(s).filter(k=>current().fields[k]).map(k =>
        `<p>${esc(fields[k][0])}：${esc(current().fields[k])}</p>`).join('');
      return `<section class="record"><div class="row">
        <span>${num(i)}　${esc(s.name)} ${current().done[s.id]?'✓':''}</span>${jump(s.id,'查看')}</div>
        <p>${esc(current().notes[s.id] || '尚无笔记')}</p>${out}</section>`;
    });
    dialog('随堂笔记',`
      <div class="row"><strong>${esc(C.name(course,state.mode))}</strong><span class="tag">已完成 ${doneCount()} / ${basics.length}</span></div>
      <p class="fieldnote">备份包含当前项目的资料。可导入 V4 至 V4.2 的 JSON 备份，一次保留一个项目。更换文件或浏览器前，请先下载备份。</p>
      <p class="fieldnote">单独导出练习记录时，只含进度、用时和你填写的操作、结果与意见。分享前先检查有没有敏感内容。</p>
      <div class="note-actions">${btn('report','导出练习记录','border','export')}${btn('backup','下载备份')}${btn('load','导入备份')}</div>
      <p id="loadError" role="alert"></p>${list.join('')}`,
      btn('reset','重置本项目','danger')+btn('export','导出完整笔记','solid','export'));
  }

  function fillFrom(from,to){
    const target=$('fill-'+to), raw=current().fields[from]?.trim();
    if(!raw){toast('请先补上原稿，再使用这个按钮');return;}
    if(target.value.trim()){toast('已有文字，已保留。要重新填入请先清空这栏。');target.focus();return;}
    target.value=raw;current().fields[to]=raw;refreshPrompts(to);save();target.focus();toast('已填入，请确认内容');
  }
  function download(backup) {
    const json=backup===true; const text = json ? C.backup(course,state.mode,current()) : '\uFEFF'+(backup==='report'? report():C.markdown(course,state.mode,current()));
    sendFile((backup==='report'?'第三课-练习记录':json?'第三课-备份':'第三课-完整笔记')+'-'+Date.now()+(json?'.backup.json':'.md'),text,json);
  }
  function sendFile(filename,text,json){
    const file = new Blob([text],{type:json?'application/json':'text/markdown;charset=utf-8'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download=filename;
    $('dbody').append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }

  $('restore').addEventListener('change',async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      const {work} = C.restore(course,await file.text());
      const message = `将用备份替换「我的项目」中的资料、笔记和进度。请先下载现有记录的备份。`;
      confirmAction('导入当前课程的备份？',message,()=>{
        state.own = work;
        render();
        toast('已导入备份');
      });
    } catch(error) {
      const target = $('loadError');
      if (target) target.textContent = error instanceof SyntaxError ? '无法识别该备份，请选择有效 JSON。' : error.message;
    }
  });

  async function copy(text,button,message) {
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; } catch {}
    if (!copied) {
      const temp = document.createElement('textarea');
      temp.value = text;
      temp.readOnly = true;
      temp.style.cssText = 'position:fixed;top:0;left:-5000px';
      document.body.append(temp);
      temp.select();
      temp.setSelectionRange(0,text.length);
      try { copied = document.execCommand('copy'); } catch {}
      temp.remove();
      button.focus({preventScroll:true});
    }
    if (!copied) {
      dialog('请手动复制',`<p>浏览器限制了剪贴板。长按下方文字复制，或按 Ctrl+C / ⌘C。</p>
        <textarea id="manual" rows="9" readonly>${esc(text)}</textarea>`,
        btn('select','全选文字','soft')+btn('close','完成','solid'));
      $('manual').select();
      return;
    }
    if (!button.original) button.original = button.innerHTML;
    button.innerHTML = icon('check')+'已复制';
    button.classList.add('ok');
    clearTimeout(button.timer);
    button.timer = setTimeout(()=>{
      button.classList.remove('ok');
      button.innerHTML = button.original;
    },1800);
    toast(message);
  }

  const actions = {
    close, guide, records, bridge,
    share:b=>{if(http)copy(stepURL(),b,'已复制本步链接，不包含你的项目资料');},
    archive:b=>copy(C.handoff(course,current(),b.dataset.type),b,'已复制，请发到指定的 WorkBuddy 会话'),
    memo:()=>sendFile('00-项目交接.md','\uFEFF'+C.projectMemo(course,current()),false),
    lane:b=>{
      const l=course.lanes[Number(b.dataset.n)];if(!l)return;
      current().fields.lane=l;$('fill-lane').value=l;$('pathPick').innerHTML=pathPicker();refreshPrompts('lane');save();
    },
    feedback:()=>{ $('trial').open=true; $('trial').scrollIntoView({block:'start'}); },
    copyTrace:b=>copy('杏仁课堂 · 第三课练习记录\n'+C.stepReport(course,current(),step()),b,'本步心得已复制，发送前请检查内容'),
    route:b=>{const r=b.dataset.route,s=step();if(!s.routes.some(t=>t[0]===r))return;
      if(current().route===r)return;current().route=r;save();$('styleBlock').innerHTML=styleRoute(s);
      if(current().fields.style?.trim())toast('原来的文风意见已保留，可在下方重新确认');
    },
    fillFinal:()=>fillFrom('candidate','final'),
    fillSop:()=>fillFrom('sop','newSop'),
    sopDownload:b=>{
      const k=b.dataset.k, value=current().fields[k]?.trim();
      if(!value){toast('请先填入已确认的 SOP 全文');$('fill-'+k).focus();return;}
      sendFile(k==='sop'?'04-内容生产SOP.md':'06-内容生产SOP-修订版.md','\uFEFF'+value+'\n',false);
    },
    apply:()=>onApply(),
    confirm:()=>{ close(); onConfirm(); },
    go:b=>go(b.dataset.step),
    project:()=>edit(project),

    adjust:b=>{
      const s=step(),key=b.dataset.p,p=key==='self'?s:s[key];
      edit(p.fields.filter(k=>!C.allFields(s).includes(k)));
    },
    select:()=>$('manual').select(),
    copy:b=>{
      const s=step(),key=b.dataset.p,p=key==='self'?s:s[key];
      const text=C.prompt(course,state.mode,current(),p);
      copy(text,b,/【填写|【粘贴原句/.test(text)?'已复制模板，请补全再发':'已复制，可粘贴到 WorkBuddy');
    },
    report:()=>download('report'),
    unfinish:()=>{delete current().done[step().id];render();},
    advance:()=>{
      const s=step(),i=steps.indexOf(s);
      current().done[s.id]=true;
      save();
      if (s.id==='select'){
        render();
        dialog('上午结束，留下选题依据',`<p>如果这三个决定只在网页里，请回本步复制选题决定或从「项目接续」补存。</p>${['reader','topic','reason'].map(past).join('')}`,btn('close','返回核对','border')+jump('find','进入下午','solid'));
      } else if(s.end||!steps[i+1]){
        render();records();
      }else go(steps[i+1].id);
    },


    directory:()=>dialog('练习目录',`<nav class="steps" aria-label="全部练习">${directory()}</nav>`),
    reset:()=>confirmAction('确定重置本项目？',
      `将清除“${C.name(course,state.mode)}”的笔记、修改和进度。这个操作无法撤销。`,()=>{
        state = initial();
        render();
        toast('已重置当前项目');
      }),
    courses:()=>dialog('选择课程',courses.map(c=>btn('course',`${c.lesson} · ${c.title}`,
      'course-row','',`data-id="${c.id}" ${c===course?'aria-current="page"':''}`)).join('')),
    course:b=>{ location.search='?course='+encodeURIComponent(b.dataset.id); },
    export:()=>download(false),
    backup:()=>download(true),
    load:()=>$('restore').click()
  };

  document.addEventListener('click',e => {
    const b = e.target.closest('[data-act]');
    if (b) actions[b.dataset.act](b);
  });
  $('work').addEventListener('input',e => {
    const el = e.target;
    if (el.id === 'thought') current().notes[step().id] = el.value;
    if(el.dataset.fill){current().fields[el.dataset.fill]=el.value; refreshPrompts(el.dataset.fill);}
    if(el.dataset.trial){
      const t=current().trial[step().id] ||= {};
      t[el.dataset.trial]=el.dataset.trial==='time' && (Number(el.value)<0||!Number.isFinite(Number(el.value)))?'':el.value;
      $('trialMark').textContent=Object.values(t).some(v=>v.trim())?'已记录':'选填';
    }
    save();
  });

  $('shareStep').hidden=!http;
  $('lesson').textContent = course.lesson;
  $('course-title').textContent = course.title;
  document.title = `杏仁课堂 · ${course.title}`;
  $('author').textContent = course.author ? `${course.author} 主讲` : '提示词工作台';
  $('courses').hidden = courses.length < 2;
  document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon));
  if (course.art) {
    $('art').src = window.OfflineArt?.[course.art] || 'assets/'+course.art;
    $('art').hidden = false;
  }

  const legacy = location.hash.match(/^#step-(\d+)$/);
  const requested = params.get('step') || (legacy && steps[Number(legacy[1])]?.id);
  if (stepExists(requested)) current().step = requested;
  render();
})();
