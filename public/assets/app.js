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
  const initial = () => ({mode:'demo', demo:C.fresh(course,'demo'), own:C.fresh(course,'own')});
  let state = initial();
  let storageAvailable = true;
  let timer, onConfirm, onApply;

  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data && ['demo','own'].includes(data.mode)) {
      state = {mode:data.mode, demo:C.normalize(course,'demo',data.demo), own:C.normalize(course,'own',data.own)};
    }
  } catch { storageAvailable = false; }

  const current = () => state[state.mode];
  const step = () => steps.find(s => s.id === current().step);
  const doneCount = () => steps.filter(s => current().done[s.id]).length;
  const noteInfo = () => storageAvailable
    ? '笔记仅保存在当前浏览器，可在“随堂笔记”中备份。'
    : '浏览器无法保存，请在关闭前下载笔记备份。';

  function save() {
    try { localStorage.setItem(key, JSON.stringify(state)); storageAvailable = true; }
    catch { storageAvailable = false; }
    $('status').textContent = noteInfo();
    $('foot').textContent = (state.mode === 'demo' ? '模拟素材仅供练习。' : '请只使用有权使用的脱敏资料。') + noteInfo();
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
    const control = rows === 1 ? `<input ${attr} value="${value}">` :
      `<textarea ${attr} rows="${rows}">${value}</textarea>`;
    return `<div><label class="label" for="${id}">${esc(label)}</label>${control}</div>`;
  }

  function edit(keys, mode=state.mode) {
    const switching = mode !== state.mode;
    const txt = mode === 'demo' ? '这里是课堂模拟素材。使用真实资料请切换到“我的项目”。'
      : '只填写你有权使用的内容，先去掉联系方式等个人信息。暂时不确定的可以留空。';
    onApply = () => {
      if (switching) state[mode].step = current().step;
      state.mode = mode;
      for (const k of keys) current().fields[k] = $('edit-'+k).value.trim();
      close();
      render();
      toast('已更新 · ' + C.name(course,mode));
    };
    dialog(switching ? '切换到我的项目' : keys === project ? '项目设置' : '调整本步材料',
      `<p>${txt}</p><div class="fields">${keys.map(k => field(k,mode)).join('')}</div>`,
      btn('close','取消','soft') + btn('apply', switching?'使用我的项目':'保存并更新','solid'));
  }

  function directory() {
    return steps.map((s,i) => {
      const head = steps[i-1]?.group !== s.group ? `<div class="group">${esc(s.group)}</div>` : '';
      const done = current().done[s.id];
      return `${head}<button type="button" data-act="go" data-step="${s.id}" ${s===step()?'aria-current="step"':''}>
        <span class="num">${num(i)}</span>${esc(s.name)}
        <span class="check ${done?'yes':''}" aria-label="${done?'已完成':'未完成'}">${done?icon('check'):''}</span>
      </button>`;
    }).join('');
  }

  function updateNav() {
    $('nav').innerHTML = directory();
    $('count').textContent = `${doneCount()} / ${steps.length}`;
    $('mobtext').textContent = `已完成 ${doneCount()} / ${steps.length}`;
    $('progress').style.width = $('mobprogress').style.width = `${100*doneCount()/steps.length}%`;
    $('btnDemo').setAttribute('aria-pressed',state.mode === 'demo');
    $('btnOwn').setAttribute('aria-pressed',state.mode === 'own');
  }

  function promptCard(s) {
    const editLink = btn('edit', s.edit || '改项目资料', 'link', 'pen');
    if (!s.prompt) {
      const list = s.fields.map(k => esc(current().fields[k] || `【填写${fields[k][0]}】`)).join('<br>');
      return `<div class="notice"><b>${esc(C.name(course,state.mode))}</b>${list}<div>${editLink}</div></div>
              <div class="pfoot">${icon('info')}${esc(s.tip)}</div>`;
    }
    const missing = s.fields.filter(k => !current().fields[k]?.trim());
    const alert = missing.length ? `<div class="turn">待填写：${missing.map(k => esc(fields[k][0])).join('、')}。${btn('edit','现在填写')}，也可以复制模板后补上。</div>` : '';
    const hasNotes = s.useNotes?.some(id => current().notes[id]?.trim());
    return `${alert}<div class="promptbox">
      <div class="phead row">
        <h3 class="flex">${icon('prompt')}提示词</h3>
        <div class="flex tools">${editLink}${btn('copy',missing.length?'复制模板':'复制提示词','solid','copy')}</div>
      </div>
      <div class="prompt" tabindex="0" role="region" aria-label="完整提示词">${C.prompt(course,state.mode,current(),s,true)}</div>
      <div class="pfoot">${icon('info')}<span>${hasNotes?'本步含前面的观察笔记，请检查后再复制。':''}${esc(s.tip)}</span></div>
    </div>`;
  }

  function markButton() {
    const done = !!current().done[current().step];
    return btn('finish',done?'已完成':'标记完成',done?'link':'border','check',`aria-pressed="${done}"`);
  }

  // 只有定位链接主动指定了起始步骤。之后换步也同步地址，便于刷新和分享。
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
    const s = step();
    const i = steps.indexOf(s);
    const details = (title, content) => `<details><summary>${esc(title)}</summary><p>${esc(content)}</p></details>`;
    const output = s.outputs?.length ? `<div class="fields">${s.outputs.map(k => field(k)).join('')}</div>
      <label class="muted supplement" for="thought">补充笔记（选填）</label>` : '';
    $('work').innerHTML = `
      <div class="row topline">
        <div class="tagline flex">${esc(s.group)} <span class="sep">/</span> 步骤 ${num(i)}</div>
        ${http?btn('share','复制步骤链接','copylink','link'):''}
      </div>
      <h2 id="title" tabindex="-1" class="title">${esc(s.title)}</h2>
      <p class="lead">${esc(s.lead)}</p>
      ${promptCard(s)}
      <div class="decision">
        <h3>${icon('note')}我的判断</h3>
        <p class="do" id="myq">${esc(s.question)}</p>
        ${output}
        <textarea id="thought" aria-labelledby="myq" rows="3" placeholder="${esc(s.noteHint || '记下你的想法…')}">${esc(current().notes[s.id])}</textarea>
      </div>
      ${output?'<div class="fieldnote">框内的项目资料会用于后续练习，示例内容可以改写。</div>':''}
      ${s.help?details(s.helpLabel || '练习提示', s.help):''}
      ${s.reflection && state.mode==='demo'?details('做完再看 · 参考复盘',s.reflection):''}
      ${s.shortcut?`<div class="hint-space">${jump(s.shortcut.id,s.shortcut.label)}</div>`:''}
      <footer>
        ${i?jump(steps[i-1].id,'上一步','navbtn'):btn('guide','使用指南','navbtn')}
        <div class="flex">
          <span id="finish">${markButton()}</span>
          ${steps[i+1]?jump(steps[i+1].id,'下一步','solid'):btn('records','查看随堂笔记','solid')}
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

  function switchMode(mode) {
    if (mode === state.mode) return;
    const dest = state[mode];
    if (mode === 'own' && !Object.values(dest.fields).some(Boolean) && !Object.keys(dest.notes).length) {
      edit(project,mode);
    } else {
      dest.step = current().step;
      state.mode = mode;
      render();
      toast('已切换 · '+C.name(course,mode));
    }
  }

  function guide() {
    const rows = [
      ['选一个项目',`“${course.demoLabel}”自带模拟材料。“我的项目”用于自己的练习。两套笔记独立保存。`],
      ['跟课或复练',course.intro || '在目录里找到要练的步骤，按任务说明操作。'],
      ['把提示词发给 AI','蓝色部分取自当前项目，黄色部分需要补充。复制到 WorkBuddy 或其他 AI，页面本身不调用模型。'],
      ['记录判断','在每一步写下理由并标记进度。随堂笔记可导出 Markdown，换电脑前还可以下载 JSON 备份。'],
      ['分享练习','网页版的步骤链接只定位课程和步骤。个人资料和笔记留在这台设备。共用电脑用完请重置记录。']
    ];
    dialog('使用指南',`<div class="guide">${rows.map(([h,t],i) =>
      `<i>${i+1}</i><div><h3>${esc(h)}</h3><p>${esc(t)}</p></div>`).join('')}</div>`,
      jump(steps[0].id,'从头练习','border')+btn('close','继续练习','solid'));
  }

  function records() {
    const list = steps.map((s,i) => {
      const out = (s.outputs || []).filter(k=>current().fields[k]).map(k =>
        `<p>${esc(fields[k][0])}：${esc(current().fields[k])}</p>`).join('');
      return `<section class="record"><div class="row">
        <span>${num(i)}　${esc(s.name)} ${current().done[s.id]?'✓':''}</span>${jump(s.id,'查看')}</div>
        <p>${esc(current().notes[s.id] || '尚无笔记')}</p>${out}</section>`;
    });
    dialog('随堂笔记',`
      <div class="row"><strong>${esc(C.name(course,state.mode))}</strong><span class="tag">已完成 ${doneCount()} / ${steps.length}</span></div>
      <p class="fieldnote">笔记与备份均包含当前项目的资料，请妥善保管。跨浏览器复练，请下载并导入 JSON 备份。</p>
      <div class="note-actions">${btn('backup','下载备份')}${btn('load','导入备份')}</div>
      <p id="loadError" role="alert"></p>${list.join('')}`,
      btn('reset','重置本项目','danger')+btn('export','导出 Markdown','solid','export'));
  }

  function download(backup) {
    const text = backup ? C.backup(course,state.mode,current()) : '\uFEFF'+C.markdown(course,state.mode,current());
    const file = new Blob([text],{type:backup?'application/json':'text/markdown;charset=utf-8'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = `${course.id}-${state.mode}-${Date.now()}.${backup?'backup.json':'md'}`;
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
      const {mode,work} = C.restore(course,await file.text());
      const message = `将用备份覆盖“${C.name(course,mode)}”的现有记录。其他项目不受影响。未备份的修改会丢失。`;
      confirmAction('导入当前课程的备份？',message,()=>{
        state[mode] = work;
        state.mode = mode;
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
    close, guide, records,
    apply:()=>onApply(),
    confirm:()=>{ close(); onConfirm(); },
    go:b=>go(b.dataset.step),
    demo:()=>switchMode('demo'),
    own:()=>switchMode('own'),
    project:()=>edit(project),
    edit:()=>edit(step().fields),
    select:()=>$('manual').select(),
    copy:b=>{
      const text = C.prompt(course,state.mode,current(),step());
      copy(text,b,text.includes('【填写')?'已复制模板，请补全后发送':'提示词已复制，可粘贴到 AI 对话框');
    },
    share:b=>{
      // 避免将来源地址上的其他参数、令牌或项目内容带入链接。
      copy(stepURL(),b,'已复制步骤链接，不含你的笔记');
    },
    finish:()=>{
      const work = current();
      work.done[work.step] = !work.done[work.step];
      save();
      updateNav();
      $('finish').innerHTML = markButton();
      toast(work.done[work.step]?'已记录完成进度':'已取消完成标记');
    },
    directory:()=>dialog('练习目录',`<nav class="steps" aria-label="全部练习">${directory()}</nav>`),
    reset:()=>confirmAction('确定重置本项目？',
      `将清除“${C.name(course,state.mode)}”的笔记、修改和进度。这个操作无法撤销。`,()=>{
        state[state.mode] = C.fresh(course,state.mode);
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
    if (el.dataset.fill) current().fields[el.dataset.fill] = el.value;
    save();
  });

  $('lesson').textContent = course.lesson;
  $('course-title').textContent = course.title;
  document.title = `${course.title} · 杏仁课堂`;
  $('author').textContent = course.author ? `${course.author} 主讲` : '提示词工作台';
  $('courses').hidden = courses.length < 2;
  $('demo-label').textContent = course.demoLabel;
  if (course.art !== 'camera.svg') $('btnDemo').querySelector('i').dataset.icon = 'book';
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
