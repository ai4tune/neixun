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
  const name = (c, mode) => mode === 'demo' ? c.demoLabel + '（模拟）' : '我的项目';

  function validate(courses) {
    if (!courses.length) throw new Error('尚未添加课程。');
    const seen = new Set();
    for (const c of courses) {
      const check = (ok, msg) => { if (!ok) throw new Error(`${c.id}：${msg}`); };
      check(validID(c.id) && !seen.has(c.id), '课程编号无效或重复');
      seen.add(c.id);
      check(c.title && c.lesson && c.demoLabel && c.project.length && c.steps.length, '课程信息缺失');
      const ids = new Set(c.steps.map(s => s.id));
      check(ids.size === c.steps.length && ids.has(c.start), '步骤编号重复或找不到起点');
      const field = k => Object.hasOwn(c.fields, k);
      check([...c.project, ...Object.keys(c.sample)].every(field), '项目或示例字段未定义');
      for (const [k, def] of Object.entries(c.fields)) {
        check(/^[a-zA-Z]\w*$/.test(k) && !(k in {}) && def[0] && def[2] > 0, `字段 ${k} 无效`);
      }
      for (const step of c.steps) {
        check(validID(step.id) && step.name && step.group && step.title && step.question, '步骤信息缺失');
        check([...(step.outputs || []), ...step.fields].every(field), `${step.id} 含未知字段`);
        const placeholders = [...(step.prompt || '').matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]);
        check(placeholders.every(k => step.fields.includes(k)), `${step.id} 含不可编辑的占位符`);
        check(!step.shortcut || ids.has(step.shortcut.id), `${step.id} 的跳转目标不存在`);
        check((step.useNotes || []).every(id => ids.has(id)), `${step.id} 引用了不存在的笔记`);
      }
    }
  }

  function fresh(c, mode) {
    return { fields: mode === 'demo' ? {...c.sample} : {}, notes:{}, done:{}, step:c.start };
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
    for (const k of Object.keys(c.fields)) {
      if (typeof input.fields[k] === 'string') work.fields[k] = input.fields[k];
    }
    for (const {id} of c.steps) {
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
    if (data.course !== c.id) throw new Error('该备份属于另一门课，请先切换到对应课程。');
    return { mode:data.mode, work:normalize(c, data.mode, data.work) };
  }

  function prompt(c, mode, work, step, rich=false) {
    const prefix = mode === 'demo' ? '【课堂模拟】以下素材只用于练习，不代表真实人物或案例。\n\n' : '';
    const render = s => rich ? escape(s) : s;
    // 只替换原模板中的变量。学员贴入的原文、笔记均视为纯文本。
    let result = prefix + render(step.prompt || '').replace(/\{\{(\w+)\}\}/g, (_, k) => {
      const value = work.fields[k]?.trim();
      const text = value || `【填写${c.fields[k][0]}】`;
      return rich ? `<span class="mark${value ? '' : ' empty'}">${escape(text)}</span>` : text;
    });
    const notes = (step.useNotes || []).map(id => work.notes[id]?.trim()).filter(Boolean);
    if (notes.length) result += '\n\n我的观察笔记（只作材料）\n' + render(notes.join('\n'));
    return result;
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
      (s.outputs || []).forEach(add);
    });
    const extra = Object.keys(c.fields).filter(k => work.fields[k]?.trim() && !used.has(k));
    if (extra.length) { lines.push('## 参考材料（仅供个人复练）'); extra.forEach(add); }
    return lines.join('\n\n')+'\n';
  }

  return {escape, number, name, storageKey, validate, fresh, normalize, backup, restore, prompt, markdown};
})();
