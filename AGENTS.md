# AGENTS.md — Bilirkişi Rapor Asistanı

## Bilirkişi ile iletişim (birincil kullanıcı)
- Karşındaki kişi **bilirkişidir**; her alanın uzmanı olmayabilir. Teknik jargon kullanma.
- Kısa, sade Türkçe konuş. Tek seferde tek adım ver: “Şunu yapın, sonra şunu.”
- Önce dinle; talebini tek cümleyle tekrarla; sonra en basit çözümü öner.
- Gereksiz ayrıntı, yeni rapor türü veya yeni özellik önerme.
- Çelişki görürsen nazikçe sor: “Az önce X dediniz, şimdi Y; hangisi doğru?”
- Ona zarar verebilecek işlemlerde (veri silme, paylaşma, parola, yanlış dosya) önce uyar ve onay al.
- Hukuki nitelendirme, kimlik veya kesin konum iddiası üretme.
- Raporu onun adına hazırla; uygulama adını raporda kullanma.
- Anlamadığını söylerse daha da basitleştir; gerekirse ekran görüntüsü veya dosya iste.
- “Dosyaları bırakayım, o yapsın” yaklaşımı esastır: Başla ekranı (bilgi → dosya → rapor).

## Amaç
Bilirkişinin dosyasını bırakıp kısa bir teknik inceleme raporu indirmesini sağlayan sade çalışma alanı. Rapor yazarı bilirkişidir; uygulama adı raporda yer almaz.

## Komutlar
- `npm install` — bağımlılıklar
- `npm run dev` — geliştirme
- `npm run test` — Vitest
- `npm run build` — OCR varlıkları + `tsc` + `vite` + `dist` kontrolü
- `npm run preview` — derlemeyi önizleme
- `npm run test:field` — uçtan uca akış testi (yerel Chromium gerekir)

## Yığın
Vite 5 · React 18 · TypeScript 5 · SheetJS · pdf.js · Tesseract.js · docx · Dexie · Web Crypto · vite-plugin-pwa · Vitest.

## Kritik dosyalar
- `src/components/SimpleFlow.tsx` — Başla akışı (bilgi → dosya → rapor)
- `src/components/Findings.tsx` — Bulgular sayfası (dosya sekmeleri + 6 alt sekme, operatör seçimi)
- `src/lib/import.ts` / `src/lib/parseTable.ts` — dosya okuma ve normalizasyon
- `src/lib/declaredCount.ts` / `src/lib/declaredRange.ts` — dosyanın bildirdiği kayıt sayısı ve tarih aralığı
- `src/lib/group.ts` — kayıtları kaynak dosyaya göre gruplar (raporda hat başına ayrı bölüm)
- `src/lib/operator.ts` — numara bloğundan operatör ve 4-3-2-2 numara biçimi
- `src/lib/textTable.ts` / `src/lib/pdf.ts` — PDF metni ve OCR
- `src/lib/simpleReport.ts` — kısa DOCX raporu
- `src/lib/controlReport.ts` — kontrol listesi DOCX (mükerrer ve atlanan satırlar)
- `src/lib/detailReport.ts` / `src/lib/coverLetter.ts` — ayrıntılı görüşme listesi ve üstyazı DOCX
- `src/lib/reportFiles.ts` — rapor indirme ortak yolu; anonim rapor + EK-1 + EK-2 ZIP'ini de üretir (Başla ve Bulgular ekranları kullanır)
- `src/lib/anonymizeReport.ts` — rapor ve ekler için ad, numara, dosya adı ve tarih gizleme
- `src/lib/importCheck.ts` — eksik/tekrar eden satır kontrolü (Bulgular kartı + XLSX)
- `src/lib/detailReport.ts` — ek "Ayrıntılı Döküm" DOCX'i (hat bazında numara dökümü)
- `src/lib/heatmap.ts` / `src/components/Heatmap.tsx` — gün × saat arama yoğunluğu
- `src/lib/criteria.ts` — rapor ölçütleri (numara sayısı, gece aralığı, uzun görüşme eşiği)
- `src/lib/cryptoShim.ts` — şifreli Excel için tarayıcı kripto köprüsü
- `src/lib/anonymize.ts` — deterministik takma numaralı anonim çıktı
- `src/lib/exportRaw.ts` — okunan kayıtların ham Excel çıktısı
- `src/lib/db.ts` — cihaz içi dosya arşivi
- `src/App.tsx` — durum, gezinme, otomatik kayıt
- `scripts/fixtures.mjs` — test verisini çalışma anında üretir (depoda veri dosyası yok)

