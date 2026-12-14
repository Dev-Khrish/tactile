const mjpegClients = new Set()
const BOUNDARY = 'tactilecam'

const camState = {
  active: false,
  width: 0,
  height: 0,
  facing: 'environment',
  fps: 0,
  framesCount: 0,
  lastFrameAt: 0,
  latestJpeg: null,
}

let fpsWindowStart = 0
let fpsWindowCount = 0

function writeMjpegFrame(res, jpeg) {
  const header = `--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`
  res.write(header)
  res.write(jpeg)
  res.write('\r\n')
}

export function getCamStatus() {
  const now = Date.now()
  const stale = camState.active && camState.lastFrameAt > 0 && now - camState.lastFrameAt > 4000
  if (stale) {
    camState.active = false
    camState.fps = 0
  }
  return {
    ok: true,
    active: camState.active,
    width: camState.width,
    height: camState.height,
    facing: camState.facing,
    fps: camState.fps,
    framesCount: camState.framesCount,
    lastFrameAt: camState.lastFrameAt,
    hasFrame: Boolean(camState.latestJpeg),
    mjpegUrl: '/api/cam/mjpeg',
    frameUrl: '/api/cam/frame.jpg',
  }
}

export function stopCam() {
  camState.active = false
  camState.fps = 0
  camState.latestJpeg = null
  fpsWindowStart = 0
  fpsWindowCount = 0
  return { ok: true, active: false }
}

export function ingestCamFrame(req, res) {
  const chunks = []
  let total = 0
  const MAX_BYTES = 4 * 1024 * 1024

  req.on('data', (chunk) => {
    total += chunk.length
    if (total <= MAX_BYTES) chunks.push(chunk)
  })
  req.on('end', () => {
    if (total === 0 || total > MAX_BYTES) {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
      return res.end(JSON.stringify({ ok: false, error: 'Invalid frame size' }))
    }
    const raw = Buffer.concat(chunks)
    let jpeg = raw
    const ct = String(req.headers['content-type'] || '')
    if (ct.includes('application/json')) {
      try {
        const parsed = JSON.parse(raw.toString('utf8'))
        const b64 = String(parsed.image || '').replace(/^data:image\/\w+;base64,/, '')
        jpeg = Buffer.from(b64, 'base64')
        if (parsed.width) camState.width = Number(parsed.width) || camState.width
        if (parsed.height) camState.height = Number(parsed.height) || camState.height
        if (parsed.facing) camState.facing = String(parsed.facing)
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
        return res.end(JSON.stringify({ ok: false, error: 'Bad JSON frame' }))
      }
    } else {
      const w = Number(req.headers['x-cam-width'] || 0)
      const h = Number(req.headers['x-cam-height'] || 0)
      const facing = String(req.headers['x-cam-facing'] || '')
      if (w > 0) camState.width = w
      if (h > 0) camState.height = h
      if (facing) camState.facing = facing
    }

    const now = Date.now()
    camState.active = true
    camState.lastFrameAt = now
    camState.framesCount += 1
    camState.latestJpeg = jpeg

    if (!fpsWindowStart) fpsWindowStart = now
    fpsWindowCount += 1
    const elapsed = now - fpsWindowStart
    if (elapsed >= 1000) {
      camState.fps = Math.round((fpsWindowCount * 1000) / elapsed)
      fpsWindowStart = now
      fpsWindowCount = 0
    }

    for (const client of mjpegClients) {
      try {
        writeMjpegFrame(client, jpeg)
      } catch {
        mjpegClients.delete(client)
      }
    }

    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
    res.end(JSON.stringify({ ok: true, fps: camState.fps }))
  })
}

export function serveCamJpeg(res) {
  if (!camState.latestJpeg) {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' })
    return res.end()
  }
  res.writeHead(200, {
    'Content-Type': 'image/jpeg',
    'Content-Length': camState.latestJpeg.length,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  })
  res.end(camState.latestJpeg)
}

export function subscribeCamMjpeg(req, res) {
  res.writeHead(200, {
    'Content-Type': `multipart/x-mixed-replace; boundary=${BOUNDARY}`,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  })
  mjpegClients.add(res)
  if (camState.latestJpeg) {
    try {
      writeMjpegFrame(res, camState.latestJpeg)
    } catch {}
  }
  req.on('close', () => {
    mjpegClients.delete(res)
  })
}
