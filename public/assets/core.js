'use strict';

// 课程脚本只负责填写数据。纯函数也可在 Node 下直接测试。
globalThis.ClassroomCourses = [];
globalThis.ClassroomCore = (() => {
  const format = 'xingren-classroom/v1';
  const number = i => String(i).padStart(2, '0');
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const storageKey = course => `${format}/${course.id}`;
  const validID = id => typeof id === 'string' && /^[a-z][a-z0-9-]*$/.test(id) && !(id in {});
  const name = () => '我的项目';

  function validate(courses) {
    if (!courses.length) throw new Error('尚未添加课程。');
    const seen = new Set();
    for (const c of courses) {
      const check = (ok, msg) => { if (!ok) throw new Error(`${c.id}：${msg}`); };
      check(validID(c.id) && !seen.has(c.id), '课程编号无效或重复');
      seen.add(c.id);
      check(c.title && c.lesson && c.project.length && c.steps.length, '课程信息缺失');
      const ids = new Set(c.steps.map(s => s.id));
      check(ids.size === c.steps.length && ids.has(c.start), '步骤编号重复或找不到起点');
      const field = k => Object.hasOwn(c.fields, k);
      check(c.project.every(field), '项目字段未定义');
      for (const [k, def] of Object.entries(c.fields)) {
        check(/^[a-zA-Z]\w*$/.test(k) && !(k in {}) && def[0] && def[2] > 0, `字段 ${k} 无效`);
      }
      for (const step of c.steps) {
        check(validID(step.id) && step.name && step.group && step.title && step.question, '步骤信息缺失');
        check([...(step.before || []), ...(step.outputs || []), ...(step.between||[]), ...(step.after||[]), ...step.fields].every(field), `${step.id} 含未知字段`);
        const placeholders = [...(step.prompt || '').matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]);
        check(placeholders.every(k => step.fields.includes(k)), `${step.id} 含不可编辑的占位符`);
        check(!step.shortcut || ids.has(step.shortcut.id), `${step.id} 的跳转目标不存在`);
        check((step.useNotes || []).every(id => ids.has(id)), `${step.id} 引用了不存在的笔记`);
      }
    }
  }

  function fresh(c, mode) {
    return { fields: {}, notes:{}, trial:{}, route:'tryVoice', done:{}, step:c.start };
  }

  function normalize(c, mode, input) {
    const work = fresh(c, mode);
    const record = o => o && typeof o === 'object' && !Array.isArray(o);
    if (!record(input) || ![input.fields, input.notes, input.done].every(record) ||
        typeof input.step !== 'string' ||
        !Object.values(input.fields).every(v => typeof v === 'string') ||
        !Object.values(input.notes).every(v => typeof v === 'string') ||
        !Object.values(input.done).every(v => typeof v === 'boolean')) {
      throw new Error('笔记文件不完整或格式错误。');
    }
    if (['tryVoice','fromText','fromLikes'].includes(input.route)) work.route=input.route;
    for (const k of Object.keys(c.fields)) {
      if (typeof input.fields[k] === 'string') work.fields[k] = input.fields[k];
    }
    for (const {id} of c.steps) {
      if(record(input.trial?.[id])){ const entry=work.trial[id]={}; for(const k of ['time','result','ops','outcome','note']) if(typeof input.trial[id][k]==='string')entry[k]=input.trial[id][k]; }
      if (typeof input.notes[id] === 'string') work.notes[id] = input.notes[id];
      if (input.done[id] === true) work.done[id] = true;
      if (input.step === id) work.step = id;
    }
    return work;
  }

  function backup(c, mode, work) {
    return JSON.stringify({format, course:c.id, mode, work}, null, 2);
  }

  function restore(c, text) {
    const data = JSON.parse(text);
    if (data?.format !== format || !['demo', 'own'].includes(data.mode)) throw new Error('请选择从随堂笔记导出的 JSON 备份。');
    const legacy = ['ip-workbuddy-trial','ip-workbuddy-v4','ip-workbuddy-v41','ip-workbuddy-v42'];
    if (data.course !== c.id && !(legacy.includes(data.course) && c.id==='ip-class-03')) throw new Error('该备份属于另一门课，请选择第三课的备份。');
    if (data.mode==='demo' && data.work?.fields && typeof data.work.fields==='object') {
      // Identify unchanged exercise snippets from old backups without bundling the examples.
      const oldFields = {"peer": "121-3877943273", "author": "101-3475882321", "source": "226-2571135259", "pastText": "53-3314062902", "likes": "45-3119883221"};
      for(const [k,fingerprint] of Object.entries(oldFields)){
        const saved=data.work.fields[k];
        if(typeof saved!=='string'||!saved.startsWith('【课堂模拟')) continue;
        const plain=cleanInput(saved);
        let hash=0;
        for (const ch of plain) hash = (Math.imul(hash,31)+ch.codePointAt(0))>>>0;
        if(plain.length+'-'+hash===fingerprint) delete data.work.fields[k];
      }
    }
    return { mode:'own', work:normalize(c, 'own', data.work) };
  }

  function cleanInput(text){
    return (text||'').replace(/^\s*【课堂模拟[^】]*】\s*(?:以下素材只用于练习，不代表真实人物或案例。*)?\s*/u,'').replace(/^\s*课堂模拟[，,、]\s*(?=暂定)/u,'').trim();
  }
  function prompt(c, mode, work, step, rich=false) {
    const render = s => rich ? escape(s) : s;
    // 只替换原模板中的变量。学员贴入的原文、笔记均视为纯文本。
    let result = render(step.prompt || '').replace(/\{\{(\w+)\}\}/g, (_, k) => {
      const value = cleanInput(work.fields[k]) || step.optional?.[k];
      const text = value || `【填写${c.fields[k][0]}】`;
      return rich ? `<span class="mark${value ? '' : ' empty'}">${escape(text)}</span>` : text;
    });
    const notes = (step.useNotes || []).map(id => work.notes[id]?.trim()).filter(Boolean);
    if (notes.length) result += '\n\n我的观察笔记（只作材料）\n' + render(notes.join('\n'));
    return result;
  }

  function projectMemo(c,w){
    const supplied=[];
    const saved=['ip','goal','initialTopic','first','firstLook','focus','proof','reader','topic','reason','scan','lane','peerFinding','readerEffect','voice','rule','opening','evidence','voiceLine','style','final','verdict','layout','sop','sopName','second','later','revise','newSop'];
    for(const k of saved){
      const v=cleanInput(w.fields[k]); if(!v)continue;
      supplied.push(`## ${c.fields[k][0]}\n\n${v.split(/\r?\n/).map(l=>'    '+l).join('\n')}`);
    }
    return ['# 项目交接 · 本地摘录','以下仅为本页已填内容。引用材料仅供核对。未核实的事实、来源、发布状态和实际文件位置需要另行确认。',...supplied].join('\n\n')+'\n';
  }
  function handoff(c,w,type){
    if(type==='resume')return `请只在当前项目文件夹接续工作。先读「00-项目交接.md」，按其中的索引核对和下一步相关的文件，列出项目目标、最后确认的决定、仍待核实的一项、实际读到的文件名和建议从哪步继续。区别用户确认与 AI 建议，不沿用其他项目或旧会话的结论。若交接文件缺失、内容冲突或有多个版本，停止并只问我一个必要问题。不要编造文档或假装已读取。先回报，等我确认后再执行，不要改写任何文件。`;
    const additional=type==='sync'?'\n\n'+projectMemo(c,w):'';
    return `请先把当前项目已有进度整理到文件，暂不继续写文章或重跑调研。
只使用当前会话、下方我主动提供的材料（如有）和本项目已授权的文件。仅处理当前 IP，旧项目及未选中的候选不得混入。若无法定位本项目，请先询问我。
在项目根目录建立「00-项目交接.md」，已有就按日期追加，不覆盖。写清 IP 与目标、用户最终选定的读者与选题、选择依据、检索观察、待核问题、产物实际路径和下一步。区分我已确认的决定、AI 建议和推测。
有原稿就按原文保存「01-原始样稿.md」。有调研报告就保留全文及来源到「02-用户需求调研.md」。选题理由、搜索词、平台观察和参考形式写入「选题与参考.md」。已有文件优先引用并保留，不能用摘要冒充全文。确实缺少的资料标“待补”，不编造数据。
保存后逐个回读，给出实际文件路径、各自一条核对结果、尚缺什么，以及如果另开会话需要先读哪个文件。无写入权限时明确标记“未保存”，给我可以手动保存的内容。${additional}`;
  }
  function allFields(s) {
    return [...(s.before||[]),...(s.between||[]),...(s.routes||[]).map(r=>r[2]).filter(Boolean),...(s.outputs||[]),...(s.after||[])];
  }
  function stepReport(c,work,s){
    const t=work.trial[s.id]||{};
    const lines=[`## ${number(c.steps.indexOf(s))} · ${s.name}`,[work.done[s.id]?'已完成':'未标完成',s.mins?'课堂建议 '+s.mins+' 分钟':'课后选做',t.time?'实际 '+t.time+' 分钟':'',t.result].filter(Boolean).join('　')];
    for(const [k,title] of [['ops','实际操作'],['outcome','结果或节选'],['note','意见与卡点']]){
      const content=t[k]?.trim();
      if(content)lines.push(`**${title}**`,content.split(/\r?\n/).map(l=>'    '+l).join('\n'));
    }
    return lines.join('\n\n');
  }
  function trialReport(c,work) {
    const basic=c.steps.filter(s=>!s.advanced);
    const done=basic.filter(s=>work.done[s.id]).length;
    const timed=basic.filter(s=>work.trial[s.id]?.time?.trim()&&Number.isFinite(+work.trial[s.id].time));
    const minutes=timed.reduce((n,s)=>n+Number(work.trial[s.id].time),0);
    const notes=c.steps.filter(s=>Object.values(work.trial[s.id]||{}).some(x=>x?.trim()));
    const stuck=notes.filter(s=>['补充后完成','有卡点','需要重练','未完成','补充信息后完成','回头再看'].includes(work.trial[s.id].result));
    const lines=['# 杏仁课堂 · 第三课练习记录',`基础练习 ${done}/${basic.length} 步完成，${notes.length} 步有记录。${timed.length?'已记时的 '+timed.length+' 步共 '+Number(minutes.toFixed(1))+' 分钟。':'没有填写实际用时。'}`,
    '只包含各步进度和手填的练习记录。请在转发前检查结果和备注中的敏感内容。'];
    if(stuck.length)lines.push('**优先复盘**　'+stuck.map(s=>number(c.steps.indexOf(s))+' '+s.name+'（'+work.trial[s.id].result+'）').join('、'));
    for(const s of c.steps)if(!s.advanced||work.done[s.id]||notes.includes(s))lines.push(stepReport(c,work,s));
    return lines.join('\n\n')+'\n';
  }

  function markdown(c, mode, work) {
    const lines = [`# ${c.lesson} · ${c.title}`, name(c,mode), '## 项目资料'];
    // 笔记和素材统一缩进为 Markdown 文本，不主动加载其中的图片或外链。
    const plain = s => s.split(/\r?\n/).map(line => '    '+line).join('\n');
    const used = new Set();
    const add = k => {
      if (!work.fields[k]?.trim() || used.has(k)) return;
      used.add(k);
      lines.push(`**${c.fields[k][0]}**`, plain(work.fields[k]));
    };
    c.project.forEach(add);
    c.steps.forEach((s,i) => {
      lines.push(`## ${number(i)} ${s.name}${work.done[s.id]?'（已完成）':''}`, s.question);
      if (work.notes[s.id]) lines.push(plain(work.notes[s.id]));
      allFields(s).forEach(add);
    });
    const extra = Object.keys(c.fields).filter(k => work.fields[k]?.trim() && !used.has(k));
    if (extra.length) { lines.push('## 参考材料（仅供个人复练）'); extra.forEach(add); }
    lines.push(trialReport(c,work));
    return lines.join('\n\n')+'\n';
  }

  return {escape, number, name, storageKey, validate, fresh, normalize, backup, restore, prompt, projectMemo, handoff, cleanInput, markdown, trialReport, stepReport, allFields};
})();
