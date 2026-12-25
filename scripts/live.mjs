import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { handler } from '../live/http.mjs'
import { fileURLToPath } from 'node:url'
import { random, summary } from '../live/room.mjs'
import { validate, key } from '../live/lesson.mjs'

export function sqlite(file) {
  const db = new DatabaseSync(file)
  db.exec('create table if not exists state(k text primary key,v text,expires integer)')
  const api = {
    get(k) {
      const row = db.prepare('select v from state where k=? and (expires is null or expires>?)').get(k, Date.now())
      return row && JSON.parse(row.v)
    },
    put(k, v, time = null) {
      db.prepare('insert or replace into state values(?,?,?)').run(k, JSON.stringify(v), time)
    },
    list(prefix) {
      return db
        .prepare('select v from state where instr(k,?)=1 and (expires is null or expires>?) order by k')
        .all(prefix, Date.now())
        .map((x) => JSON.parse(x.v))
    },
    remove(k) {
      db.prepare('delete from state where k=?').run(k)
    },
    clear(prefix) {
      db.prepare('delete from state where instr(k,?)=1').run(prefix)
    },
    clean() {
      db.prepare('delete from state where expires<=?').run(Date.now())
    },
  }
  let queue = Promise.resolve()
  return (_, fn) => {
    const result = queue.then(async () => {
      db.exec('begin')
      try {
        const value = await fn(api)
        db.exec('commit')
        return value
      } catch (e) {
        db.exec('rollback')
        throw e
      }
    })
    queue = result.catch(() => {})
    return result
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787),
    origin = 'http://127.0.0.1:' + port
  mkdirSync('.live', { recursive: true, mode: 0o700 })
  const file = '.live/讲师口令.txt'
  if (!existsSync(file)) writeFileSync(file, random(), { mode: 0o600 })
  const password = readFileSync(file, 'utf8').trim()
  const store = sqlite('.live/class.db')
  await store(true, async (db) => {
    db.clean()
    for (const path of ['live/example.json', process.argv[2]].filter(Boolean)) {
      const lesson = validate(JSON.parse(readFileSync(path, 'utf8')))
      const k = key(lesson)
      if (!db.get('course/' + k)) {
        db.put('course/' + k, lesson)
        db.put('index/' + k, summary(lesson))
      }
    }
  })
  setInterval(() => store(true, (db) => db.clean()), 3600000).unref()
  const api = handler({ store, password, origin, mode: '本机彩排' })
  const rules = JSON.parse(readFileSync('vercel.json')).headers
  createServer((req, res) => {
    const path = req.url.split('?')[0]
    if (req.headers.host !== new URL(origin).host) {
      res.writeHead(403)
      return res.end()
    }
    if (path === '/api/live') return api(req, res)
    if (path === '/live') {
      res.writeHead(302, { Location: '/live/' })
      return res.end()
    }
    const target = resolve('public', '.' + path + (path.endsWith('/') ? 'index.html' : ''))
    const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[
      extname(target)
    ]
    if (mime && target.startsWith(resolve('public') + '/') && existsSync(target)) {
      for (const rule of [rules[0], rules[path.startsWith('/live/') ? 2 : 1]])
        for (const h of rule.headers) res.setHeader(h.key, h.value)
      res.setHeader('Content-Type', mime + '; charset=utf-8')
      return res.end(readFileSync(target))
    }
    res.writeHead(404)
    res.end()
  }).listen(port, '127.0.0.1', () => console.log(origin + '/live/#admin  口令见 ' + resolve(file)))
}
