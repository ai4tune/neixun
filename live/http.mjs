import { timingSafeEqual } from 'node:crypto'
import QR from 'qrcode-generator'
import { room, hash, random } from './room.mjs'
import { check } from './lesson.mjs'

export function handler({ store, password, origin, mode }) {
  const local = mode === '本机彩排'
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const reply = (data) => res.end(JSON.stringify({ ...data, now: Date.now(), mode }))
    try {
      check(
        store && password?.length >= 12 && origin && (local || origin.startsWith('https://')),
        '课堂尚未配置，请使用本机彩排',
        503,
      )
      check(
        req.method === 'POST' &&
          req.headers.origin === origin &&
          req.headers.host === new URL(origin).host &&
          req.headers['content-type'] === 'application/json',
        '请从课堂入口操作',
        403,
      )
      let a = req.body
      if (a === undefined) {
        let raw = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          raw += chunk
          check(raw.length <= 550000, '文件太大', 413)
        }
        try {
          a = JSON.parse(raw)
        } catch {
          check(false, 'JSON 格式错误')
        }
      }
      check(a && typeof a.op === 'string' && Buffer.byteLength(JSON.stringify(a)) <= 550000, '请检查请求大小')
      const { op, role } = a
      const cookie = req.headers.cookie?.match(/(?:^|; )xrclass=([\w-]{24})(?:;|$)/)?.[1]
      const session = 'auth/' + hash(cookie + ':' + a.csrf)
      if (op === 'login') {
        const result = await store(true, async (db) => {
          await db.clean()
          const bucket = 'attempts/' + Math.floor(Date.now() / 600000)
          const count = (await db.get(bucket)) || 0
          check(count < 10, '尝试过多，请十分钟后重试', 429)
          if (!timingSafeEqual(Buffer.from(hash(String(a.password))), Buffer.from(hash(password)))) {
            await db.put(bucket, count + 1, Date.now() + 600000)
            return null
          }
          const token = random(),
            csrf = random()
          await db.put('auth/' + hash(token + ':' + csrf), true, Date.now() + 43200000)
          res.setHeader(
            'Set-Cookie',
            'xrclass=' + token + '; HttpOnly; SameSite=Strict; Path=/api; Max-Age=43200' + (local ? '' : '; Secure'),
          )
          return { csrf }
        })
        check(result, '讲师口令有误', 401)
        return reply(result)
      }
      const write = !['read', 'entry', 'learn', 'course', 'library', 'history', 'report', 'check', 'image'].includes(op)
      const result = await store(write, async (db) => {
        const admin = role === 'admin'
        if (admin) check(cookie && a.csrf && (await db.get(session)), '请登录讲师台', 401)
        if (op === 'image') {
          const r = await db.get('room')
          check(r && !r.closed && (admin || (role === 'screen' && a.token === r.wall)), '入场已关闭', 403)
          const qr = QR(0, 'M')
          qr.addData(origin + '/live/#join/' + r.code)
          qr.make()
          return { image: qr.createDataURL(5, 20) }
        }
        return room(db, a, admin)
      })
      reply(result)
    } catch (e) {
      res.statusCode = e.status || 500
      reply({ error: e.status ? e.message : '服务暂时不可用，请重试' })
    }
  }
}
