import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import JSZip from 'jszip'
import { ensureFixtures } from './fixtures.mjs'

const url = process.argv[2] || 'http://127.0.0.1:4300/'
const downloadDir = '/tmp/bilirkisi-rapor'
fs.rmSync(downloadDir, { recursive: true, force: true })
fs.mkdirSync(downloadDir, { recursive: true })

let failures = 0
function check(name, ok, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const files = await ensureFixtures()

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] })

async function newPage() {
  const context = await browser.createBrowserContext()
  const page = await context.newPage()
  const client = await page.createCDPSession()
  await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir })
  page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message))
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 })
  return page
}

const clickText = async (page, text) => {
  await page.evaluate((value) => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === value)
      || [...document.querySelectorAll('button')].find((item) => item.textContent?.includes(value))
    button?.click()
  }, text)
}
const upload = async (page, file) => {
  const input = await page.$('input[type=file]')
  await input.uploadFile(file)
}
const setField = async (page, label, value) => {
  const ok = await page.evaluate((label, value) => {
    const field = [...document.querySelectorAll('label.field')]
      .find((item) => item.querySelector('.field-label')?.textContent?.trim() === label)
    const control = field?.querySelector('input, select, textarea')
    if (!control) return false
    const proto =
      control.tagName === 'SELECT'
        ? HTMLSelectElement.prototype
        : control.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(control, value)
    control.dispatchEvent(new Event('input', { bubbles: true }))
    control.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }, label, value)
  if (!ok) throw new Error(`Alan bulunamadı: ${label}`)
}

