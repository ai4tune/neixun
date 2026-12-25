'use strict'
async function start() {
  if (role === 'admin' && !csrf) return login()
  if (role === 'learn') {
    lesson = (await api('learn', { key: token + '/' + version })).lesson
    return student()
  }
  if (role === 'preview') {
    channel = new BroadcastChannel(token)
    channel.onmessage = (e) => {
      if (e.data.ended) {
        app.textContent = '预览结束，请讲师重新打开展示窗'
        channel.close()
        return
      }
      if (e.data.state) {
        state = e.data.state
        lesson = e.data.slides
        projector()
      }
    }
    channel.postMessage('ready')
    setInterval(() => {
      if (acked) channel.postMessage({ rev: acked })
    }, 2500)
    return
  }
  if (role === 'student') return enter()
  await accept(await api('read'))
}
start().catch((e) => {
  if (e.status === 401 && role === 'admin') return login()
  app.textContent = e.message + ' · 请检查连接并刷新页面'
})
async function loop() {
  await poll()
  setTimeout(loop, document.hidden && role !== 'screen' ? 6500 : role === 'student' ? 2600 : 1600)
}
setTimeout(loop, 1500)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) poll()
})
