'use strict'
let imageURL = '',
  scene = '',
  windowAt = 0,
  channel,
  previewID,
  previewAck,
  roomKey
const joinLink = () => entry + 'join/' + state.code
const wallLink = () => entry + (state.preview ? 'preview/' + previewID : 'screen/' + state.wall)
const signals = ['操作中', '等 AI', '卡住了', '我做完了']
const pages = () => lesson.pages
const current = () => pages()[state.step]
const questionsOpen = () =>
  state.users.flatMap((u) => u.questions.filter((q) => !q.done).map((q) => ({ ...q, uid: u.id, name: u.name })))
function login() {
  state = {}
  scene = ''
  tray.close()
  app.innerHTML =
    '<div class="narrow">' +
    brand +
    wrap(
      '进入讲师台',
      '<p>选课、预演与现场授课</p><input id="pass" type="password" placeholder="讲师口令" autocomplete="current-password">' +
        btn('登录', 'login', 'primary full') +
        (location.hostname === '127.0.0.1' ? '<small>本机彩排 · 口令在项目 .live/讲师口令.txt</small>' : ''),
    ) +
    '</div>'
  $('pass').onkeydown = (e) => {
    if (e.key === 'Enter') action('login').catch((e) => toast(e.message))
  }
  $('pass').focus()
}
async function libraryHome() {
  const { library } = await api('library')
  const k = load('last')
  const choice = library.find((x) => key(x) === k) || library.sort((a, b) => b.count - a.count)[0]
  if (choice) return prepare((await api('course', { key: key(choice) })).lesson)
  app.innerHTML =
    '<div class="narrow">' +
    brand +
    wrap('准备第一节课', btn('导入课程', 'library', 'primary') + btn('历史记录', 'history')) +
    '</div>'
}
async function shelf() {
  const { library } = await api('library')
  modal(
    '我的课程',
    '<p>选择后可预览三端。导入与开课都不会自动发布复习页。</p><input type="file" hidden id="file" accept=".json">' +
      btn('导入 JSON', 'import', 'primary') +
      library
        .map(
          (c) =>
            '<section class="item">' +
            tag('v' + c.version + ' · ' + c.count + ' 页 · ' + c.minutes + ' 分钟') +
            '<h3>' +
            esc(c.title) +
            '</h3><p>' +
            esc(c.goal) +
            '</p>' +
            btn('预览课程', 'pick:' + key(c)) +
            btn('删除', 'remove:' + key(c), 'danger') +
            '</section>',
        )
        .join(''),
  )
  $('file').onchange = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    try {
      const checked = await api('check', { lesson: await readFile(f) })
      const c = checked.lesson
      modal(
        '检查通过',
        wrap(c.title, esc(c.goal) + '<p>' + c.pages.length + ' 页 · v' + esc(c.version) + '</p>') +
          btn('保存并预览', 'saveCourse', 'primary') +
          btn('重新选择', 'library'),
      )
      pending = c
    } catch (err) {
      $('msg').textContent = err.message
      e.target.value = ''
    }
  }
}
let pending
function prepare(c) {
  lesson = c
  save('last', key(c))
  tray.close()
  state = { preview: true, step: 0, left: c.pages[0].minutes * 60000, rev: 1, count: 0, submitted: 0, users: [] }
  scene = ''
  windowAt = 0
  previewAck = null
  channel?.close()
  previewID = uid()
  channel = new BroadcastChannel(previewID)
  channel.onmessage = (e) => {
    if (e.data === 'ready') broadcast()
    else if (e.data.rev === state.rev) previewAck = { ...e.data, time: now() }
  }
  studio()
  tick()
}
function broadcast() {
  if (!state.preview) return
  channel.postMessage({
    state,
    slides: {
      title: lesson.title,
      pages: pages().map(({ section, type, screen, student }) => ({
        section,
        type,
        screen,
        check: student.form === 'none' ? '' : student.check,
      })),
    },
  })
}
function wallStatus() {
  const ack = state.preview ? previewAck : state.ack
  if (!ack && !windowAt) return '展示窗未打开'
  if (now() - Math.max(ack?.time || 0, windowAt) > 9500) return '展示窗已断开'
  if (ack?.rev !== state.rev) return '展示窗正在同步'
  return (
    '展示窗已显示' +
    (state.overlay?.qr
      ? '入场码'
      : state.overlay
        ? '匿名作品'
        : state.step < 0
          ? '等待页'
          : '第 ' + (state.step + 1) + ' 页')
  )
}
function slide() {
  const p = current(),
    overlay = state.overlay,
    waiting = !p || overlay?.qr
  const practice = p && ['practice', 'challenge'].includes(p.type)
  let body = '',
    foot = '',
    right = num(state.step + 1) + ' / ' + num(pages().length)
  if (overlay?.text) {
    body = '<div class="quote">' + esc(overlay.text) + '</div>'
    foot = '匿名作品 · 已获展示许可'
  } else if (waiting) {
    body =
      '<div class="welcome"><h1>' +
      esc(lesson.title) +
      '</h1><p>' +
      (state.closed
        ? '已停止新入场'
        : mode === '本机彩排'
          ? '本机彩排 · 请在本机打开学员链接'
          : '扫码或打开链接加入课堂') +
      '</p></div>' +
      (state.closed ? '' : '<img class="qr" alt="入场二维码" ' + (imageURL ? 'src="' + imageURL + '"' : 'hidden') + '>')
    foot = state.closed ? '等待开始' : esc(joinLink())
    right = state.count + ' 人已加入'
  } else {
    const { title, points } = p.screen
    const check = p.check ?? (p.student.form !== 'none' ? p.student.check : '')
    const illustrated =
      ['knowledge', 'cover'].includes(p.type) && title.length <= 21 && points.every((x) => x.length <= 21)
    const heading = illustrated ? esc(title).replace(/^(.{3,10}，)(.{4,})$/, '$1<br><em>$2</em>') : esc(title)
    body =
      '<div class="' +
      (illustrated ? 'illustrated' : '') +
      '"><h1>' +
      heading +
      '</h1>' +
      points.map((t, i) => '<p><span>' + num(i + 1) + '</span>' + esc(t) + '</p>').join('') +
      '</div>' +
      (practice ? '<b class="clock"></b>' : illustrated ? '<img class="art" src="lesson.svg" alt="">' : '')
    foot = esc(check || lesson.title)
    if (practice) right = state.submitted + ' / ' + state.count + ' 已交'
  }
  return (
    '<div class="slide"><div class="meta"><b>杏仁课堂</b><span>' +
    esc(overlay?.text ? '成果讲评' : waiting ? mode : p.section + '　/　' + types[p.type]) +
    '</span></div><div class="content">' +
    body +
    '</div><div class="foot"><span>' +
    foot +
    '</span><b>' +
    right +
    '</b></div></div>'
  )
}
async function picture() {
  if (!state.closed && !imageURL && state.code && (state.step < 0 || state.overlay?.qr)) {
    const id = state.id
    const data = await api('image')
    if (id !== state.id) return
    imageURL = data.image
    for (const img of document.querySelectorAll('.qr')) {
      img.src = imageURL
      img.hidden = false
    }
  }
}
async function projector() {
  document.body.className = 'projector'
  const rev = state.rev
  app.innerHTML = slide() + btn('全屏', 'full', 'fullscreen')
  tick()
  await picture()
  const img = app.querySelector('img:not([hidden])')
  if (img) await img.decode()
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (rev !== state.rev || state.ended) return
      acked = rev
      if (role === 'preview') channel.postMessage({ rev })
      else api('ack', { step: state.step, rev, etag: state.etag, has: state.id }).catch(() => network(true))
    }),
  )
}
function outline() {
  return (
    row('<h3>课程大纲</h3>', tag(Math.max(state.step + 1, 0) + ' / ' + pages().length)) +
    '<nav>' +
    pages()
      .map(
        (p, i) =>
          (p.section !== pages()[i - 1]?.section ? '<small>' + esc(p.section) + '</small>' : '') +
          btn(
            '<span>' + num(i + 1) + '</span>' + esc(p.screen.title),
            'goto:' + i,
            'nav ' + (state.step === i ? 'selected' : ''),
          ),
      )
      .join('') +
    '</nav>'
  )
}
function notes(p) {
  const t = p?.teacher
  return (
    row('<h3>讲师提示</h3>', '<small>仅自己可见</small>') +
    (t
      ? '<div class="time">' +
        row(tag(types[p.type]), '<b class="clock"></b>' + btn(state.until ? '暂停' : '继续', 'timer:toggle')) +
        row(
          '<small>建议 ' + p.minutes + ' 分钟</small>',
          btn('＋1 分钟', 'timer:plus', 'plain') + btn('重置', 'timer:reset', 'plain'),
        ) +
        '</div>' +
        '<h4>本页目标</h4><p>' +
        esc(t.goal) +
        '</p><h4>可以这样说</h4><p>' +
        esc(t.say) +
        '</p><div class="stop"><b>讲到这里就停</b><br>' +
        esc(t.stop) +
        '</div>' +
        (t.script ? '<details><summary>逐字稿</summary><p>' + esc(t.script) + '</p></details>' : '') +
        '<h4>下一页引导 →</h4><p>' +
        esc(t.next) +
        '</p>'
      : '<h4>课程目标</h4><p>' +
        esc(lesson.goal) +
        '</p><div class="note">将展示窗拖到扩展屏，点击全屏。请学员入场，确认人数后开始。</div>')
  )
}
function updatePresence() {
  const active = state.users.filter((u) => now() - u.last <= 30000).length
  $('people').textContent = state.count + ' 加入 · ' + active + ' 在线'
}
function studio() {
  if (roomKey !== state.id) {
    imageURL = ''
    roomKey = state.id
    windowAt = 0
  }
  const p = current(),
    prep = state.preview
  const stamp = [prep, state.id, state.rev].join('-')
  if (scene !== stamp) {
    scene = stamp
    const navScroll = document.querySelector('nav')?.scrollTop || 0
    app.innerHTML =
      '<header>' +
      brand +
      '<div class="course"><b>' +
      esc(lesson.title) +
      '</b><small>' +
      esc(mode) +
      ' · ' +
      (prep ? '备课预览 · v' + lesson.version : '场次 ' + state.id.slice(-5) + ' · <span id="online">已连接</span>') +
      '</small></div>' +
      '<div class="tools">' +
      (prep ? btn('课库 / 导入', 'library') : '<span id="people"></span>' + btn('学员入场', 'invite')) +
      btn('历史记录', 'history') +
      btn('学员预览', 'student') +
      btn('打开展示窗', 'wall', prep ? '' : 'primary') +
      (prep ? btn('开课', 'open', 'primary') : btn('下课', 'end', 'danger')) +
      '</div></header>' +
      '<div class="grid"><aside class="panel outline">' +
      outline() +
      '<small class="short">← → 翻页　空格 暂停　Esc 退出</small></aside>' +
      '<div class="center"><section class="panel stage">' +
      row(
        '<b>展示预览</b>' + btn('大纲', 'outline', 'plain compact'),
        '<small id="connection"></small>' +
          (prep
            ? ''
            : state.overlay
              ? btn('退出展示', 'hide', 'primary')
              : btn('入场码', 'qr', 'plain', state.closed || !p)),
      ) +
      '<div id="slide"></div><div class="paging">' +
      btn('← 上一页', 'goto:' + (state.step - 1), '', state.step <= 0) +
      '<small>' +
      (p ? types[p.type] + ' · ' + (state.step + 1) + ' / ' + pages().length : '等待学员加入') +
      '</small>' +
      btn(
        !p ? '开始授课 →' : state.step === pages().length - 1 ? '已到末页' : '下一页 →',
        'goto:' + (state.step + 1),
        'primary',
        state.step === pages().length - 1,
      ) +
      '</div></section>' +
      (prep
        ? wrap(
            '本课目标',
            esc(lesson.goal) +
              '<div class="row wrap">' +
              btn('课程文件', 'files') +
              btn('下载学员练习包', 'offline') +
              btn('发布复习页', 'publish') +
              '</div>',
          )
        : '<section class="panel feedback" id="feedback"></section>') +
      '</div><aside class="panel hints">' +
      notes(p) +
      '</aside></div>'
    document.querySelector('nav').scrollTop = navScroll
    const active = document.querySelector('.selected')
    if (active) active.scrollIntoView({ block: 'nearest' })
    if (prep) broadcast()
  }
  const stampSlide = [scene, state.count, state.submitted].join('/')
  if ($('slide').dataset.stamp !== stampSlide) {
    $('slide').innerHTML = slide()
    $('slide').dataset.stamp = stampSlide
    picture().catch(() => toast('二维码加载失败，请复制入场链接'))
  }
  if (!prep) {
    updatePresence()
    if (tray.open && tray.dataset.works) {
      const [activity, only] = tray.dataset.works.split(':')
      const stamp = workStamp(activity)
      if (tray.dataset.stamp !== stamp) works(activity, only === 'true')
    }
    const html = feedback()
    if ($('feedback').innerHTML !== html) $('feedback').innerHTML = html
  }
}
function feedback() {
  const p = current(),
    qs = questionsOpen()
  const statuses = state.users.map((u) => u.signals[p?.id] || '未反馈')
  const counts = p?.activityId ? ['未反馈', ...signals] : ['听懂了', '慢一点', '举手']
  const ok = state.users.filter((u) => u.work[state.activity]?.ok).length
  const stats = counts.map((s) => [s, statuses.filter((x) => x === s).length])
  if (p?.activityId) stats.push(['已交', state.submitted], ['核验', ok])
  return (
    row(
      '<h3>课堂反馈</h3>' + btn('提问 ' + qs.length, 'questions', qs.length ? 'warm' : 'plain'),
      btn('全班进度', 'roster', 'plain') +
        btn('作品 ' + state.submitted, 'works', p?.type === 'showcase' ? 'primary' : 'plain') +
        btn('报告', 'report', 'plain'),
    ) +
    '<div class="stats">' +
    stats.map(([x, n]) => '<div><small>' + x + '</small><b>' + n + '</b></div>').join('') +
    '</div>' +
    (qs.length ? btn(esc(qs[0].name + '　' + qs[0].text), 'questions', 'question') : '')
  )
}
let currentReport,
  historyCache = []
