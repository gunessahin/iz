import fs from 'node:fs'
import path from 'node:path'

const out = 'public/tesseract'
fs.mkdirSync(path.join(out, 'lang'), { recursive: true })

function copy(src, dest) {
  if (!fs.existsSync(src)) throw new Error('Kaynak bulunamadı: ' + src)
  fs.copyFileSync(src, dest)
}

copy('node_modules/tesseract.js/dist/worker.min.js', path.join(out, 'worker.min.js'))
for (const variant of ['lstm', 'simd-lstm', 'relaxedsimd-lstm']) {
  for (const ext of ['.wasm.js', '.wasm']) {
    const name = `tesseract-core-${variant}${ext}`
    copy(path.join('node_modules/tesseract.js-core', name), path.join(out, name))
  }
}
for (const lang of ['tur', 'eng']) {
  const file = path.join(out, 'lang', `${lang}.traineddata.gz`)
  if (!fs.existsSync(file)) throw new Error('Dil verisi eksik: ' + file)
}
console.log('OCR varlıkları hazır:', out)
