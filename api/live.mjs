import { handler } from '../live/http.mjs'
import { postgres } from '../live/store.mjs'

const { CLASS_DATABASE_URL: url, CLASS_ORIGIN: origin, CLASS_PASSWORD: password, VERCEL_ENV } = process.env
const store = url && !url.includes('?') ? postgres({ connectionString: url, ssl: { rejectUnauthorized: true } }) : null
export default handler({ store, password, origin, mode: VERCEL_ENV === 'production' ? '正式课堂' : '云端预览' })
