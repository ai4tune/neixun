export function check(ok, message = '请求格式错误', status = 400) {
  if (!ok) throw Object.assign(Error(message), { status })
}
export function line(value, n, path = '内容', optional = false) {
  if (value === undefined && optional) return ''
  check(
    typeof value === 'string' && value.length <= n && (optional || value.trim()),
    path + ' 应为' + (optional ? '' : '非空') + '文本，最多 ' + n + ' 字',
  )
  return value.trim()
}
const identifier = (x, path) => {
  check(
    typeof x === 'string' && !(x in Object.prototype) && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,47}$/.test(x),
    path + ' 需使用字母、数字或短横线，最多 48 位',
  )
  return x
}
function fields(obj, keys, path) {
  check(obj && typeof obj === 'object' && !Array.isArray(obj), path + ' 需要对象')
  for (const key of Object.keys(obj))
    check(keys.split(' ').includes(key), path + '.' + key + ' 暂不支持，请移除自定义字段或图片')
}
export function validate(c) {
  fields(c, 'schema id version title goal pages', '课程')
  check(c.schema === 'xingren.lesson/1', 'schema 应为 xingren.lesson/1')
  identifier(c.id, 'id')
  check(
    typeof c.version === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,23}$/.test(c.version),
    'version 需要字符串，如 1.0',
  )
  line(c.title, 48, 'title')
  line(c.goal, 300, 'goal')
  check(Array.isArray(c.pages) && c.pages.length && c.pages.length <= 80, 'pages 需要 1–80 页')
  const ids = new Set(),
    forms = new Map()
  for (const [i, p] of c.pages.entries()) {
    const at = '第 ' + (i + 1) + ' 页'
    fields(p, 'id section type minutes activityId screen teacher student', at)
    check(!ids.has(identifier(p.id, at + '.id')), at + '.id 重复')
    ids.add(p.id)
    line(p.section, 20, at + '.section')
    check(
      ['cover', 'knowledge', 'demo', 'practice', 'review', 'challenge', 'showcase', 'summary'].includes(p.type),
      at + '.type 无效',
    )
    check(Number.isInteger(p.minutes) && p.minutes > 0 && p.minutes <= 120, at + '.minutes 应为 1–120 的整数')
    fields(p.screen, 'title points', at + '.screen')
    fields(p.teacher, 'goal say stop next script', at + '.teacher')
    fields(p.student, 'task ai decide prompt hint check form', at + '.student')
    const slide = (text, n, path) => {
      line(text, n, path)
      check(!/[\r\n]/.test(text), path + ' 请去除换行或拆页')
    }
    slide(p.screen.title, 34, at + '.screen.title')
    check(Array.isArray(p.screen.points) && p.screen.points.length <= 3, at + '.screen.points 最多三条，请拆页')
    p.screen.points.forEach((x, j) => slide(x, 26, at + '.screen.points[' + j + ']'))
    for (const key of ['goal', 'say', 'stop', 'next', 'script'])
      line(p.teacher[key], key === 'script' ? 10000 : 600, at + '.teacher.' + key, key === 'script')
    for (const key of ['task', 'ai', 'decide', 'prompt', 'hint', 'check'])
      line(
        p.student[key],
        key === 'prompt' ? 10000 : key === 'check' ? 42 : 1500,
        at + '.student.' + key,
        !['task', 'check'].includes(key),
      )
    const f = p.student.form
    check(['none', 'text', 'skill', 'html'].includes(f), at + '.student.form 无效')
    if (f === 'none') check(p.activityId === undefined, at + '.activityId 无表单时请省略')
    else {
      const id = identifier(p.activityId, at + '.activityId')
      if (forms.has(id))
        check(['review', 'showcase'].includes(p.type) && forms.get(id) === f, at + '.activityId 重复或表单不匹配')
      else check(!['review', 'showcase'].includes(p.type), at + '.activityId 需先定义对应练习')
      forms.set(id, f)
    }
  }
  check(Buffer.byteLength(JSON.stringify(c)) <= 500000, '课程超过 500 KB')
  return c
}
export const key = (c) => c.id + '/' + c.version
export function study(c) {
  return {
    id: c.id,
    version: c.version,
    title: c.title,
    goal: c.goal,
    pages: c.pages.map(({ id, section, type, minutes, activityId, screen, student }) => ({
      id,
      section,
      type,
      minutes,
      activityId,
      screen,
      student,
    })),
  }
}
export function project(c) {
  return {
    title: c.title,
    pages: c.pages.map(({ section, type, screen, student }) => ({
      section,
      type,
      screen,
      check: student.form === 'none' ? '' : student.check,
    })),
  }
}
