import { isDeepStrictEqual } from 'node:util'
import { randomBytes, createHash } from 'node:crypto'
import { check, line, validate, study, project, key } from './lesson.mjs'

export const random = () => randomBytes(18).toString('base64url')
export const hash = (x) => createHash('sha256').update(x).digest('hex')
const valid = (x) => typeof x === 'string' && /^[a-zA-Z0-9_-]{20,64}$/.test(x)
const day = 86400000
export const summary = (c) => ({
  id: c.id,
  title: c.title,
  version: c.version,
  goal: c.goal,
  count: c.pages.length,
  minutes: c.pages.reduce((n, p) => n + p.minutes, 0),
})
export function classroomReport(lesson, r, users, now) {
  return {
    课程: lesson.title,
    版本: lesson.version,
    场次: r.id.slice(-5),
    导出时间: new Date(now).toISOString(),
    加入昵称数: users.length,
    近30秒在线: users.filter((u) => now - u.last <= 30000).length,
    口径: '每项按学员去重，自报、已交和讲师核验分别统计，不相加。核验只针对当前版本。',
    提问数: users.reduce((n, u) => n + u.questions.length, 0),
    练习: lesson.pages
      .filter((p, i) => p.activityId && lesson.pages.findIndex((q) => q.activityId === p.activityId) === i)
      .map((p) => {
        const k = p.activityId
        return {
          任务: p.screen.title,
          自报完成: users.filter((u) =>
            lesson.pages.some((q) => q.activityId === k && u.signals[q.id] === '我做完了'),
          ).length,
          已交: users.filter((u) => u.work[k]).length,
          已核验: users.filter((u) => u.work[k]?.ok).length,
        }
      }),
  }
}
const conflict = (ok, msg = '课堂已更新，请核对后重试') => check(ok, msg, 409)
const allow = (ok) => check(ok, '无操作权限', 403)
const missing = '本场已结束，请重新入场'

