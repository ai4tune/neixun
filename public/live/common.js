'use strict'
const $ = (id) => document.getElementById(id)
const app = $('app'),
  tray = $('tray')
const [route, token, version] = location.hash.slice(1).split('/')
const role = window.offlineLesson
  ? 'learn'
  : { join: 'student', screen: 'screen', learn: 'learn', preview: 'preview' }[route] || 'admin'
const entry = location.origin + '/live/#'
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const key = (c) => c.id + '/' + c.version
const num = (n) => String(n).padStart(2, '0')
const types = {
  cover: '开场',
  knowledge: '讲解',
  demo: '演示',
  practice: '跟做练习',
  review: '回看',
  challenge: '自主挑战',
  showcase: '成果讲评',
  summary: '总结',
}
const brand =
  '<b class="brand row">' +
  (window.offlineLesson ? '' : '<img src="/assets/logo.svg" width="34" alt="">') +
  '杏仁课堂</b>'
const btn = (text, act, cls = '', disabled = false) =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  esc(act) +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  text +
  '</button>'
const tag = (text, cls = '') => '<span class="tag ' + cls + '">' + esc(text) + '</span>'
const wrap = (title, body) => '<article><h3>' + esc(title) + '</h3>' + body + '</article>'
const row = (l, r) => '<div class="between">' + l + r + '</div>'
function toast(msg) {
  const el = tray.open ? $('msg') : $('tip')
  el.textContent = msg
  clearTimeout(el.timer)
  el.timer = setTimeout(() => (el.textContent = ''), 4500)
}
function modal(title, body) {
  delete tray.dataset.works
  tray.innerHTML =
    row('<h2>' + esc(title) + '</h2>', btn('关闭 ×', 'close', 'plain')) + '<div id="msg" role="status"></div>' + body
  if (!tray.open) tray.showModal()
  tray.scrollTop = 0
}
async function copy(s) {
  try {
    await navigator.clipboard.writeText(s)
    toast('已复制')
  } catch {
    modal('请手动复制', '<textarea id="manual" readonly>' + esc(s) + '</textarea>')
    $('manual').select()
  }
}
function download(name, text, type = 'application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function backup(name, data) {
  download(name + '.json', JSON.stringify(data, null, 2))
}
let storageOK = true
function load(k, session = false) {
  try {
    return JSON.parse((session ? sessionStorage : localStorage).getItem('xingren/live/1/' + k))
  } catch {
    storageOK = false
    return null
  }
}
function save(k, v, session = false) {
  try {
    ;(session ? sessionStorage : localStorage).setItem('xingren/live/1/' + k, JSON.stringify(v))
  } catch {
    storageOK = false
    $('error').hidden = false
    $('error').textContent = '本机存储不可用，关闭页面前请导出备份'
  }
}
async function readFile(file) {
  if (file.size > 500000) throw Error('文件超过 500 KB')
  try {
    return JSON.parse(await file.text())
  } catch (e) {
    throw Error('JSON 格式错误 · ' + e.message.slice(-90))
  }
}
let state = {},
  lesson,
  offset = 0,
  csrf = role === 'admin' ? load('csrf', true) : null,
  secret,
  mode = '',
  failed,
  busy = false,
  serial = 0
