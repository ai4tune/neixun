import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sqlite } from '../scripts/live.mjs'
import { postgres } from '../live/store.mjs'
import { room, random } from '../live/room.mjs'
import { handler } from '../live/http.mjs'
import { validate, key } from '../live/lesson.mjs'

const example = JSON.parse(readFileSync(new URL('../live/example.json', import.meta.url)))
const lesson = structuredClone(example)
lesson.pages.push({ ...lesson.pages[0], type: 'review', id: 'review' })
lesson.pages.push({ ...lesson.pages[0], id: 'next', activityId: 'second' })
lesson.pages[0].teacher.script = 'private-script'
const call = (store, a, admin = false) =>
  store(!['read', 'learn'].includes(a.op), (db) => room(db, { rid: random(), ...a }, admin))
test('课程逐页校验、关联与未知资源', () => {
  validate(example)
  validate(lesson)
  for (const [fields, regex] of [
    [{ id: 'try' }, /第 2 页.id/],
    [{ activityId: 'oops' }, /activityId/],
    [{ image: 'url' }, /image/],
    [{ minutes: -1 }, /minutes/],
  ]) {
    const bad = structuredClone(lesson)
    Object.assign(bad.pages[1], fields)
    assert.throws(() => validate(bad), regex)
  }
})
test('讲师 cookie 与独立会话校验、来源、缓存、尝试上限', async () => {
  const origin = 'http://127.0.0.1:8787',
    password = random()
  const api = handler({ origin, password, mode: '本机彩排', store: sqlite(':memory:') })
  async function post(body, cookie = '', from = origin) {
    const headers = { origin: from, host: new URL(origin).host, 'content-type': 'application/json', cookie }
    const result = {
      statusCode: 200,
      setHeader(k, v) {
        this[k] = v
      },
      end(data) {
        this.data = JSON.parse(data)
      },
    }
    await api({ method: 'POST', headers, body }, result)
    assert.equal(result['Cache-Control'], 'private, no-store')
    return result
  }
  const a = { op: 'open', lesson, role: 'admin', rid: random() }
  assert.equal((await post(a)).statusCode, 401)
  assert.equal((await post({ op: 'history', role: 'admin' })).statusCode, 401)
  assert.equal((await post(a, '', 'https://other.invalid')).statusCode, 403)
  const login = await post({ op: 'login', password })
  const cookie = login['Set-Cookie'].split(';')[0]
  assert.equal((await post(a, cookie)).statusCode, 401)
  assert.equal((await post({ ...a, csrf: login.data.csrf }, cookie)).statusCode, 200)
  const current = await post({ op: 'report', role: 'admin', csrf: login.data.csrf }, cookie)
  assert.equal(current.statusCode, 200)
  assert.equal(current.data.report.课程, lesson.title)
  const history = await post({ op: 'history', role: 'admin', csrf: login.data.csrf }, cookie)
  assert.equal(history.statusCode, 200)
  assert.deepEqual(history.data.history, [])
  for (let i = 0; i < 10; i++) assert.equal((await post({ op: 'login', password: 'bad' })).statusCode, 401)
  assert.equal((await post({ op: 'login', password })).statusCode, 429)
})
async function run(store, t) {
  let r
  const otherVersion = { ...example, version: '1.0-old' }
  await call(store, { op: 'import', lesson: otherVersion }, true)
  await assert.rejects(call(store, { op: 'deleteCourse', key: key(otherVersion) }), /无操作权限/)
  const teach = async (op, params = {}) => (r = await call(store, { op, rev: r?.rev, id: r?.id, ...params }, true))
  const { wall, code, id } = await teach('open', { lesson })
  assert.equal((await teach('open', { lesson })).id, id)
  await assert.rejects(teach('deleteCourse', { key: key(lesson) }), /正在授课/)
  const screen = (op = 'read', params = {}) => call(store, { op, role: 'screen', token: wall, ...params })
  const secrets = Array.from({ length: 33 }, random)
  const act = (i, op, params = {}) =>
    call(store, { role: 'student', token: code, secret: secrets[i], page: 'try', op, ...params })
  const times = []
  async function burst(op, data) {
    const start = performance.now()
    await Promise.all(
      secrets.slice(0, 32).map(async (_, i) => {
        await act(i, op, data(i))
        times.push(performance.now() - start)
      }),
    )
  }
  await burst('join', () => ({}))
  await teach('read')
  assert.equal(new Set(r.users.map((u) => u.name)).size, 32)
  await assert.rejects(act(32, 'join', { name: r.users[0].name }), /昵称/)
  await teach('door')
  await assert.rejects(act(32, 'join'), /停止/)
  await act(0, 'join')
  await teach('door')
  await teach('goto', { step: 0 })
  await assert.rejects(screen('goto', { step: 1 }))
  await assert.rejects(act(0, 'goto', { step: 1 }))
  await assert.rejects(teach('goto', { step: 1, rev: 1 }), /更新/)
  await burst('ask', (i) => ({ text: '问题' + i }))
  await burst('signal', () => ({ value: '等 AI' }))
  await burst('submit', (i) => ({ text: '结果-' + i + '!', activity: 'notice', consent: false, version: 0 }))
  times.sort((a, b) => a - b)
  t.diagnostic('32 并发 × 4 波，操作完成 p95 ' + times[121].toFixed(1) + ' ms，最大 ' + times.at(-1).toFixed(1) + ' ms')
  await teach('read')
  assert.equal(r.count, 32)
  assert.equal(r.submitted, 32)
  for (const u of r.users) {
    assert.equal(u.questions.length, 1)
    assert.equal(u.signals.try, '等 AI')
    assert.equal(u.work.notice.text, '结果-' + u.questions[0].text.slice(2) + '!')
  }
  const u = r.users.find((u) => u.questions[0].text === '问题0')
  await teach('answer', { uid: u.id, qid: u.questions[0].id, text: '已答' })
  assert.equal((await act(0, 'read')).mine.questions[0].answer, '已答')
  const ref = { uid: u.id, activity: 'notice', version: 1 }
  await assert.rejects(teach('show', ref), /许可/)
  for (const data of [await screen(), await act(1, 'read')]) {
    assert.doesNotMatch(JSON.stringify(data), /结果-0!|private-script|teacher|问题0/)
  }
  await teach('timer', { mode: 'toggle' })
  const left = r.left
  await teach('timer', { mode: 'plus' })
  assert.equal((await screen()).left, left + 60000)
  await teach('qr')
  const old = r.rev
  await teach('hide')
  await screen('ack', { rev: r.rev, step: 0 })
  await screen('ack', { rev: old, step: 0 })
  await teach('read')
  assert.equal(r.ack.rev, r.rev)
  await teach('goto', { step: 1 })
  const data = { activity: 'notice', version: 1, text: '<script>text</script>', consent: true, rid: random() }
  await act(0, 'submit', data)
  await act(0, 'submit', data)
  ref.version = 2
  await teach('verify', ref)
  await teach('show', ref)
  assert.equal((await screen()).overlay.text, data.text)
  await act(0, 'submit', { ...data, rid: random(), version: 2 })
  assert.equal((await screen()).overlay, null)
  assert.equal((await act(0, 'read')).mine.work.notice.ok, false)
  await teach('read')
  await teach('show', { ...ref, version: 3 })
  await act(0, 'withdraw', { activity: 'notice', version: 3 })
  assert.equal((await screen()).overlay, null)
  await teach('read')
  await teach('goto', { step: 2 })
  await act(0, 'submit', { ...data, version: 4, rid: random() })
  assert.equal((await screen()).submitted, 0)
  await assert.rejects(call(store, { op: 'learn', key: key(lesson) }))
  await call(store, { op: 'publish', lesson }, true)
  await teach('end')
  await teach('end')
  const records = (await teach('history')).history
  assert.equal(records.length, 1)
  assert.equal(records[0].id, id)
  assert.equal(records[0].course, key(lesson))
  assert.equal(records[0].report.加入昵称数, 32)
  assert.equal(records[0].report.提问数, 32)
  assert.equal(records[0].report.练习[0].已交, 32)
  assert.ok(records[0].ended >= records[0].start)
  assert.doesNotMatch(JSON.stringify(records), /问题0|结果-0!|private-script/)
  await assert.rejects(call(store, { op: 'history', role: 'student', token: code, secret: secrets[1] }))
  assert.equal((await screen()).ended, true)
  assert.equal((await screen('ack')).ended, true)
  assert.equal((await act(1, 'pulse')).review, key(lesson))
  assert.equal((await act(1, 'entry')).review, key(lesson))
  assert.equal((await act(1, 'read')).review, key(lesson))
  assert.doesNotMatch(
    JSON.stringify(await call(store, { op: 'learn', key: key(lesson) })),
    /teacher|private-script|结果-0!/,
  )
  await teach('open', { lesson: { ...example, id: 'new' } })
  assert.equal(r.count, 0)
  assert.notEqual(r.code, code)
  await assert.rejects(act(0, 'ask', { text: '旧场' }))
  await teach('end')
  assert.equal((await teach('history')).history.length, 2)
  await teach('deleteCourse', { key: key(lesson) })
  const retained = (await teach('history')).history
  assert.equal(retained.length, 2)
  assert.ok(retained.some((h) => h.id === id))
  assert.equal((await teach('library')).library.some((c) => key(c) === key(lesson)), false)
  await assert.rejects(teach('course', { key: key(lesson) }), /未找到课程/)
  await assert.rejects(call(store, { op: 'learn', key: key(lesson) }), /尚未发布/)
  await assert.rejects(teach('deleteCourse', { key: key(lesson) }), /未找到课程/)
  assert.equal((await teach('course', { key: key(otherVersion) })).lesson.version, '1.0-old')
  assert.equal((await teach('library')).library.some((c) => key(c) === key(otherVersion)), true)
}
test('历史保存失败时保留下课现场，修复后可重试', async () => {
  const store = sqlite(':memory:')
  const opened = await call(store, { op: 'open', lesson }, true)
  const failing = (write, fn) =>
    store(write, async (db) =>
      fn({
        ...db,
        put(k, v, expires) {
          if (k.startsWith('history/')) throw Error('历史保存失败')
          return db.put(k, v, expires)
        },
      }),
    )
  await assert.rejects(call(failing, { op: 'end', id: opened.id, rev: opened.rev }, true), /历史保存失败/)
  assert.equal((await call(store, { op: 'read' }, true)).id, opened.id)
  assert.deepEqual((await call(store, { op: 'history' }, true)).history, [])
  await call(store, { op: 'end', id: opened.id, rev: opened.rev }, true)
  assert.equal((await call(store, { op: 'history' }, true)).history.length, 1)
})
test('单场、32 人、延迟提交、授权、撤屏、续入、报告边界与换场', async (t) => run(sqlite(':memory:'), t))
if (process.env.XR_TEST_SOCKET)
  test('独立临时 PostgreSQL', async (t) => {
    const host = process.env.XR_TEST_SOCKET
    assert.match(host, /^\/private\/tmp\/xrpg\.[a-zA-Z0-9]+$/)
    const store = postgres({ host, port: 54919, database: 'postgres' })
    try {
      await store(true, (db) => db.clear(''))
      await run(store, t)
    } finally {
      await store.end()
    }
  })
