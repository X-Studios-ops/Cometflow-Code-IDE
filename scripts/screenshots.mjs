/* eslint-disable no-undef */
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'
import { inflateSync } from 'node:zlib'

const root = resolve(process.cwd())
const outDir = join(root, 'docs', 'screenshots')
mkdirSync(outDir, { recursive: true })

const mockBridge = readFileSync(join(root, 'scripts', 'mock-bridge.js'), 'utf8')

function decodePng(buffer) {
  let offset = 8
  let width = 0, height = 0, bitDepth = 0, colorType = 0
  const idat = []
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset)
    const type = buffer.toString('ascii', offset + 4, offset + 8)
    const data = buffer.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(idat))
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0
  if (channels === 0 || bitDepth !== 8) throw new Error('Unsupported PNG format')
  const stride = width * channels
  const pixels = Buffer.alloc(width * height * channels)
  let rawPos = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[rawPos++]
    for (let x = 0; x < stride; x++) {
      let val = raw[rawPos++]
      if (filter === 1 && x >= channels) val = (val + pixels[y * stride + x - channels]) & 0xff
      else if (filter === 2 && y > 0) val = (val + pixels[(y - 1) * stride + x]) & 0xff
      else if (filter === 3) {
        const left = x >= channels ? pixels[y * stride + x - channels] : 0
        const up = y > 0 ? pixels[(y - 1) * stride + x] : 0
        val = (val + Math.floor((left + up) / 2)) & 0xff
      } else if (filter === 4) {
        const left = x >= channels ? pixels[y * stride + x - channels] : 0
        const up = y > 0 ? pixels[(y - 1) * stride + x] : 0
        const upLeft = (x >= channels && y > 0) ? pixels[(y - 1) * stride + x - channels] : 0
        const p = left + up - upLeft
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft)
        let pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
        val = (val + pred) & 0xff
      }
      pixels[y * stride + x] = val
    }
  }
  return { width, height, channels, pixels }
}

function blankCheck(buffer) {
  const { width, height, channels, pixels } = decodePng(buffer)
  const counts = new Map()
  for (let i = 0; i < pixels.length; i += channels) {
    const key = pixels[i] + ',' + pixels[i + 1] + ',' + pixels[i + 2]
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  let maxCount = 0
  for (const count of counts.values()) if (count > maxCount) maxCount = count
  const total = width * height
  const nonBg = total - maxCount
  const share = nonBg / total
  const distinct = counts.size
  if (share < 0.02) throw new Error('Screenshot is blank: non-background share ' + share.toFixed(4))
  if (distinct < 50) throw new Error('Screenshot has too few colours: ' + distinct)
  return { distinct, share }
}

const rendererDir = join(root, 'out', 'renderer')
const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
  const filePath = join(rendererDir, urlPath === '/' ? 'index.html' : urlPath)
  if (!filePath.startsWith(rendererDir)) { res.statusCode = 403; res.end('forbidden'); return }
  try {
    const data = readFileSync(filePath)
    const ext = extname(filePath).toLowerCase()
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.map': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json' }
    res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
    res.end(data)
  } catch {
    res.statusCode = 404
    res.end('not found')
  }
})
await new Promise((resolveListen) => server.listen(4173, '127.0.0.1', resolveListen))

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

const buffers = []

