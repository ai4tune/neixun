'use strict'
const forms = {
  text: ['一句结果或遇到的问题'],
  skill: ['Skill 名称', '解决什么工作', '如何测试', '测试结果或卡点'],
  html: ['作品名', '目标读者', '希望对方记住什么', '是否在别人设备打开或遇到的卡点'],
}
let record,
  view,
  follow = true,
  painted,
  composing = false
const selfStudy = role === 'learn'
function persist() {
  save('notes/' + key(lesson), record)
}
function personal() {
  record = load('notes/' + key(lesson)) || { key: key(lesson), notes: {}, drafts: {}, done: {}, sent: {}, question: '' }
  persist()
}
function task(p) {
  const s = p.student
  const prompt = s.prompt ? '<pre>' + esc(s.prompt) + '</pre>' + btn('复制提示词', 'prompt', 'primary') : ''
  const help =
    [
      ['AI 做什么', s.ai],
      ['你决定什么', s.decide],
      ['提示', s.hint],
    ]
      .filter((x) => x[1])
      .map(([k, v]) => '<p><b>' + k + '</b>　' + esc(v) + '</p>')
      .join('') + prompt
  return (
    '<article class="task">' +
    tag(types[p.type]) +
    '<h2>' +
    esc(p.screen.title) +
    '</h2>' +
    (s.form === 'none' ? p.screen.points.map((x) => '<p>' + esc(x) + '</p>').join('') : '') +
    '<p><b>你先做什么</b>　' +
    esc(s.task) +
    '</p><div class="note"><b>' +
    (s.form === 'none' ? '完成标准' : '交什么') +
    '</b>　' +
    esc(s.check) +
    '</div>' +
    (p.type === 'challenge' && help ? '<details><summary>需要一点提示</summary>' + help + '</details>' : help) +
    '</article>'
  )
}
async function enter() {
  secret = load('member/' + token)
  if (secret) {
    try {
      return accept(await api('pulse'))
    } catch (e) {
      if (e.status !== 403 && e.status !== 410) throw e
    }
  }
  const d = await api('entry')
  if (d.ended) return accept(d)
  joining = true
  secret = uid()
  app.innerHTML =
    '<div class="narrow">' +
    brand +
    wrap(
      d.title,
      tag(mode, 'warm') +
        (d.closed
          ? '<p>本场已停止入场</p>'
          : '<p>昵称、反馈、提问和主动提交的摘要会发给讲师。课堂结束后清除，未下课最长保留 24 小时。请勿填写真实姓名或机密。</p><p>笔记与草稿仅存本浏览器，换设备请先导出。昵称不等于完全匿名。</p><input id="nick" autocomplete="off" maxlength="18" placeholder="昵称可留空，自动分配"><br>' +
            btn('进入课堂', 'join', 'primary full')),
    ) +
    '</div>'
}
function student() {
  if (!record) personal()
  if (view === undefined) view = selfStudy ? 0 : state.step
  if (!selfStudy && follow && state.step !== view) {
    if (composing || document.activeElement.matches('input,textarea') || tray.open) follow = false
    else view = state.step
  }
  const p = lesson.pages[view],
    live = lesson.pages[state.step]
  const k = p?.activityId
  const name = selfStudy ? (window.offlineLesson ? '离线自学' : '课后复习') : state.mine.name + ' · ' + mode
  if (painted !== view) {
    painted = view
    const fields = k
      ? forms[p.student.form]
          .map(
            (x, i) =>
              '<label>' +
              x +
              '<textarea rows="2" data-field="' +
              i +
              '" maxlength="' +
              (p.student.form === 'text' ? 1000 : 250) +
              '">' +
              esc(record.drafts[k]?.[i]) +
              '</textarea></label>',
          )
          .join('')
      : ''
    const submit = k
      ? wrap(
          '作品摘要',
          '<small>任填一项即可，也可以只写卡点。请移除身份和客户信息。</small>' +
            fields +
            (!selfStudy
              ? '<label><input id="agree" type="checkbox"> 允许讲师审核后匿名展示本次摘要</label>' +
                btn('提交给讲师', 'submit', 'primary full') +
                '<div id="receipt"></div>'
              : record.sent[k]
                ? '<details><summary>课堂已交摘要 · 本机副本</summary><pre>' + esc(record.sent[k]) + '</pre></details>'
                : ''),
        )
      : ''
    app.innerHTML =
      '<div class="learner"><div class="between">' +
      brand +
      tag(name) +
      '</div><div id="follow"></div>' +
      row('<b>' + esc(lesson.title) + '</b>', !selfStudy && live ? '<b class="clock"></b>' : '') +
      (p
        ? '<div class="paging">' +
          btn('← 上一页', 'prev', '', view === 0) +
          '<span>' +
          (view + 1) +
          ' / ' +
          lesson.pages.length +
          '</span>' +
          btn(
            '下一页 →',
            'next',
            '',
            view === lesson.pages.length - 1 || (!selfStudy && !state.visited.includes(lesson.pages[view + 1]?.id)),
          ) +
          '</div>' +
          task(p) +
          submit +
          wrap(
            '我的笔记 · 仅本机',
            '<textarea id="note" rows="4" placeholder="记下你的判断或完整过程">' +
              esc(record.notes[p.id]) +
              '</textarea><label><input id="done" type="checkbox" ' +
              (record.done[p.id] ? 'checked' : '') +
              '> 本页已完成</label>',
          ) +
          '<div id="answers"></div>'
        : wrap('已入场，等待讲师开始', '开始后将自动跟随当前页。')) +
      '<div class="row wrap">' +
      btn('导出记录', 'backup') +
      btn('导入记录', 'restore') +
      '<input hidden id="restore" type="file" accept=".json"></div><p class="muted">笔记、草稿和已交摘要副本仅保存在本浏览器，清除数据或更换设备前请导出。</p>' +
      (p && !selfStudy ? '<div class="dock" id="dock"></div>' : '') +
      '</div>'
    window.scrollTo(0, 0)
    if ($('note'))
      $('note').oninput = (e) => {
        record.notes[p.id] = e.target.value
        persist()
      }
    if ($('done'))
      $('done').onchange = (e) => {
        record.done[p.id] = e.target.checked
        persist()
      }
    for (const el of document.querySelectorAll('[data-field]'))
      el.oninput = () => {
        const draft = (record.drafts[k] ||= [])
        draft[el.dataset.field] = el.value
        persist()
      }
    $('restore').onchange = async (e) => {
      try {
        const value = await readFile(e.target.files[0])
        if (
          value?.key !== key(lesson) ||
          !['notes', 'done', 'sent', 'drafts'].every(
            (k) => value[k] && typeof value[k] === 'object' && !Array.isArray(value[k]),
          ) ||
          Object.values(value.drafts).some(
            (x) => !Array.isArray(x) || x.some((y) => y != null && typeof y !== 'string'),
          )
        )
          throw Error('请选本课程同版本的备份')
        if (confirm('用备份替换本机本课记录？')) {
          record = value
          persist()
          painted = null
          student()
        }
      } catch (err) {
        toast(err.message)
      }
    }
  }
  if (selfStudy) return
  if ($('follow') && p && view < lesson.pages.length - 1) {
    document.querySelector('[data-act=next]').disabled = !state.visited.includes(lesson.pages[view + 1].id)
  }
  $('follow').innerHTML = follow
    ? ''
    : row(
        '<small>老师正在讲 ' + esc(live?.screen.title || '等待入场') + '</small>',
        btn('返回当前页', 'follow', 'primary'),
      )
  if (!p) return
  const mine = state.mine,
    w = mine.work[k]
  if (k)
    $('receipt').innerHTML = w
      ? '<p>' +
        tag('已交 v' + w.v + (w.ok ? ' · 已核验' : ' · 待核验'), 'green') +
        ' ' +
        (w.consent ? btn('撤回展示许可', 'withdraw', 'plain') : '仅讲师可见') +
        '</p><pre>' +
        esc(w.text) +
        '</pre>'
      : ''
  const choices = k ? ['操作中', '等 AI', '卡住了', '我做完了'] : ['听懂了', '慢一点', '举手']
  $('dock').innerHTML =
    choices.map((x) => btn(x, 'signal:' + x, mine.signals[p.id] === x ? 'primary' : '')).join('') +
    btn('提问' + (mine.questions.length ? ' ' + mine.questions.length : ''), 'ask')
  $('answers').innerHTML = mine.questions.length ? wrap('我的提问', questions()) : ''
}
function questions() {
  return state.mine.questions
    .map(
      (q) =>
        '<p>' +
        tag(q.done ? '已处理' : '已收', q.done ? 'green' : '') +
        ' ' +
        esc(q.text) +
        '</p>' +
        (q.answer ? '<div class="note">' + esc(q.answer) + '</div>' : ''),
    )
    .join('')
}
async function studentAction(a) {
  const p = lesson?.pages[view],
    k = p?.activityId
  if (a === 'join') return send('join', { name: $('nick').value })
  if (a === 'backup') return backup(lesson.id + '-我的记录', record)
  if (a === 'restore') return $('restore').click()
  if (a === 'prompt') return copy(p.student.prompt)
  if (['prev', 'next', 'follow'].includes(a)) {
    follow = a === 'follow'
    view = follow ? state.step : view + (a === 'prev' ? -1 : 1)
    return student()
  }
  const page = p.id
  if (a.startsWith('signal:')) {
    const value = a.split(':')[1]
    return send('signal', { page, value: state.mine.signals[page] === value ? '' : value })
  }
  if (a === 'ask') {
    modal(
      '私下提问',
      '<textarea rows="4" maxlength="400" id="question" placeholder="只发给讲师">' +
        esc(record.question) +
        '</textarea>' +
        btn('发送问题', 'question', 'primary') +
        questions(),
    )
    $('question').oninput = (e) => {
      record.question = e.target.value
      persist()
    }
    $('question').focus()
  }
  if (a === 'question') return send('ask', { page, text: $('question').value })
  const version = state.mine.work[k]?.v || 0
  if (a === 'withdraw') return send('withdraw', { page, activity: k, version })
  if (a === 'submit') {
    const labels = forms[p.student.form]
    const text = labels
      .map((label, i) => {
        const v = record.drafts[k]?.[i]?.trim()
        return v ? (labels.length === 1 ? v : label + '　' + v) : ''
      })
      .filter(Boolean)
      .join('\n')
    if (!text) return toast('先写一句结果或卡点')
    const consent = $('agree').checked
    await send('submit', { page, text, activity: k, version, consent })
    if ($('agree')) $('agree').checked = false
  }
}
document.addEventListener('compositionstart', () => (composing = true))
document.addEventListener('compositionend', () => (composing = false))