const now = () => Date.now() + offset
const left = () => Math.max(0, Math.ceil((state.until ? state.until - now() : state.left || 0) / 1000))
function tick() {
  const n = left()
  for (const el of document.querySelectorAll('.clock')) {
    el.textContent = num(Math.floor(n / 60)) + ':' + num(n % 60)
    el.classList.toggle('timeup', !n)
  }
  if ($('connection')) $('connection').textContent = wallStatus()
}
async function api(op, data = {}) {
  const response = await fetch('/api/live', {
    method: 'POST',
    credentials: role === 'admin' ? 'same-origin' : 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, role, token, secret, csrf, ...data }),
    signal: AbortSignal.timeout(8500),
  })
  const result = await response.json()
  mode = result.mode
  if (!response.ok) throw Object.assign(Error(result.error || '服务暂不可用'), { status: response.status })
  offset = result.now - Date.now()
  return result
}
function network(bad) {
  const el = $('error')
  el.hidden = !bad && storageOK && !failed
  el.innerHTML =
    (bad ? '连接中断，正在重连。 ' : '') +
    (!storageOK ? '本机存储不可用，请导出备份。 ' : '') +
    (failed ? '未送达，草稿已保留。 ' + btn('重试', 'retry') : '')
  if ($('online')) $('online').textContent = bad ? '重连中' : '已连接'
}
function accept(data) {
  if (data.same) {
    if (role === 'admin') {
      state.ack = data.ack
      updatePresence()
    }
    tick()
    return
  }
  if (data.ended) {
    state = data
    failed = null
    network(false)
    document.body.className = ''
    tray.close()
    if (role === 'admin') return libraryHome()
    app.innerHTML =
      '<div class="narrow">' +
      brand +
      wrap(
        '本场已结束',
        data.review
          ? '<a class="action" href="#learn/' + esc(data.review) + '">复习本课</a>'
          : '新场次请重新扫码。' + (lesson && role === 'student' ? btn('导出本机记录', 'backup') : ''),
      ) +
      '</div>'
    return
  }
  if (data.lesson) lesson = data.lesson
  if (data.slides) lesson = data.slides
  state = data
  if (role === 'admin') studio()
  if (role === 'screen')
    return projector().catch(() => {
      network(true)
      state.etag = null
    })
  if (role === 'student') student()
  tick()
}
async function send(op, params = {}, rid = uid()) {
  if (busy) return
  busy = true
  serial++
  const data = { id: state.id, rev: state.rev, ...params, rid }
  try {
    const result = await api(op, data)
    if (op === 'join') {
      save('member/' + token, secret)
      joining = false
    }
    if (op === 'ask') record.question = ''
    if (op === 'submit') {
      record.sent[data.activity] = data.text
      persist()
    }
    failed = null
    network(false)
    tray.close()
    await accept(result)
    if (op === 'submit') toast('已提交给讲师')
    if (op === 'ask') {
      persist()
      toast('问题已送达')
    }
    if (op === 'signal') toast(data.value ? '反馈已送达' : '已取消反馈')
  } catch (e) {
    if (!e.status || e.status >= 500) {
      failed = [op, data, rid]
      network(true)
      toast('未送达，请重试')
      if (tray.open) $('msg').innerHTML = '未送达 ' + btn('重试', 'retry')
    } else {
      failed = null
      network(false)
      toast(e.message)
      if (e.status === 401 && role === 'admin') login()
      if (e.status === 409) setTimeout(poll, 0)
    }
  } finally {
    busy = false
  }
}
async function poll() {
  if (busy || !state.id || state.ended || state.preview || joining) return
  const ticket = ++serial
  let op = 'read'
  if (role === 'student' && Date.now() - lastPulse > 12000) op = 'pulse'
  if (role === 'screen' && acked === state.rev) op = 'ack'
  try {
    const result = await api(op, { etag: state.etag, has: state.id, step: state.step, rev: acked })
    if (ticket !== serial) return
    if (op === 'pulse') lastPulse = Date.now()
    network(false)
    await accept(result)
  } catch (e) {
    if (ticket !== serial) return
    if (e.status === 401 && role === 'admin') return login()
    network(true)
    if (role === 'screen' && state.overlay?.text) $('app').textContent = '连接中断，已暂停展示'
    state.etag = null
  }
}
let lastPulse = 0,
  acked,
  joining = false
async function action(a) {
  if (a === 'close') return tray.close()
  if (a === 'retry' && failed) return send(...failed)
  if (role === 'admin') return teacherAction(a)
  if (role === 'screen' || role === 'preview') return document.documentElement.requestFullscreen?.()
  return studentAction(a)
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]')
  if (b && !b.disabled) action(b.dataset.act).catch((e) => toast(e.message))
})
window.addEventListener('hashchange', () => location.reload())
setInterval(tick, 350)