try {
  const page = await newPage()
  check('Başla ekranı', (await page.evaluate(() => document.querySelector('h1')?.textContent)) === 'Başla')
  check(
    'Başla indirme sırası',
    await page.evaluate(() => {
      const labels = [...document.querySelectorAll('button')]
        .map((button) => button.textContent?.trim())
        .filter((label) => label?.endsWith('(DOCX)'))
      return JSON.stringify(labels) === JSON.stringify([
        'Raporu indir (DOCX)',
        'Ayrıntılı listeyi indir (DOCX)',
        'Mükerrer kayıt listesini indir (DOCX)',
        'Üstyazıyı indir (DOCX)'
      ])
    })
  )
  check(
    'Sürüm gösteriliyor',
    await page.evaluate(() => /^v\d+\.\d+\.\d+$/.test(document.body.innerText.match(/v\d+\.\d+\.\d+/)?.[0] || ''))
  )
  await page.type('input[placeholder="Ad Soyad"]', 'Örnek Bilirkişi')
  await page.type('input[placeholder="Bilirkişi sicil numarası"]', 'TEST-1234')
  await page.type('input[placeholder="Örn. 2026/123"]', '2026/1')
  await setField(page, 'Mahkeme', 'Ankara 5. Asliye Hukuk Mahkemesi')
  await setField(page, 'Davacı', 'Ahmet Yılmaz')
  await setField(page, 'Davacı Vekili', 'Av. Ayşe Demir')
  await setField(page, 'Davalı', 'Mehmet Kaya')
  await setField(page, 'Davalı Vekili', 'Av. Ali Şahin')
  await setField(page, 'Dava Tarihi', '2026-02-03')
  await setField(page, 'Dava Konusu', 'Tazminat')
  await setField(page, 'Görevlendirme Tarihi', '2026-03-04')
  await setField(page, 'Verilen Süre', '30 gün')
  await setField(page, 'Rapor Tarihi', '2026-04-05')
  await setField(page, 'Görevlendirme konusu', 'İletişim kayıtlarının incelenmesi talebi.')
  await setField(page, 'Unvan', 'Bilgisayar Mühendisi')
  await setField(page, 'Ek alan', 'Oda sicil 77')
  await upload(page, files.xlsx)
  await page.waitForFunction(() => document.body.innerText.includes('380 kayıt alındı'), { timeout: 30000 })
  check('Excel otomatik alındı', true, '380 kayıt')
  check(
    'Başla ekranında ısı haritası yok',
    await page.evaluate(() => document.querySelectorAll('.heatmap-grid').length === 0)
  )

  await setField(page, 'En sık görüşülen numara sayısı', '5')
  await setField(page, 'Uzun görüşme eşiği (saniye)', '180')
  await setField(page, 'Gece başlangıcı', '1')
  await setField(page, 'Gece bitişi', '5')
  check('Ölçütler girildi', true, '5 numara · 01:00–05:00 · 3 dk')

  await clickText(page, 'Raporu indir')
  let docx = ''
  for (let i = 0; i < 60 && !docx; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const found = fs.readdirSync(downloadDir).find((f) => f.startsWith('Bilirkisi-Raporu-') && f.endsWith('.docx'))
    if (found) docx = path.join(downloadDir, found)
  }
  check('Rapor indirildi', Boolean(docx), docx ? path.basename(docx) : 'yok')
  if (docx) {
    const zip = await JSZip.loadAsync(fs.readFileSync(docx))
    const xml = await zip.file('word/document.xml')?.async('string')
    const text = (xml || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    const header = (await zip.file('word/header1.xml')?.async('string')) || ''
    const footer = (await zip.file('word/footer1.xml')?.async('string')) || ''
    check(
      'Üst bilgi ve alt bilgi',
      header.includes('DOSYA NO:') &&
        header.includes('BİLİRKİŞİ RAPORU') &&
        header.includes('<w:tab/>') &&
        footer.includes('PAGE') &&
        footer.includes('NUMPAGES')
    )
    check(
      'Rapor bölümleri',
      ['GÖREVLENDİRME KONUSU', 'İNCELEME MATERYALİ', 'BULGULAR'].every((s) => text.includes(s)) &&
        text.includes('SONUÇ') &&
        !/\d\. (GÖREVLENDİRME|İNCELEME|BULGULAR|SONUÇ)/.test(text)
    )
    check(
      'Rapor künyesi',
      (() => {
        const court = text.indexOf('ANKARA 5. ASLİYE HUKUK MAHKEMESİ')
        const title = text.indexOf('BİLİRKİŞİ RAPORU')
        const labels = ['DOSYA NO', 'DAVACI', 'DAVACI VEKİLİ', 'DAVALI', 'DAVALI VEKİLİ', 'DAVA TARİHİ', 'DAVA KONUSU', 'GÖREVLENDİRME TARİHİ', 'VERİLEN SÜRE', 'RAPOR TARİHİ']
        const positions = labels.map((label) => text.indexOf(label))
        return (
          court > -1 &&
          title > court &&
          positions.every((index) => index > title) &&
          [...positions].sort((a, b) => a - b).join() === positions.join() &&
          text.includes('Av. Ayşe Demir') &&
          text.includes('03.02.2026') &&
          text.includes('04.03.2026') &&
          text.includes('05.04.2026') &&
          text.includes('30 gün')
        )
      })()
    )
    check(
      'Rapor imza bloğu',
      text.trimEnd().endsWith('05.04.2026 Örnek Bilirkişi Bilgisayar Mühendisi Sicil No: TEST-1234 Oda sicil 77 EK-1: Ayrıntılı Görüşme Listesi') &&
        text.includes('Sicil No: TEST-1234') &&
        text.includes('Oda sicil 77') &&
        !['Ad Soyad', 'İmza'].some((label) => text.includes(label))
    )
    check(
      'Rapor inceleme materyali tablosu',
      ['Kaynak / Dosya', 'Telefon', 'Operatör', 'Kayıt', 'İlk', 'Son'].every((s) => text.includes(s)) &&
        text.includes('test-verisi.xlsx') &&
        text.includes('Türk Telekom') &&
        text.includes('SHA-256')
    )
    check('Rapor sınırlılık uyarısı', text.includes('Bulgular yalnızca dosyadaki teknik alanlara dayanmaktadır'))
    check(
      'Sonuç bölümü',
      text.includes('numaralı hatta ait toplam 380 kayıt') &&
        text.includes('görüşme yoğunluğunu gösteren ısı haritaları hazırlanmıştır') &&
        text.includes('Ayrıca rapor ekinde aşağıdaki ayrıntılı dökümler yer almaktadır:') &&
        text.includes('takdir ve değerlendirmelerine saygıyla arz olunur.')
    )
    check('Rapor 380 kayıt', text.includes('380'))
    check(
      'Rapor dosyanın bildirdiği tarih aralığını kullanır',
      text.includes('Dosyada bildirilen tarih aralığı 17.09.2023 – 17.09.2025 olarak tespit edilmiştir.')
    )
    check('Rapor yazarı bilirkişi', text.includes('Örnek Bilirkişi') && text.includes('Bilgisayar Mühendisi'))
    check('Raporda HTS/56.13 yok', !/HTS|56\.13/.test(text))
    check(
      'Rapor bulgu tablosu',
      ['Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Gece'].every((item) => text.includes(item)) && /Uzun \(&gt; \d+ sn\)/.test(text)
    )
    check(
      'Rapor numara tablosu',
      ['En çok görüşülen numaralar', 'Numara', 'Arama', 'SMS', 'Toplam sn', 'Gece', 'Uzun', 'İlk', 'Son']
        .every((item) => text.includes(item))
    )
    check(
      'Rapor bölüm sırası',
      (() => {
        const order = [
          'BULGULAR',
          'Arama yoğunluğu (gün × saat)',
          'En çok görüşülen numaralar'
        ]
          .map((heading) => text.indexOf(heading))
          .concat(text.indexOf('SONUÇ'))
        return order.every((index) => index > -1) && [...order].sort((a, b) => a - b).join() === order.join()
      })(),
      String(
        [
          text.indexOf('BULGULAR'),
          text.indexOf('Arama yoğunluğu (gün × saat)'),
          text.indexOf('En çok görüşülen numaralar'),
          text.indexOf('SONUÇ')
        ].join(' < ')
      )
    )
    check(
      'Rapor ölçüt satırı',
      text.includes('Gece: 01:00–05:00 arası arama / SMS adedi') && /Uzun: süre &gt; 180 sn/.test(text)
    )
    check('Rapor gece tablosu (tek numara ilk 5 içinde)', !text.includes('Gece iletişimi (ilk 5 numara hariç)'))
    check(
      'Rapor ısı haritası (resim)',
      text.includes('Arama yoğunluğu (gün × saat)') &&
        (xml || '').includes('<w:drawing') &&
        Object.keys(zip.files).some((name) => name.startsWith('word/media/'))
    )
  }

  await clickText(page, 'Ayrıntılı listeyi indir')
  let detail = ''
  for (let i = 0; i < 60 && !detail; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const found = fs.readdirSync(downloadDir).find((f) => f.startsWith('Ayrintili-Gorusme-Listesi-') && f.endsWith('.docx'))
    if (found) detail = path.join(downloadDir, found)
  }
  check('Ayrıntılı liste indirildi', Boolean(detail), detail ? path.basename(detail) : 'yok')
  if (detail) {
    const zip = await JSZip.loadAsync(fs.readFileSync(detail))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    check('Döküm başlığı', text.includes('BİLİRKİŞİ RAPORUNA İLİŞKİN AYRINTILI GÖRÜŞME LİSTESİ'))
    check(
      'Döküm künyesi',
      text.includes('MAHKEME: Ankara 5. Asliye Hukuk Mahkemesi — DOSYA NO:') && text.includes('RAPOR TARİHİ:')
    )
    check('Döküm kriter satırı', text.includes('Gece 01:00–05:00') && text.includes('Uzun &gt; 180 sn'))
    check(
      'Döküm dosyanın bildirdiği tarih aralığını kullanır',
      text.includes('Dosyada bildirilen tarih aralığı 17.09.2023 – 17.09.2025 olarak tespit edilmiştir.')
    )
    check(
      'Döküm hat başlığı',
      /1 — Telefon: 0500 000 20 01 — Operatör: Türk Telekom/.test(text) && text.includes('Dosya: test-verisi.xlsx')
    )
    check(
      'Döküm bölümleri',
      [
        'Toplam kayıt',
        'En Çok Görüşülen',
        'Numara Bazında Döküm — İlk'
      ].every((item) => text.includes(item))
    )
    check('Döküm gece kırmızı zemin / uzun sarı zemin', xml.includes('FFD9D9') && xml.includes('FFF2CC'))
    check(
      'Döküm tablo sütunları',
      ['Numara', 'Tür', 'Tarih', 'Saat', 'Süre (sn)', 'Görüşme aralığı', 'Gece', 'Uzun'].every((item) =>
        text.includes(item)
      ) && text.includes('# Numara Tür Tarih Saat Süre (sn) Görüşme aralığı Gece Uzun')
    )
    check(
      'Döküm imza bloğu',
      text.trimEnd().endsWith('05.04.2026 Örnek Bilirkişi Bilgisayar Mühendisi Sicil No: TEST-1234 Oda sicil 77')
    )
    check(
      'Döküm numara grubu satırı',
      /1 — Numara: 0500 000 30 01 — \d+ kayıt \(\d+ Arama, \d+ SMS\) · Toplam [\d.]+ sn/.test(text) &&
        /# Numara Tür Tarih Saat Süre \(sn\) Görüşme aralığı Gece Uzun 1 0500 000 30 01/.test(text)
    )
  }

  const controlStarted = Date.now()
  await clickText(page, 'Mükerrer kayıt listesini indir')
  let control = ''
  for (let i = 0; i < 60 && !control; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const fresh = fs
      .readdirSync(downloadDir)
      .filter((f) => f.startsWith('Mukerrer-Kayit-Listesi-') && f.endsWith('.docx'))
      .map((f) => ({ f, t: fs.statSync(path.join(downloadDir, f)).mtimeMs }))
      .filter((item) => item.t >= controlStarted)
      .sort((a, b) => b.t - a.t)[0]
    if (fresh) control = path.join(downloadDir, fresh.f)
  }
  check('Mükerrer kayıt listesi indirildi', Boolean(control), control ? path.basename(control) : 'yok')
  if (control) {
    const zip = await JSZip.loadAsync(fs.readFileSync(control))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const text = xml.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
    check(
      'Mükerrer kayıt listesi başlığı',
      text.includes('MÜKERRER KAYIT KONTROL LİSTESİ') && text.includes('2026/1')
    )
    check(
      'Mükerrer kayıt listesi bölümleri',
      ['DOSYA ÖZETİ', 'Okunan', 'TEKRAR EDEN SATIRLAR (MÜKERRER)'].every((item) => text.includes(item))
    )
    check(
      'Mükerrer kayıt listesi sade dosya özeti',
      ['Dosyada yazan', 'Tekrar eden', 'Okunamayan', 'Yazmıyor'].every((item) => text.includes(item))
    )
    check(
      'Mükerrer kayıt listesi dosyanın bildirdiği tarih aralığını kullanır',
      text.includes('Dosyada bildirilen tarih aralığı 17.09.2023 – 17.09.2025 olarak tespit edilmiştir.')
    )
    check(
      'Mükerrer kayıt listesi imza bloğu',
      text.trimEnd().endsWith('Örnek Bilirkişi Bilgisayar Mühendisi Sicil No: TEST-1234 Oda sicil 77') &&
        text.includes('Bu liste yalnızca dosyadaki teknik alanlara dayanmaktadır')
    )
    check('Mükerrer kayıt listesi mükerrer yoksa bunu yazar', text.includes('Tekrar eden satır bulunmuyor.'))
    check('Mükerrer kayıt listesi ek bilgisi', text.includes('Raporun eki değildir'))
  }

  await clickText(page, 'Üstyazıyı indir')
  let cover = ''
  for (let i = 0; i < 60 && !cover; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const found = fs.readdirSync(downloadDir).find((f) => f.startsWith('Ustyazi-') && f.endsWith('.docx'))
    if (found) cover = path.join(downloadDir, found)
  }
  check('Üstyazı indirildi', Boolean(cover), cover ? path.basename(cover) : 'yok')
  if (cover) {
    const zip = await JSZip.loadAsync(fs.readFileSync(cover))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    check('Üstyazı başlığı', text.includes("ANKARA 5. ASLİYE HUKUK MAHKEMESİ'NE") || text.includes('MAHKEMESİ'))
    check(
      'Üstyazı gövdesi',
      text.includes('raporun eki olan EK-1 ayrıntılı görüşme listesi ekte sunulmuştur') &&
        text.includes('Bilgilerinize arz ederim.')
    )
    check('Üstyazı imza bloğu', text.includes('Örnek Bilirkişi') && text.includes('Bilgisayar Mühendisi') && text.includes('Sicil No: TEST-1234') && text.includes('Oda sicil 77'))
  }

  const anonStarted = Date.now()
  await clickText(page, 'Anonim raporu ve eklerini indir')
  let anonZip = ''
  for (let i = 0; i < 80 && !anonZip; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const fresh = fs
      .readdirSync(downloadDir)
      .filter((f) => f.startsWith('Anonim-Rapor-') && f.endsWith('.zip'))
      .map((f) => ({ f, t: fs.statSync(path.join(downloadDir, f)).mtimeMs }))
      .filter((item) => item.t >= anonStarted)
      .sort((a, b) => b.t - a.t)[0]
    if (fresh) anonZip = path.join(downloadDir, fresh.f)
  }
  check('Anonim rapor ve ekleri indirildi', Boolean(anonZip), anonZip ? path.basename(anonZip) : 'yok')
  if (anonZip) {
    const outer = await JSZip.loadAsync(fs.readFileSync(anonZip))
    const names = Object.keys(outer.files).filter((name) => name.endsWith('.docx'))
    check(
      'Anonim ZIP üç belge içerir',
      names.length === 3 &&
        ['Anonim-Bilirkisi-Raporu.docx', 'Anonim-Ayrintili-Gorusme-Listesi.docx', 'Anonim-Mukerrer-Kayit-Listesi.docx'].every(
          (name) => names.includes(name)
        )
    )
    const texts = []
    for (const name of names) {
      const inner = await JSZip.loadAsync(await outer.file(name).async('arraybuffer'))
      const xml = (await inner.file('word/document.xml')?.async('string')) || ''
      texts.push(xml.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' '))
    }
    const all = texts.join(' ')
    check(
      'Anonim raporda kişisel bilgi kalmaz',
      !all.includes('Örnek Bilirkişi') &&
        !all.includes('2026/1') &&
        !all.includes('0500 000 20 01') &&
        !all.includes('test-verisi.xlsx')
    )
    check('Anonim rapor genel adları kullanır', all.includes('ÖRNEK BİLİRKİŞİ') && all.includes('ÖRNEK MAHKEME') && all.includes('Dosya-1'))
  }

  await page.reload({ waitUntil: 'networkidle2' })
  const kept = await page.evaluate(() => {
    const field = [...document.querySelectorAll('label.field')]
      .find((item) => item.querySelector('.field-label')?.textContent?.trim() === 'En sık görüşülen numara sayısı')
    return field?.querySelector('input')?.value
  })
  check('Ölçütler yenilemeden sonra korunuyor', kept === '5', String(kept))
  await page.browserContext().close()

  const enc = await newPage()
  await upload(enc, files.encrypted)
  await enc.waitForFunction(() => document.body.innerText.includes('Dosya parolası'), { timeout: 30000 })
  await enc.type('input[aria-label="Dosya parolası"]', '1234')
  await clickText(enc, 'Dosyayı aç')
  await enc.waitForFunction(() => document.body.innerText.includes('380 kayıt alındı'), { timeout: 60000 })
  check('Şifreli Excel açıldı', true, '380 kayıt')
  await enc.browserContext().close()

  const multi = await newPage()
  await multi.type('input[placeholder="Ad Soyad"]', 'Örnek Bilirkişi')
  await multi.type('input[placeholder="Bilirkişi sicil numarası"]', 'TEST-1234')
  const secondCopy = '/tmp/test-verisi-kopya.xlsx'
  fs.copyFileSync(files.xlsx, secondCopy)
  await upload(multi, files.xlsx)
  await multi.waitForFunction(() => document.body.innerText.includes('380 kayıt alındı'), { timeout: 60000 })
  await upload(multi, secondCopy)
  await multi.waitForFunction(() => document.body.innerText.includes('760 kayıt'), { timeout: 60000 })
  check(
    'İki dosya adı Başla ekranında',
    await multi.evaluate(() => document.body.innerText.includes('test-verisi-kopya.xlsx'))
  )
  const started = Date.now()
  await clickText(multi, 'Raporu indir')
  let multiDocx = ''
  for (let i = 0; i < 60 && !multiDocx; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const fresh = fs
      .readdirSync(downloadDir)
      .filter((f) => f.startsWith('Bilirkisi-Raporu-') && f.endsWith('.docx'))
      .map((f) => ({ f, t: fs.statSync(path.join(downloadDir, f)).mtimeMs }))
      .filter((item) => item.t >= started)
      .sort((a, b) => b.t - a.t)[0]
    if (fresh) multiDocx = path.join(downloadDir, fresh.f)
  }
  if (multiDocx) {
    const zip = await JSZip.loadAsync(fs.readFileSync(multiDocx))
    const xml = await zip.file('word/document.xml')?.async('string')
    const text = (xml || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    const first = text.indexOf('3.1 — 0500 000 20 01 — Türk Telekom')
    const second = text.indexOf('Kaynak dosya: test-verisi-kopya.xlsx')
    check('İki hat ayrı bölüm', first > -1 && second > first)
    check('Bölümlerde numara ve operatör', text.includes('Kaynak dosya: test-verisi.xlsx') && text.includes('— Türk Telekom'))
    const section = text.slice(first, second)
    check(
      'Her dosya bölümünde dört analiz',
      ['Arama yoğunluğu (gün × saat)', 'En çok görüşülen numaralar']
        .every((item) => section.includes(item)) && text.slice(second).includes('En çok görüşülen numaralar')
    )
    check(
      'İki ısı haritası resmi',
      Object.keys(zip.files).filter((name) => name.startsWith('word/media/') && name.endsWith('.png')).length === 2
    )
  } else {
    check('İki dosyalı rapor indirildi', false)
  }
  await multi.evaluate(() =>
    [...document.querySelectorAll('nav button')].find((b) => b.textContent.includes('Bulgular')).click()
  )
  await multi.waitForFunction(() => document.body.innerText.includes('En çok görüşülen 5 numara'), {
    timeout: 30000
  })
  const findings = await multi.evaluate(() => ({
    tabs: [...document.querySelectorAll('.tabs .tab')].map((t) => t.textContent || ''),
    selected: document.querySelectorAll('.tabs .tab[aria-selected="true"]').length,
    rows: document.querySelectorAll('table.data tbody tr').length
  }))
  check(
    'Bulgular: her dosya için sekme',
    findings.tabs.filter((t) => t.startsWith('1. ') || t.startsWith('2. ')).length === 2
  )
  check(
    'Bulgular: alt sekmeler ve tüm kayıt listesi',
    ['Tüm kayıtlar', 'Isı haritası', 'En çok görüşülen 5 numara', 'Bu 5 numaranın görüşmeleri', 'Gece iletişimi']
      .every((label) => findings.tabs.includes(label)) && findings.rows > 0 && findings.selected === 2
  )
  const clickTab = (label) =>
    multi.evaluate((text) => {
      const tab = [...document.querySelectorAll('.tabs.subtabs .tab')].find((t) => t.textContent === text)
      if (tab) tab.click()
      return Boolean(tab)
    }, label)
  check('Bulgular: ısı haritası sekmesi', (await clickTab('Isı haritası')) &&
    (await multi.waitForFunction(() => document.querySelectorAll('.heatmap-grid').length === 1, { timeout: 15000 }).then(() => true)))
  await clickTab('Bu 5 numaranın görüşmeleri')
  const marked = await multi.evaluate(() => ({
    night: document.querySelectorAll('td .cell-night').length,
    long: document.querySelectorAll('td .cell-long').length,
    headers: [...document.querySelectorAll('table.data th')].map((th) => th.textContent)
  }))
  check(
    'Bulgular: 5 numara listesi sütunları',
    ['Numara', 'Tür', 'Tarih', 'Saat', 'Süre (sn)', 'Görüşme aralığı', 'Gece', 'Uzun'].every((header) =>
      marked.headers.includes(header)
    )
  )
  check('Bulgular: gece kırmızı, uzun sarı', marked.night > 0 && marked.long > 0)
  check(
    'Bulgular: mükerrer kayıt listesi düğmesi DOCX',
    await multi.evaluate(() =>
      [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Mükerrer kayıt listesini indir (DOCX)'))
    )
  )
  check(
    'Bulgular: anonim ve ham veri düğmeleri',
    await multi.evaluate(() =>
      [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Anonim dosyayı indir')) &&
      [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Ham veriyi indir'))
    )
  )
  await clickTab('Gece iletişimi')
  check(
    'Bulgular: gece sekmesi gruplu liste',
    await multi.evaluate(() => {
      const text = document.body.innerText
      const groups = document.querySelectorAll('tr.group-row').length
      const nightHeaders = [...document.querySelectorAll('table.data th')].map((th) => th.textContent)
      return (
        text.includes('Bu numaraların gece iletişimi') &&
        text.includes('bu listeye dahil edilmedi') &&
        (groups > 0 ? nightHeaders.includes('Görüşme aralığı') : text.includes('Gece iletişimi bulunmuyor'))
      )
    })
  )
  const operatorChanged = await multi.evaluate(() => {
    const select = document.querySelector('.card select')
    if (!select) return false
    select.value = 'Vodafone'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })
  check(
    'Bulgular: operatör seçimi başlığa yansıyor',
    operatorChanged &&
      (await multi
        .waitForFunction(() => document.body.innerText.includes('— Vodafone'), { timeout: 10000 })
        .then(() => true)
        .catch(() => false))
  )
  const opStarted = Date.now()
  await clickText(multi, 'Raporu indir (DOCX)')
  let opDocx = ''
  for (let i = 0; i < 80 && !opDocx; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const fresh = fs
      .readdirSync(downloadDir)
      .filter((f) => f.startsWith('Bilirkisi-Raporu-') && f.endsWith('.docx'))
      .map((f) => ({ f, t: fs.statSync(path.join(downloadDir, f)).mtimeMs }))
      .filter((item) => item.t >= opStarted)
      .sort((a, b) => b.t - a.t)[0]
    if (fresh) opDocx = path.join(downloadDir, fresh.f)
  }
  if (opDocx) {
    const zip = await JSZip.loadAsync(fs.readFileSync(opDocx))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    check('Rapor: seçilen operatör rapora yansıyor', text.includes('Vodafone'))
    check('Rapor: hat başlığı seçilen operatörü yazar', /3\.1 — 0500 000 20 01 — Vodafone/.test(text))
  } else {
    check('Operatör değişikliğinden sonra rapor indirildi', false)
  }
  await multi.browserContext().close()

  const dup = await newPage()
  await dup.type('input[placeholder="Ad Soyad"]', 'Örnek Bilirkişi')
  await dup.type('input[placeholder="Bilirkişi sicil numarası"]', 'TEST-1234')
  const dupCopy = '/tmp/test-verisi-mukerrer-kopya.xlsx'
  fs.copyFileSync(files.duplicates, dupCopy)
  await upload(dup, files.duplicates)
  await dup.waitForFunction(() => document.body.innerText.includes('27 kayıt alındı'), { timeout: 60000 })
  await upload(dup, dupCopy)
  await dup.waitForFunction(() => document.body.innerText.includes('54 kayıt'), { timeout: 60000 })
  const dupStarted = Date.now()
  await clickText(dup, 'Raporu indir (DOCX)')
  let dupReport = ''
  for (let i = 0; i < 80 && !dupReport; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const fresh = fs
      .readdirSync(downloadDir)
      .filter((f) => f.startsWith('Bilirkisi-Raporu-') && f.endsWith('.docx'))
      .map((f) => ({ f, t: fs.statSync(path.join(downloadDir, f)).mtimeMs }))
      .filter((item) => item.t >= dupStarted)
      .sort((a, b) => b.t - a.t)[0]
    if (fresh) dupReport = path.join(downloadDir, fresh.f)
  }
  if (dupReport) {
    const zip = await JSZip.loadAsync(fs.readFileSync(dupReport))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    check('Rapor: mükerrer bölümü yok', !text.includes('Tarih/Saat Arayan Aranan Süre (sn) Adet'))
    check(
      'Rapor: sonuç bölümünde mükerrer ve ek satırı',
      text.includes('satırlar mükerrer kayıt olarak tespit edilmiş') && text.includes('EK-2: Mükerrer Kayıtlar Listesi')
    )
    check(
      'Rapor: mükerrer ayrıntısı giriş paragrafında',
      text.includes('tüm alanları birebir aynı olan mükerrer kayıtlardır') &&
        text.includes('raporun eki olan EK-2 Mükerrer Kayıtlar Listesi’nde gösterilmiştir') &&
        text.includes('satır tekrar sayılmadan')
    )
  } else {
    check('Mükerrer raporu indirildi', false)
  }
  const dupDetailStarted = Date.now()
  await clickText(dup, 'Ayrıntılı listeyi indir')
  let dupDetail = ''
  for (let i = 0; i < 80 && !dupDetail; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const fresh = fs
      .readdirSync(downloadDir)
      .filter((f) => f.startsWith('Ayrintili-Gorusme-Listesi-') && f.endsWith('.docx'))
      .map((f) => ({ f, t: fs.statSync(path.join(downloadDir, f)).mtimeMs }))
      .filter((item) => item.t >= dupDetailStarted)
      .sort((a, b) => b.t - a.t)[0]
    if (fresh) dupDetail = path.join(downloadDir, fresh.f)
  }
  if (dupDetail) {
    const zip = await JSZip.loadAsync(fs.readFileSync(dupDetail))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const text = xml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    const firstStart = text.indexOf('1 — Telefon:')
    check('Döküm: aynı hat tek bölümde', (text.match(/— Telefon:/g) || []).length === 1 && firstStart > 0)
    check(
      'Döküm: iki dosya tek bölümde listeleniyor',
      text.includes('Dosyalar: test-verisi-mukerrer.xlsx, test-verisi-mukerrer-kopya.xlsx')
    )
    check(
      'Döküm: iki dosyanın ortak tarih aralığını bir kez yazar',
      text.includes('Dosyalarda bildirilen tarih aralığı 01.12.2026 – 09.12.2026 olarak tespit edilmiştir.')
    )
    check(
      'Döküm: ayrı mükerrer bölümü yok',
      !text.includes('MÜKERRER KAYITLAR') && !/M\d+ — Numara:/.test(text)
    )
  } else {
    check('Mükerrer dökümü indirildi', false)
  }
  const dupControlStarted = Date.now()
  await clickText(dup, 'Mükerrer kayıt listesini indir')
  let dupControl = ''
  for (let i = 0; i < 80 && !dupControl; i++) {
    await new Promise((r) => setTimeout(r, 250))
    const fresh = fs
      .readdirSync(downloadDir)
      .filter((f) => f.startsWith('Mukerrer-Kayit-Listesi-') && f.endsWith('.docx'))
      .map((f) => ({ f, t: fs.statSync(path.join(downloadDir, f)).mtimeMs }))
      .filter((item) => item.t >= dupControlStarted)
      .sort((a, b) => b.t - a.t)[0]
    if (fresh) dupControl = path.join(downloadDir, fresh.f)
  }
  check('Mükerrer kayıt listesi (mükerrer dosya) indirildi', Boolean(dupControl))
  if (dupControl) {
    const zip = await JSZip.loadAsync(fs.readFileSync(dupControl))
    const xml = (await zip.file('word/document.xml')?.async('string')) || ''
    const text = xml.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
    check('Mükerrer listesi hat başlığı', text.includes('1 — 0500 000 20 01 — Türk Telekom'))
    check(
      'Mükerrer listesi hat altında dosyalar',
      text.includes('Tekrar eden dosyalar: test-verisi-mukerrer.xlsx, test-verisi-mukerrer-kopya.xlsx')
    )
    check(
      'Mükerrer listesi iki dosyanın ortak tarih aralığını bir kez yazar',
      text.includes('Dosyalarda bildirilen tarih aralığı 01.12.2026 – 09.12.2026 olarak tespit edilmiştir.')
    )
    check(
      'Mükerrer listesi tablosunda dosya sütunu var, arayan yok',
      text.includes('Dosya Tekrar grubu Kaç kez Satır Tarih/Saat Yön Tür Karşı numara Süre (sn)') &&
        !text.includes('Arayan')
    )
    check('Mükerrer listesi 24 grup', text.includes('aynı bilgileri taşıyan 48 satır (24 grup)'))
  }

  await dup.browserContext().close()

  const pdf = await newPage()
  await upload(pdf, files.pdf)
  await pdf.waitForFunction(() => document.body.innerText.includes('3 kayıt alındı'), { timeout: 60000 })
  check('PDF otomatik alındı', true, '3 kayıt')
  await pdf.browserContext().close()
} finally {
  await browser.close()
}

console.log(failures ? `TEST: BAŞARISIZ (${failures})` : 'TEST: GEÇTİ')
process.exitCode = failures ? 1 : 0