export async function room(db, a, admin) {
  const { op } = a
  const now = Date.now()
  if (op === 'learn') {
    const lesson = await db.get('study/' + line(a.key, 80))
    check(lesson, '该版本尚未发布', 404)
    return { lesson }
  }
  if (admin) {
    if (op === 'library') return { library: await db.list('index/') }
    if (op === 'history') return { history: (await db.list('history/')).reverse() }
    if (op === 'deleteCourse') {
      const k = line(a.key, 80)
      check(await db.get('course/' + k), '未找到课程', 404)
      const active = await db.get('room')
      conflict(active?.key !== k, '该课程正在授课，下课后才能删除')
      for (const prefix of ['course/', 'index/', 'study/', 'published/']) await db.remove(prefix + k)
      return { deleted: k }
    }
    if (op === 'course') {
      const lesson = await db.get('course/' + line(a.key, 80))
      check(lesson, '未找到课程')
      return { lesson }
    }
    if (['check', 'import', 'open', 'publish'].includes(op)) {
      const lesson = validate(a.lesson),
        k = key(lesson)
      if (op === 'check') return { lesson }
      const old = await db.get('course/' + k)
      conflict(!old || isDeepStrictEqual(old, lesson), '这个版本已有其他内容，请修改 version 后再导入')
      if (!old) {
        await db.put('course/' + k, lesson)
        await db.put('index/' + k, summary(lesson))
      }
      if (op === 'import') return { lesson }
      if (op === 'publish') {
        await db.put('study/' + k, study(lesson))
        await db.put('published/' + k, true)
        return { published: k }
      }
      if (!(await db.get('room'))) {
        check(valid(a.rid))
        if (await db.get('started/' + a.rid)) return { ended: true }
        await db.clean()
        await db.clear('temp/')
        await db.put('started/' + a.rid, true, now + day)
        await db.put(
          'room',
          {
            id: random(),
            code: random(),
            wall: random(),
            key: k,
            start: now,
            rev: 1,
            count: 0,
            totals: {},
            feed: 0,
            step: -1,
            until: 0,
            left: 0,
            overlay: null,
            closed: false,
            requests: [],
            visited: [],
          },
          now + day,
        )
        await db.put('temp/project', project(lesson), now + day)
        await db.put('temp/student', study(lesson), now + day)
      }
    }
  }
  const r = await db.get('room')
  const screen = a.role === 'screen',
    student = a.role === 'student'
  if (!admin && !student && !screen) allow(false)
  if (!r || (!admin && (screen ? a.token !== r.wall : a.token !== r.code))) {
    if (!admin && !['read', 'entry', 'pulse', 'ack'].includes(op)) check(false, missing, 410)
    return { ended: true, review: student && valid(a.token) ? await db.get('ended/' + hash(a.token)) : undefined }
  }
  const expires = r.start + day
  const save = () => db.put('room', r, expires)
  const base = () => ({ id: r.id, step: r.step, until: r.until, left: r.left, rev: r.rev, start: r.start })
  const people = () => db.list('temp/user/')
  if (admin && op === 'report')
    return { report: classroomReport(await db.get('course/' + r.key), r, await people(), now) }
  const memberKey = (id) => 'temp/user/' + id
  const putUser = (u) => db.put(memberKey(u.id), u, expires)
  const once = (owner) => {
    check(valid(a.rid))
    if (owner.requests.includes(a.rid)) return false
    owner.requests.push(a.rid)
    if (owner.requests.length > 500) owner.requests.shift()
    return true
  }
  if (student) {
    if (op === 'entry') return { title: (await db.get('temp/student')).title, closed: r.closed }
    check(valid(a.secret), '请重新入场', 401)
    const id = hash(a.secret)
    let u = await db.get(memberKey(id))
    if (op === 'join' && !u) {
      check(!r.closed, '已停止新学员入场')
      const names = new Set((await people()).map((x) => x.name))
      check(names.size < 80, '本场已满')
      let name = line(a.name, 18, '昵称', true)
      if (!name)
        for (let i = 0; i < 80; i++) {
          name =
            ['蜜桃', '青苹果', '蓝莓', '柠檬', '橙子', '葡萄', '草莓', '樱桃'][i % 8] +
            ['海豚', '白鹿', '松鼠', '小猫', '水獭', '海豹', '熊猫', '蓝鲸', '企鹅', '兔子'][Math.floor(i / 8)]
          if (!names.has(name)) break
        }
      check(!names.has(name), '昵称已有人使用，请换一个或留空自动分配')
      r.count++
      u = { id, name, work: {}, signals: {}, questions: [], requests: [], last: 0, v: 0 }
    }
    allow(u)
    if (!['read', 'join', 'pulse'].includes(op) && once(u)) {
      check(now - (u.window || 0) > 10000 || u.hits < 24, '操作太快，请稍后再试', 429)
      if (!u.window || now - u.window > 10000) {
        u.window = now
        u.hits = 0
      }
      u.hits++
      const lesson = await db.get('temp/student')
      const p = lesson.pages.find((p) => p.id === a.page)
      check(p && r.visited.includes(p.id), '请先跟随讲师进入该页')
      if (op === 'signal') {
        const choices =
          p.student.form === 'none' ? ['听懂了', '慢一点', '举手'] : ['操作中', '等 AI', '卡住了', '我做完了']
        check([...choices, ''].includes(a.value))
        u.signals[p.id] = a.value
      } else if (op === 'ask') {
        check(u.questions.length < 50, '提问已达上限')
        u.questions.push({ id: random(), page: p.id, text: line(a.text, 400, '问题'), done: false })
      } else if (op === 'submit' || op === 'withdraw') {
        const k = p.activityId
        check(k && k === a.activity)
        const old = u.work[k]
        conflict((old?.v || 0) === a.version, '摘要已变化，请核对版本后再试')
        if (op === 'withdraw') {
          check(old)
          old.consent = false
          old.v++
          old.ok = false
        } else {
          check(typeof a.consent === 'boolean')
          if (!old) r.totals[k] = (r.totals[k] || 0) + 1
          u.work[k] = {
            text: line(a.text, 1200, '摘要'),
            consent: a.consent,
            v: a.version + 1,
            ok: false,
            time: now,
            page: p.id,
          }
        }
        if (r.overlay?.id === id && r.overlay.activity === k) {
          r.overlay = null
          r.rev++
        }
      } else allow(false)
      u.v++
    }
    if (op !== 'read') {
      u.last = now
      await putUser(u)
      r.feed++
      await save()
    }
    const etag = r.rev + '-' + u.v
    if (['read', 'pulse'].includes(op) && a.etag === etag) return { same: true }
    return {
      ...base(),
      etag,
      visited: r.visited,
      lesson: a.has === r.id ? undefined : await db.get('temp/student'),
      mine: { name: u.name, signals: u.signals, questions: u.questions, work: u.work },
    }
  }
  if (screen) {
    allow(op === 'read' || op === 'ack')
    if (op === 'ack' && a.rev === r.rev && a.step === r.step)
      await db.put('temp/ack', { rev: r.rev, step: r.step, time: now }, expires)
  }
  let lesson
  if (admin && !['read', 'open'].includes(op) && once(r)) {
    conflict(a.id === r.id && a.rev === r.rev)
    lesson = await db.get('course/' + r.key)
    if (op === 'end') {
      const record = {
        id: r.id,
        course: r.key,
        start: r.start,
        ended: now,
        report: classroomReport(lesson, r, await people(), now),
      }
      await db.put('history/' + r.start + '-' + r.id, record)
      await db.clear('temp/')
      await db.clear('room')
      if (await db.get('study/' + r.key)) await db.put('ended/' + hash(r.code), r.key, now + day * 7)
      return { ended: true }
    }
    if (op === 'goto') {
      check(Number.isInteger(a.step) && a.step >= -1 && a.step < lesson.pages.length)
      r.step = a.step
      r.overlay = null
      const p = lesson.pages[r.step]
      if (p && !r.visited.includes(p.id)) r.visited.push(p.id)
      r.activity = p?.activityId || r.activity
      r.left = 0
      r.until = p ? now + p.minutes * 60000 : 0
    } else if (op === 'timer') {
      const p = lesson.pages[r.step]
      check(p && ['reset', 'toggle', 'plus'].includes(a.mode))
      const left = r.until ? Math.max(0, r.until - now) : r.left
      if (a.mode === 'reset') {
        r.until = 0
        r.left = p.minutes * 60000
      }
      if (a.mode === 'toggle') {
        if (r.until) {
          r.left = left
          r.until = 0
        } else r.until = now + (left || p.minutes * 60000)
      }
      if (a.mode === 'plus') {
        if (r.until) r.until = Math.max(now, r.until) + 60000
        else r.left += 60000
      }
    } else if (op === 'door') {
      r.closed = !r.closed
      if (r.closed) r.overlay = null
    } else if (op === 'qr') {
      check(!r.closed, '请先开放入场')
      r.overlay = { qr: true }
    } else if (op === 'hide') r.overlay = null
    else if (['show', 'verify', 'answer'].includes(op)) {
      check(valid(a.uid))
      const u = await db.get(memberKey(a.uid))
      check(u)
      if (op === 'answer') {
        const q = u.questions.find((q) => q.id === a.qid)
        check(q && !q.done)
        q.answer = line(a.text, 400, '答复', true)
        q.done = true
      } else {
        check(Object.hasOwn(u.work, a.activity))
        const w = u.work[a.activity]
        conflict(w && w.v === a.version, '作品已修改，请重新查看')
        if (op === 'verify') w.ok = !w.ok
        else {
          check(w.consent, '未获匿名展示许可')
          const lines = w.text.split('\n')
          check(
            lines.reduce((n, s) => n + Math.max(1, Math.ceil(s.length / 29)), 0) <= 7,
            '内容太长，请学员精简摘要后再展示',
          )
          r.overlay = { id: u.id, activity: a.activity, text: w.text }
        }
      }
      u.v++
      await putUser(u)
    } else allow(false)
    r.rev++
    await save()
  }
  const count = r.count
  const submitted = r.totals[r.activity] || 0
  const etag = [r.id, r.rev, screen ? count + '-' + submitted : r.feed].join('-')
  const ack = admin ? await db.get('temp/ack') : undefined
  if (a.etag === etag && (screen || op === 'read')) return { same: true, ack }
  const board = {
    ...base(),
    count,
    submitted,
    closed: r.closed,
    overlay: r.overlay?.qr ? { qr: true } : r.overlay ? { text: r.overlay.text } : null,
    code: r.closed ? undefined : r.code,
    etag,
  }
  if (screen) return { ...board, slides: a.has === r.id ? undefined : await db.get('temp/project') }
  const users = await people()
  return {
    ...board,
    activity: r.activity,
    code: r.code,
    wall: r.wall,
    ack,
    lesson: a.has === r.id ? undefined : lesson || (await db.get('course/' + r.key)),
    published: !!(await db.get('published/' + r.key)),
    users: users.map(({ id, name, last, work, questions, signals }) => ({ id, name, last, work, questions, signals })),
  }
}
