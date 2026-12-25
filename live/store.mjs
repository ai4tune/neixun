import { Pool } from 'pg'

// Only mutations need the single-room lock. Reads use a consistent snapshot.
export function postgres(options) {
  const pool = new Pool({ ...options, max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 })
  async function run(write, fn) {
    const c = await pool.connect()
    const query = async (sql, args = []) => (await c.query(sql, args)).rows
    try {
      await query(write ? 'begin' : 'begin isolation level repeatable read read only')
      if (write) await query('select pg_advisory_xact_lock(262612)')
      const data = await fn({
        async get(k) {
          return (
            await query('select v from classroom.state where k=$1 and (expires is null or expires>$2)', [k, Date.now()])
          )[0]?.v
        },
        put: (k, v, expires = null) =>
          query(
            'insert into classroom.state values ($1,$2,$3) on conflict(k) do update set v=excluded.v,expires=excluded.expires',
            [k, JSON.stringify(v), expires],
          ),
        async list(prefix) {
          return (
            await query(
              'select v from classroom.state where k like $1 and (expires is null or expires>$2) order by k',
              [prefix + '%', Date.now()],
            )
          ).map((x) => x.v)
        },
        remove: (k) => query('delete from classroom.state where k=$1', [k]),
        clear: (prefix) => query('delete from classroom.state where k like $1', [prefix + '%']),
        clean: () => query('delete from classroom.state where expires<=$1', [Date.now()]),
      })
      await query('commit')
      return data
    } catch (e) {
      await query('rollback')
      throw e
    } finally {
      c.release()
    }
  }
  return Object.assign(run, { end: () => pool.end() })
}