async function shoot(name, fn, theme, landmarks) {
  const page = await context.newPage()
  const consoleMessages = []
  page.on('console', (msg) => consoleMessages.push('[' + msg.type() + '] ' + msg.text()))
  page.on('pageerror', (err) => consoleMessages.push('[pageerror] ' + err.message))
  await page.addInitScript(mockBridge)
  await page.goto('http://127.0.0.1:4173/index.html')
  await page.waitForSelector('#root', { timeout: 10000 })
  await page.waitForTimeout(1500)

  const errors = consoleMessages.filter(((a)) => a.matches/^[error]|^[apageerror]]/))
  if (errors.length) throw new Error('Console errors for ' + name + ': ' + errors.join(' | '))

  const rootCount = await page.evaluate(() => document.getElementById('root'&6†–ÆDVÆVÖVçD6÷VçBóò¢–b‡&ö÷D6÷VçBÓÓÒ’F‡&÷ræWrW'&÷"‚u&ö÷B—2V×G’f÷"r²æÖR ¢–b‡F†VÖRÓÓÒvÆ–v‡Br’°¢v—BvRæWfÇVFR‚‚’Óâ°¢Fö7VÖVçBæFö7VÖVçDVÆVÖVçBæFF6WBæF†VÖRÒvÆ–v‡Bp¢Fö7VÖVçBæFö7VÖVçDVÆVÖVçBæ6Æ74Æ—7Bç&VÖ÷fR‚v×F†VÖRÒÖF&²r¢Ò¢v—BvRçv—Df÷%F–ÖV÷WBƒ3¢Ð ¢–b†fâ’v—Bfâ‡vR ¢f÷"†6öç7B6VÆV7F÷"öb†ÆæFÖ&·2ÇÂµÒ’’°¢v—BvRçv—Df÷%6VÆV7F÷"‡6VÆV7F÷"Â²F–ÖV÷WC¢Ò¢Ð¢v—BvRçv—Df÷%F–ÖV÷WBƒƒ ¢6öç7B'VffW"Òv—BvRç67&VVç6†÷B‡²Fƒ¢¦ö–â†÷WDF—"ÂæÖR’ÂG—S¢wærrÒ¢6öç7B–æfòÒ&Ææ´6†V6²†'VffW"¢6öç6öÆRæÆör‚ww&÷FRrÂæÖRÂvF—7F–æ7CÒrÂ–æfòæF—7F–æ7BÂvæöä&u6†&SÒrÂ–æfòç6†&RçFôf—†VBƒB’¢'VffW'2çW6‚‡²æÖRÂ'VffW"Ò¢v—BvRæ6Æ÷6R‚§Ð ¢òòâvVÆ6öÖRÖV×G’çær†Æ–v‡BF†VÖR¦v—B6†ö÷B‚wvVÆ6öÖRÖV×G’çærrÂçVÆÂÂvÆ–v‡BrÂ²ræV×G’×7FFRuÒ ¢òò"âVF—F÷"×&ö&ÆV×2çær†F&²F†VÖR¦v—B6†ö÷B‚vVF—F÷"×&ö&ÆV×2çærrÂ7–æ2‡vR’Óâ°¢v—BvRæÆö6F÷"‚v'WGFöârÂ²†5FW‡C¢t6öFRrÒ’æ6Æ–6²‚¢6öç7B÷VäföÆFW"ÒvRæÆö6F÷"‚v'WGFöârÂ²†5FW‡C¢t÷VâföÆFW"rÒ¢v—BvRçv—Df÷%6VÆV7F÷"‚v'WGFöã¦†2×FW‡B‚$÷VâföÆFW""’rÂ²F–ÖV÷WC¢Ò¢–b†v—B÷VäföÆFW"æ6÷VçB‚’’v—B÷VäföÆFW"æf—'7B‚’æ6Æ–6²‚¢v—BvRçv—Df÷%6VÆV7F÷"‚wFW‡CÖ–æFW‚çG2rÂ²F–ÖV÷WC¢Ò¢6öç7Bf–ÆTVçG'’ÒvRævWD'•FW‡B‚v–æFW‚çG2rÂ²W†7C¢fÇ6RÒ¢–b†v—Bf–ÆTVçG'’æ6÷VçB‚’’v—Bf–ÆTVçG'’æf—'7B‚’æ6Æ–6²‚¢v—BvRçv—Df÷%F–ÖV÷WBƒc¢v—BvRæ¶W–&ö&Bç&W72‚t6öçG&öÂµ6†–gBµr¢v—BvRçv—Df÷%6VÆV7F÷"‚rçV–6²×–6²rÂ²F–ÖV÷WC¢Ò¢v—BvRæ¶W–&ö&BçG—R‚uFövvÆR&ö&ÆV×2æVÂr¢v—BvRçv—Df÷%F–ÖV÷WBƒ3¢v—BvRæ¶W–&ö&Bç&W72‚tVçFW"r¢v—BvRçv—Df÷%6VÆV7F÷"‚rç&ö&ÆV×2rÂ²F–ÖV÷WC¢Ò¢v—BvRæÖ÷W6RæÖ÷fRƒs#ÂC#¢v—BvRçv—Df÷%F–ÖV÷WBƒc§ÒÂvF&²rÂ²rç&ö&ÆV×2uÒ ¢òò2â6öÖÖæB×ÆWGFRçær†F&²F†VÖR¦v—B6†ö÷B‚v6öÖÖæB×ÆWGFRçærrÂ7–æ2‡vR’Óâ°¢v—BvRæÆö6F÷"‚v'WGFöârÂ²†5FW‡C¢t6öFRrÒ’æ6Æ–6²‚¢v—BvRçv—Df÷%6VÆV7F÷"‚v'WGFöã¦†2×FW‡B‚$÷VâföÆFW""’rÂ²F–ÖV÷WC¢Ò¢6öç7B÷VäföÆFW"ÒvRæÆö6F÷"‚v'WGFöârÂ²†5FW‡C¢t÷VâföÆFW"rÒ¢–b†v—B÷VäföÆFW"æ6÷VçB‚’’v—B÷VäföÆFW"æf—'7B‚’æ6Æ–6²‚¢v—BvRçv—Df÷%6VÆV7F÷"‚wFW‡CÖ–æFW‚çG2rÂ²F–ÖV÷WC¢Ò¢v—BvRæ¶W–&ö&Bç&W72‚t6öçG&öÂµ6†–gBµr¢v—BvRçv—Df÷%6VÆV7F÷"‚rçV–6²×–6²rÂ²F–ÖV÷WC¢Ò¢v—BvRæ¶W–&ö&BçG—R‚t÷Vâf–ÆRr¢v—BvRçv—Df÷%F–ÖV÷WBƒ3§ÒÂvF&²rÂ²rçV–6²×–6²uÒ ¢òòBâvVçB×æVÂçær†F&²F†VÖR¦v—B6†ö÷B‚vvVçB×æVÂçærrÂ7–æ2‡vR’Óâ°¢v—BvRæÆö6F÷"‚v'WGFöârÂ²†5FW‡C¢tvVçBrÒ’æ6Æ–6²‚¢v—BvRçv—Df÷%6VÆV7F÷"‚rævVçB×æVÂrÂ²F–ÖV÷WC¢Ò§ÒÂvF&²rÂ²rævVçB×æVÂuÒ ¢òòRâ6÷W&6RÖ6öçG&öÂçær†F&²F†VÖR¦v—B6†ö÷B‚w6÷W&6RÖ6öçG&öÂçærrÂ7–æ2‡vR’Óâ°¢v—BvRæÆö6F÷"‚v'WGFöârÂ²†5FW‡C¢u6÷W&6RrÒ’æ6Æ–6²‚¢v—BvRçv—Df÷%6VÆV7F÷"‚ræv—B×6V7F–öârÂ²F–ÖV÷WC¢Ò§ÒÂvF&²rÂ²ræv—B×6V7F–öâuÒ ¢òòbâ6WGF–æw2ÖÖöFVÇ2çær†Æ–v‡BF†VÖR¦v—B6†ö÷B‚w6WGF–æw2ÖÖöFVÇ2çærrÂ7–æ2‡vR’Óâ°¢v—BvRæÆö6F÷"‚v'WGFöârÂ²†5FW‡C¢tÖöFVÇ2rÒ’æ6Æ–6²‚¢v—BvRçv—Df÷%6VÆV7F÷"‚ræÖöFVÇ2×f–WrrÂ²F–ÖV÷WC¢Ò§ÒÂvÆ–v‡BrÂ²ræÖöFVÇ2×f–WruÒ ¢òòF—7F–æ7FæW726†V6°¦6öç7BVæ—VRÒæWr6WB†'VffW'2æÖ‚†"’Óâ"æ'VffW"æÆVæwF‚²s¢r²"æ'VffW"çFõ7G&–ær‚v†W‚r’ç6Æ–6RƒÂ3"’’¦–b‡Væ—VRç6—¦RÓÒ'VffW'2æÆVæwF‚’F‡&÷ræWrW'&÷"‚u67&VVç6†÷G2&Ræ÷BF—7F–æ7Br ¦v—B'&÷w6W"æ6Æ÷6R‚§6W'fW"æ6Æ÷6R‚ ¦6öç6öÆRæÆör‚tÆÂ67&VVç6†÷G2w&—GFVââr