// Renders the PNG icons from public/icon.svg.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const dir = join(import.meta.dirname, '..', 'public')
const svg = readFileSync(join(dir, 'icon.svg'), 'utf8')
const square = Buffer.from(svg.replace(' rx="112"', '').replace('v146a112 112 0 0 1-112 112H112A112 112 0 0 1 0 400z', 'v258H0z'))
const png = (src, size, name) => sharp(src, { density: 300 }).resize(size, size).png().toFile(join(dir, name))
await Promise.all([
  png(Buffer.from(svg), 192, 'icon-192.png'),
  png(Buffer.from(svg), 512, 'icon-512.png'),
  png(square, 512, 'icon-maskable-512.png'),
  png(square, 180, 'apple-touch-icon.png'),
])
