import fs from 'node:fs'

const required = [
  'dist/index.html',
  'dist/sw.js',
  'dist/manifest.webmanifest',
  'dist/icon-192.png',
  'dist/icon-512.png',
  'dist/samples/ornek-veri.xlsx',
  'dist/samples/ornek-veri.pdf',
  'dist/tesseract/worker.min.js',
  'dist/tesseract/lang/tur.traineddata.gz',
  'dist/tesseract/tesseract-core-simd-lstm.wasm.js'
]
let fail = false
for (const f of required) {
  if (!fs.existsSync(f)) { console.error('Eksik dosya:', f); fail = true }
}
if (!fail) {
  const html = fs.readFileSync('dist/index.html', 'utf8')
  if (!html.includes('./assets/')) { console.error('index.html göreli varlık yolu içermiyor.'); fail = true }
  if (!html.includes('manifest.webmanifest')) { console.error('manifest bağlantısı yok.'); fail = true }
  const sw = fs.readFileSync('dist/sw.js', 'utf8')
  if (!sw.includes('index.html')) { console.error('service worker precache index.html içermiyor.'); fail = true }
  const manifest = JSON.parse(fs.readFileSync('dist/manifest.webmanifest', 'utf8'))
  if (!Array.isArray(manifest.icons) || manifest.icons.length < 2) { console.error('manifest ikonları eksik.'); fail = true }
  if (manifest.start_url !== './' || manifest.scope !== './') { console.error('manifest start_url/scope göreli değil.'); fail = true }
}
if (fail) process.exit(1)
console.log('dist kontrolü: OK (PWA, manifest, örnek veri, göreli yollar)')