const historyTime = (time) =>
  new Date(time).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
async function historyHome() {
  historyCache = (await api('history')).history
  modal(
    '历史记录',
    '<p>每次下课自动保存匿名汇总，仅讲师可见。记录长期保留，删除课程也不会删除历史。</p>' +
      (historyCache.length
        ? historyCache
            .map(
              (h, i) =>
                '<section class="item">' +
                tag(historyTime(h.start)) +
                '<h3>' +
                esc(h.report.课程) +
                '</h3><p>v' +
                esc(h.report.版本) +
                ' · 加入 ' +
                esc(h.report.加入昵称数) +
                ' 人 · 提问 ' +
                esc(h.report.提问数) +
                ' 条 · 练习 ' +
                esc(h.report.练习.length) +
                ' 项</p>' +
                btn('查看汇总', 'historyView:' + i, 'primary') +
                btn('导出 JSON', 'historyExport:' + i) +
                '</section>',
            )
            .join('')
        : '<p>还没有历史课堂。确认下课后，汇总会自动出现在这里。</p>'),
  )
}
function historyDetail(index) {
  const i = Number(index),
    h = historyCache[i]
  if (!h) return historyHome()
  const p = h.report
  modal(
    '课堂汇总',
    tag(historyTime(h.start)) +
      '<h3>' +
      esc(p.课程) +
      '</h3><p><small>' +
      esc(h.course) +
      ' · 场次 ' +
      esc(p.场次) +
      '<br>' +
      esc(historyTime(h.start)) +
      ' 至 ' +
      esc(historyTime(h.ended)) +
      '</small></p>' +
      '<div class="stats history-stats"><div><small>加入学员</small><b>' +
      esc(p.加入昵称数) +
      '</b></div><div><small>提问</small><b>' +
      esc(p.提问数) +
      '</b></div><div><small>练习</small><b>' +
      esc(p.练习.length) +
      '</b></div></div>' +
      '<h4>练习统计</h4>' +
      (p.练习.length
        ? '<div class="history-scroll"><table><thead><tr><th scope="col">练习</th><th scope="col">自报完成</th><th scope="col">已交</th><th scope="col">已核验</th></tr></thead><tbody>' +
          p.练习
            .map(
              (x) =>
                '<tr><th scope="row">' +
                esc(x.任务) +
                '</th><td>' +
                esc(x.自报完成) +
                '</td><td>' +
                esc(x.已交) +
                '</td><td>' +
                esc(x.已核验) +
                '</td></tr>',
            )
            .join('') +
          '</tbody></table></div>'
        : '<p>本课没有练习。</p>') +
      '<p><small>' +
      esc(p.口径) +
      '</small></p>' +
      btn('导出 JSON', 'historyExport:' + i, 'primary') +
      btn('返回历史列表', 'history'),
  )
}
const workStamp = (k) => JSON.stringify(state.users.map((u) => [u.work[k]?.v, u.work[k]?.ok]))
function works(k = state.activity, only = false) {
  const acts = [
    ...new Set(
      pages()
        .map((p) => p.activityId)
        .filter(Boolean),
    ),
  ]
  const items = state.users.filter((u) => u.work[k] && (!only || u.work[k].consent))
  modal(
    '课堂作品',
    '<div class="row wrap">' +
      acts.map((x, i) => btn('练习 ' + (i + 1), 'works:' + x, x === k ? 'primary' : '')).join('') +
      '</div><p>' +
      esc(pages().find((p) => p.activityId === k)?.screen.title || '尚未进入练习') +
      '</p>' +
      (k ? btn(only ? '查看全部' : '只看允许展示', 'works:' + k + (!only ? ':yes' : ''), 'plain') : '') +
      (items
        .map(
          (u) =>
            '<section class="item">' +
            row(
              '<b>' +
                esc(u.name) +
                '</b>' +
                tag(u.work[k].ok ? '已核验' : '待核验') +
                tag(u.work[k].consent ? '允许展示' : '私有'),
              btn('查看', 'inspect:' + k + ':' + u.id),
            ) +
            '</section>',
        )
        .join('') || '<p>暂无符合条件的作品</p>'),
  )
  tray.dataset.works = k + ':' + only
  tray.dataset.stamp = workStamp(k)
}
let inspected
function inspect(k, id) {
  const u = state.users.find((x) => x.id === id),
    w = u.work[k]
  inspected = { uid: id, activity: k, version: w.v }
  modal(
    '作品预览 · v' + w.v,
    '<p>' +
      esc(u.name) +
      ' · ' +
      esc(pages().find((p) => p.id === w.page).screen.title) +
      '</p><pre>' +
      esc(w.text) +
      '</pre><p>请先检查内容有无身份、单位或敏感信息。大屏仅显示上方摘要。</p>' +
      btn(w.ok ? '取消核验' : '确认核验', 'verify') +
      btn(w.consent ? '确认匿名投屏' : '未获许可', 'show', 'primary', !w.consent),
  )
}
async function offline() {
  const [css, common, studentJS] = await Promise.all(
    ['style.css', 'common.js', 'student.js'].map(async (f) => {
      const r = await fetch(f)
      if (!r.ok) throw Error('下载失败')
      return r.text()
    }),
  )
  const c = {
    id: lesson.id,
    version: lesson.version,
    title: lesson.title,
    goal: lesson.goal,
    pages: pages().map(({ id, screen, student, type, section, activityId }) => ({
      id,
      screen,
      student,
      type,
      section,
      activityId,
    })),
  }
  const data = JSON.stringify(c).replaceAll('<', '\\u003c')
  download(
    lesson.id + '-学员练习.html',
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>杏仁课堂 · 离线自学</title><style>' +
      css +
      '</style><div id="error" hidden></div><main id="app"></main><dialog id="tray"></dialog><div id="tip"></div><script>window.offlineLesson=' +
      data +
      ';<\/script><script>' +
      common +
      '\n' +
      studentJS +
      '\nlesson=window.offlineLesson;student();<\/script></html>',
    'text/html',
  )
}
let lastJump = 0
async function teacherAction(action) {
  const [a, b, c] = action.split(':')
  if (a === 'login') {
    const result = await api('login', { password: $('pass').value })
    csrf = result.csrf
    save('csrf', csrf, true)
    return accept(await api('read'))
  }
  if (a === 'library') return shelf()
  if (a === 'history') return historyHome()
  if (a === 'historyView') return historyDetail(b)
  if (a === 'historyExport') {
    const h = historyCache[Number(b)]
    if (!h) return historyHome()
    return backup(h.report.课程 + '-' + new Date(h.start).toISOString().slice(0, 10) + '-课堂汇总', h.report)
  }
  if (a === 'remove') {
    if (
      !confirm(
        '确定永久删除课程「' + b + '」？\n课件、课库记录和已发布复习内容都会被删除，旧复习链接将失效，且无法恢复。',
      )
    )
      return
    await api('deleteCourse', { key: b })
    if (lesson && key(lesson) === b) save('last', null)
    if (lesson && key(lesson) === b && state.preview) await libraryHome()
    else await shelf()
    return toast('课程已删除')
  }
  if (a === 'pick') return prepare((await api('course', { key: b })).lesson)
  if (a === 'import') return $('file').click()
  if (a === 'saveCourse') return prepare((await api('import', { lesson: pending })).lesson)
  if (a === 'files')
    return modal(
      '课程文件',
      '<p>完整 JSON 含讲师私有稿，请妥善保管。复制或换版后可导出修改。</p>' +
        btn('导出 JSON', 'export') +
        btn('复制课程', 'duplicate') +
        btn('另存版本', 'version'),
    )
  if (a === 'export') return backup(lesson.id + '-' + lesson.version, lesson)
  if (a === 'duplicate' || a === 'version') {
    const field = a === 'duplicate' ? 'id' : 'version'
    const value = prompt('输入新的 ' + field)
    if (value) return prepare((await api('import', { lesson: { ...lesson, [field]: value } })).lesson)
  }
  if (a === 'offline') return offline()
  if (a === 'publish' && confirm('确认课件、学员任务与提示词均可公开转发？发布后固定链接长期可读。')) {
    const result = await api('publish', { lesson })
    return copy(entry + 'learn/' + result.published)
  }
  if (a === 'outline') return modal('跳转页面', outline())
  if (a === 'student') {
    const p = current() || pages()[0]
    return modal(
      '学员预览 · 不计入人数',
      task(p) + (p.activityId ? wrap('作品摘要', forms[p.student.form].map((x) => '<p>' + x + '</p>').join('')) : ''),
    )
  }
  if (a === 'prompt') return copy((current() || pages()[0]).student.prompt)
  if (a === 'wall') {
    windowAt = now()
    const win = window.open('about:blank', '_blank', 'popup,width=1160,height=680')
    if (!win)
      return modal(
        '浏览器阻止了弹窗',
        '<p>请在地址栏允许本站弹窗，或复制链接到新窗口。</p>' + btn('复制只读链接', 'wallCopy'),
      )
    win.opener = null
    win.location.replace(wallLink())
    return
  }
  if (a === 'wallCopy') return copy(wallLink())
  if (a === 'open') {
    if (windowAt) toast('开课后请重新打开展示窗')
    channel?.postMessage({ ended: true })
    return send('open', { lesson })
  }
  if (a === 'goto' || a === 'timer') {
    tray.close()
    const step = Number(b)
    if (a === 'goto') {
      if (!pages()[step] || step === state.step || Date.now() - lastJump < 300) return
      lastJump = Date.now()
    }
    if (!state.preview) return send(a, a === 'goto' ? { step } : { mode: b })
    if (a === 'goto') {
      state.step = step
      state.until = 0
      state.left = current().minutes * 60000
    } else if (b === 'reset') {
      state.until = 0
      state.left = current().minutes * 60000
    } else if (b === 'plus') {
      if (state.until) state.until = Math.max(state.until, now()) + 60000
      else state.left += 60000
    } else if (state.until) {
      state.left = left() * 1000
      state.until = 0
    } else state.until = now() + (state.left || current().minutes * 60000)
    state.rev++
    studio()
    tick()
    return
  }
  if (a === 'invite')
    return modal(
      '学员入场',
      '<p>' +
        esc(mode) +
        ' · ' +
        (mode === '本机彩排' ? '链接只在这台电脑可用。' : '请用学员设备打开链接。') +
        '</p>' +
        (state.closed
          ? ''
          : btn('复制入场链接', 'joinCopy') +
            '<a class="action" target="_blank" rel="noopener" href="' +
            joinLink() +
            '">打开学员端 ↗</a>') +
        btn(state.closed ? '重新开放' : '停止新入场', 'door'),
    )
  if (a === 'joinCopy') return copy(joinLink())
  if (a === 'roster')
    return modal(
      '全班进度 · 近 30 秒在线',
      state.users
        .map(
          (u) =>
            '<p>' +
            esc(u.name) +
            '　' +
            tag(now() - u.last <= 30000 ? '在线' : '离线') +
            ' ' +
            esc(u.signals[current()?.id] || '未反馈') +
            ' ' +
            (u.work[state.activity]?.ok ? '已核验' : u.work[state.activity] ? '已交' : '') +
            '</p>',
        )
        .join('') || '等待学员入场',
    )
  if (a === 'questions')
    return modal(
      '未处理提问',
      questionsOpen()
        .map(
          (q) =>
            '<section class="item">' +
            esc(q.name) +
            ' · ' +
            esc(pages().find((p) => p.id === q.page).screen.title) +
            '<p>' +
            esc(q.text) +
            '</p><textarea id="q' +
            q.id +
            '" placeholder="私下答复，留空仅标记处理" maxlength="400"></textarea>' +
            btn('答复并标记已处理', 'answer:' + q.uid + ':' + q.id, 'primary') +
            '</section>',
        )
        .join('') || '暂无待处理问题',
    )
  if (a === 'answer') return send('answer', { uid: b, qid: c, text: $('q' + c).value })
  if (a === 'works') return works(b, !!c)
  if (a === 'inspect') return inspect(b, c)
  if (a === 'show' || a === 'verify') return send(a, inspected)
  if (a === 'report' || a === 'end') {
    currentReport = (await api('report')).report
    return modal(
      '本场报告',
      '<pre>' +
        esc(JSON.stringify(currentReport, null, 2)) +
        '</pre>' +
        btn('导出匿名汇总', 'reportJSON', 'primary') +
        (state.published ? btn('复制复习链接', 'review') : '<p>尚未发布复习页，下课后可在备课页发布。</p>') +
        (a === 'end'
          ? '<p>确认下课将自动永久保存本场匿名汇总，然后清除本场名单、问答与作品。保存失败时不会下课。</p>' +
            btn('保存汇总并下课', 'finish', 'danger')
          : ''),
    )
  }
  if (a === 'review') return copy(entry + 'learn/' + key(lesson))
  if (a === 'reportJSON') return backup('课堂汇总', currentReport)
  if (a === 'finish') return send('end')
  if (['door', 'qr', 'hide'].includes(a)) return send(a)
}
document.addEventListener('keydown', (e) => {
  if (
    role !== 'admin' ||
    !lesson ||
    tray.open ||
    composing ||
    e.isComposing ||
    e.altKey ||
    e.metaKey ||
    e.ctrlKey ||
    e.repeat ||
    e.target.matches('input,textarea,summary,select,[contenteditable]')
  )
    return
  const a =
    e.key === 'ArrowLeft'
      ? 'goto:' + (state.step - 1)
      : e.key === 'ArrowRight'
        ? 'goto:' + (state.step + 1)
        : e.key === ' ' && current()
          ? 'timer:toggle'
          : e.key === 'Escape' && state.overlay
            ? 'hide'
            : null
  if (a) {
    e.preventDefault()
    action(a).catch((e) => toast(e.message))
  }
})