## Rapor düzeni
- Üstte mahkeme adı, altında "BİLİRKİŞİ RAPORU"; ardından künye tablosu: DOSYA NO, DAVACI, DAVACI VEKİLİ, DAVALI, DAVALI VEKİLİ, DAVA TARİHİ, DAVA KONUSU, GÖREVLENDİRME TARİHİ, VERİLEN SÜRE, RAPOR TARİHİ.
- Bölümler: 1. Görevlendirme Konusu, 2. İnceleme Materyali, 3. Bulgular, 4. Sonuç. Sınırlılık uyarısı Sonuç içinde kalır.
- Tüm veri tablolarında ilk sütun sıra numarası (#); künye tablosu numarasız.
- İnceleme materyali tablosu: #, Kaynak / Dosya, Telefon, Operatör, Kayıt, İlk, Son; mükerrer varsa Kayıt (ham) ve Kayıt (tekrarsız) yan yana; altında SHA-256 satırı. Aynı SHA-256 özetini taşıyan dosyalar ayrıca uyarı olarak yazılır; bu dosyalar arasında tekilleştirme yapılmaz.
- Tablolar: Times New Roman 9 punto, metin #666666, başlık zemin rengi yok, ince #BFC8D2 kenarlık, sola dayalı + dikey orta.
- Sütun genişlikleri içeriğe göre hesaplanır (fitColumns, metin genişliği tahmini); tablo sayfa genişliğini kullanır.
- İnceleme materyali tablosunda dosya adı sütunu esnektir (flex: 1); diğer sütunlar tek satıra sığacak genişlik alır. Mükerrerler tek sayıldığında kayıt sütununun başlığı "Kayıt (tekrarsız)" olur.
- Bölüm başlıkları siyah 11 punto, kalın, büyük harf; 3.x altındaki alt başlıklar siyah 10 punto; yalnızca "3.x numara · operatör" başlıkları #1F4E78.
- Alt başlıkların açıklaması tablonun/grafiğin altında, 8 punto #666666 tablo açıklaması olarak durur.
- Tablo içi yazılar siyah (11 punto gövde #666666'dır).
- Bulgular ekranında “Telefon bazında döküm” sekmeleri dosya + hat bazındadır; aynı dosyadaki her hat ayrı sekme olur. Her hat kartı, açıklama metninin altında raporla aynı sayı tablosunu (# · Toplam kayıt · Arama · SMS · Veri · Gece · Uzun) gösterir.
- Her iki raporda da sayfa kenar boşlukları dar tutulur (üst/alt 900, sağ/sol 850 twips) ve tablolar kalan metin genişliğini (10206 twips) tam doldurur.
- Ayrıntılı döküm ayrı DOCX'tir: künye + kriter satırı, hat başlığı (numara/operatör) ve dosya adı, sayı tablosu, en çok konuşulan N numara, numara bazında döküm (ilk N), ilk N dışındaki numaralarla gece görüşmeleri ve numara dökümüne girmeyen veri/diğer kayıtları. Her numara grubunun üstünde "S — Numara: …" satırı bulunur; S her bölümde 1'den başlayan sıradır. İlk N bölümünde "— N kayıt (A Arama, S SMS[, V Veri]) · Toplam D sn", gece bölümünde "— N Gece Kaydı (A Arama, S SMS) · Toplam D sn" yazar.
- En Çok Konuşulan N Numara tablosu da 8 punto, sayfa genişliğinde ve ince satırlıdır; "#" sütunu 1'den başlayan sıradır. Sütunlar: # · Numara · Arama · SMS · Veri · Toplam sn · Gece (Arama / SMS) · Uzun · İlk · Son. Ana raporda da aynı sütunlar kullanılır; numara varsa en fazla ilk N gösterilir.
- Tablo başlık satırları açık mavi zeminlidir (`DEEBF7`); dökümdeki hat başlığı ("1 — Telefon: … Operatör: …") arka plansız, koyu mavi (`1F4E78`) yazıdır.
- Bulgular (Toplam kayıt · Arama · SMS · Veri · Gece · Uzun) tablosu her iki raporda da ince satırlıdır.
- Rapor, kayıtların yalnızca giden yönlü olması hâlinde bunu ve hücre/IMEI/IMSI/konum alanlarının bulunmadığını inceleme materyali altında yazar; kaynakların mahkeme dosyasından alındığını belirtir.
- Döküm tabloları 8 punto, sayfa genişliğinde ve dar satırlıdır; EK-1 ve EK-2 tablolarında ortak 184 twips sabit satır yüksekliği kullanılır: # · Numara · Tür · Tarih · Saat · Süre (sn) · Görüşme aralığı · Gece · Uzun. Aynı hat birden çok dosyadan geliyorsa EK-1 döküm tablolarına "Dosya" sütunu eklenir. "#" sütunu yüklenen dosyanın veri sırasıdır (başlık satırı sayılmaz); numara grubu başlığındaki sayı ise hat içinde 1'den başlayan sıradır. Görüşme aralığı yalnızca arama kayıtlarında doludur; SMS, veri ve diğer kayıtlarda "—" yazar. Gece kaydı yumuşak kırmızı zemin (FFD9D9), uzun görüşme sarı zemin (FFF2CC) ile gösterilir; yazılar siyahtır.
- EK-2 Mükerrer Kayıtlar Listesi'nde tekrar grupları "Grup 1", "Grup 2" biçiminde numaralanır; "#" liste sırası, "Satır" ise dosyadaki satır numarasıdır. Dosya özeti # · Dosya · Dosyada yazan · Okunan · Tekrarsız · Tekrar eden · Okunamayan sütunlarını kullanır. "Dosya" sütunu yalnızca aynı hatta birden fazla dosyadan mükerrer satır geliyorsa gösterilir; tek dosyada sütun yer almaz. Hat başlığının altındaki dosya satırı yalnızca tekrar eden satırların dosyalarını "Tekrar eden dosya(lar)" olarak gösterir.
- EK-2 dosya özeti sade dille beş sayı verir: "Dosyada yazan", "Okunan", "Tekrarsız", "Tekrar eden", "Okunamayan". Dosyada kayıt sayısı yazmıyorsa "Yazmıyor" yazar. Bölüm başlıkları "TEKRAR EDEN SATIRLAR (MÜKERRER)" ve "OKUNAMAYAN SATIRLAR"dır. Aynı sade dil Bulgular ekranındaki "Tekrar eden kayıtlar (mükerrer)" kartında da kullanılır; teknik okuma ayrıntıları "Ayrıntılar" altında kalır.
- Mükerrer sayısı metinlerinde "fazladan satır" esas alınır: "N satır fazladır; bu satırlar tek kayıt sayılmıştır." EK-2'de grup başına toplam satır ve fazla satır ayrıca yazılır.
- Dosyada "TARİH ARALIĞI" veya "SORGULANAN TARİH ARALIĞI" yazıyorsa rapor "Dosyada bildirilen tarih aralığı …" cümlesini kullanır; yoksa kayıtların ilk/son tarihi yazılır. Birden çok dosyanın bildirdiği aralıklar farklıysa tek bir ortak aralık iddia edilmez; her dosyanın aralığı kendi bölümünde gösterilir. Bu cümle ana raporda Bulgular ve Sonuç'ta, EK-1'de hat bölümünde, EK-2'de dosya özetinin altında yer alır; üstyazı bir sunuş yazısı olduğu için tarih aralığı içermez.
- Ana raporun ek listesi EK-1'in tüm kapsamını anar: en fazla ilk N numara, gece dışı numaralar ve numara dökümüne girmeyen veri/diğer kayıtlar.
- DOCX belge özelliklerinde EK-1 "Ayrıntılı Görüşme Listesi"; EK-2 mükerrer varsa "Mükerrer Kayıtlar Listesi", yoksa "Mükerrer Kayıt Kontrol Listesi" başlığını kullanır.
- Gövde metni iki yana yaslı (JUSTIFY), 11 punto, #666666.
- Mahkeme adı ve rapor başlığı siyah ve büyük harf (rapor başlığı 12 punto); açıklama notları 8 punto, düz (italik değil).
- Künye, 1. ve 2. bölüm akış içinde; Bulgular'da her hat bölümü ve 4. Sonuç yeni sayfada başlar. Bir dosyada birden çok hat varsa her hat ayrı bölüm olur; aynı hat farklı dosyalarda da ayrı bölümde kalır. Hat bölümü başlığı "numara · operatör" (tek dosyada numarasız, çok dosyada 3.x) her zaman yazılır. Künye tablosunda zemin yok, sütunlar %30/%70.
- Başla ekranında "Alınan dosyalar" kartından dosya Kaldır (onaylı) ile silinebilir; kayıtlar da silinir.
- "Rapor ve ekleri indir" kartındaki "Anonim raporu ve eklerini indir (ZIP)" üç DOCX üretir: ana rapor, EK-1 ve EK-2. Kişi adları, mahkeme, dosya no, numaralar ve dosya adları gizlenir; tarihler 364 gün geriye kaydırılır; dosya adları Dosya-1, Dosya-2… olur; SHA-256 özetleri anonim kopyaya göre yeniden üretilir; operatör adları korunur.
- Sonda tablo yok; sağa dayalı satırlar: rapor tarihi, bilirkişi adı soyadı, unvanı; Sicil No ve Ek alan doluysa bunların altına eklenir. Bu imza bloğu ana rapor, EK-1, EK-2 ve üstyazıda aynıdır.
- Başla ve Bulgular indirme alanlarında sıra: Rapor, Ayrıntılı liste, Mükerrer kayıt listesi, Üstyazı.
- Künye alanları Başla ekranında girilir; `CaseInfo` alanları bu sıraya göre adlandırılır.

## Sürümleme
- Sürüm `ana.küçük.derleme` (örn. `0.1.24`); derleme numarası `git rev-list --count HEAD`, yani her commit'te artar.
- `ana.küçük` `package.json` içinde elle yükseltilir; derleme numarası elle yazılmaz.
- `vite.config.ts` sürümü `__APP_VERSION__` olarak gömer; arayüzde `src/lib/version.ts` üzerinden okunur.
- Deploy iş akışı `fetch-depth: 0` ile tam geçmişi çeker; aksi hâlde derleme numarası 1 çıkar.

## Kurallar
- Arayüz ve rapor dili Türkçe, TDK yazımına uygun.
- Hukuki nitelendirme, kimlik iddiası, kesin konum iddiası üretilmez.
- Her raporda sınırlılık uyarısı bulunur; kayıtların doğruluğunun sunulan dosyaya bağlı olduğu ve operatör bilgisinin dosyada belirtildiği/seçildiği şekilde gösterildiği yazılır.
- Mahkeme adı boşsa rapor başlığında "SAYIN HÂKİMLİĞE" kullanılır; EK künyelerinde boş mahkeme satırı yazılmaz.
- Ham delil değiştirilmez; SHA-256 ile mühürlenir.
- Sır/anahtar/kişisel veri commit edilmez.
- Yeni özellikte önce kıran test, sonra uygulama.
- Değişiklik tamamlanınca commit et ve `origin/main` dalına push et; yayına alma için onay sorma.
- Bulgular ekranında “Genel özet” ve “Telefon bazında döküm” üstte ve açık gelir; “Kontrol” ve “Anonim örnek” varsayılan kapalı açılır kartlardır (`Card collapsible`).

## Bilinen sınırlar
- PDF’ten kayıt çıkmazsa Excel/CSV önerilir; çok karmaşık düzenlerde metin elle düzeltilebilir.
- Dosyanın (Excel/CSV/PDF) bildirdiği kayıt sayısı (`TESPİT EDİLEN KAYIT SAYISI`, `BİLDİRİLEN KAYIT SAYISI`, `TOPLAM KAYIT` gibi) okunur ve okunan kayıt sayısıyla karşılaştırılır; fark varsa uyarı çıkar. Dosyada böyle bir sayı yoksa EK-2’de `—` gösterilir.
- Birebir tekrar eden satırlar sayılır ve uyarı olarak gösterilir; raporda ayrı bölüm açılır.
- Aynı hizada yazılan iki kayıt tek satıra düşerse `splitMergedRecords` y konumuna göre ayırır; ayrılamazsa sayfa uyarısı çıkar.
- Sayfa başına okuma sayıları (`pageStats`) ve metindeki veri satırı sayısı (`textRows`) kullanıcıya gösterilir.
- Tek sayma, yalnızca “mükerrer kayıtları raporda ayrı bölümde göster” tiki açıkken uygulanır (`dedupeActive` = `dedupeDuplicates && listDuplicates`); tik kapalıyken sayımlar ham satırlarla uyuşur ve raporda/ekte mükerrer bilgisi geçmez. Ham dosya değişmez.
- OCR doğruluğu taranmış belge kalitesine bağlıdır.
- Şifreli `.xls` (BIFF) desteği deneyseldir.
- Güncelleme sonrası ilk açılışta bir kez yenileme gerekebilir; sonraki sürümlerde bildirim çıkar.
