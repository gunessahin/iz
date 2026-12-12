# Bilirkişi Rapor Asistanı

Bilirkişinin dosyasını bırakıp kısa bir teknik inceleme raporu indirmesini sağlayan, tarayıcı tabanlı ve çevrimdışı çalışabilen sade bir araç.

- **Beş adım:** bilirkişi bilgileri → dosya künyesi → dosyayı bırak → ölçütler → raporu indir.
- **Dosya türleri:** Excel (.xlsx/.xls), CSV, PDF, görsel (OCR).
- **Otomatik:** dosya okunur, kayıtlar alınır; sütun eşleme ekranı yoktur.
- **Şifreli Excel:** parola bir kez sorulur, saklanmaz.
- **Ölçütler:** listelenecek numara sayısı, gece saat aralığı ve uzun görüşme eşiği seçilir.
- **Bulgular sayfası:** Dosya yüklendikten sonra rapor almadan da analiz görülebilir. Her dosya bir sekme; her sekmede alt sekmeler: tüm kayıtlar, ısı haritası, en çok konuşulan 5 numara, bu numaraların görüşmeleri numaraya göre gruplu (numara, tür, tarih, saat, süre, görüşme aralığı, gece, uzun sütunları), gece görüşmeleri (en çok görüşülen 5 numara hariç; en çok gece görüşmesi yapılan 10 numara + tüm gece numaralarının gruplu kayıtları), en uzun 10 görüşme. Operatör otomatik bulunur, gerekirse seçilerek düzeltilir ve projeyle birlikte saklanır.
- **Sürüm:** Uygulama sürümü `ana.küçük.derleme` biçiminde; derleme numarası git commit sayısından gelir, her push'ta kendiliğinden artar. `ana.küçük` değeri `package.json` içindedir. Sürüm sol alt köşede ve Ayarlar ekranında görünür.
- **Başla ekranı:** Sadece bilgi, dosya ve ölçüt adımları; ısı haritası Başla ekranında gösterilmez, Bulgular sayfasında ve raporda yer alır.
- **Çoklu dosya:** Birden fazla dosya bırakılabilir; her dosya raporda ayrı bölüm olarak kendi bulgu tablosu, ısı haritası, numara tablosu, gece görüşmeleri ve en uzun görüşmeleriyle yer alır. Bölüm başlığı dosyadaki hat numarasını ve numara bloğuna göre operatörü gösterir (numara taşıma nedeniyle güncel operatör farklı olabilir).
- **Rapor düzeni:** üstte mahkeme adı ve altında "BİLİRKİŞİ RAPORU" başlığı; künye (dosya no, davacı, davacı vekili, davalı, davalı vekili, dava tarihi, dava konusu, görevlendirme tarihi, verilen süre, rapor tarihi); **1. Görevlendirme Konusu**, **2. İnceleme Materyali** (dosya adı, numara, operatör, kayıt sayısı, ilk ve son görüşme tarihi; SHA-256 alt satırda), **3. Bulgular** (bulgu tablosu, ısı haritası, en çok görüşülen numaralar, ilk 5 numara dışındaki gece görüşmeleri, en çok konuşma süresi olan 10 kayıt), **4. Sonuç** ve sınırlılık uyarısı. En sonda sağa dayalı olarak rapor tarihi, bilirkişinin adı soyadı ve unvanı yer alır.
- **Isı haritası:** sesli aramaların gün ve saate göre yoğunluğu ekranda ve raporda gösterilir.
- **Rapor:** DOCX; bilirkişinin adı, unvanı, sicili ve ek alanı ile üretilir.
- **Gizlilik:** veriler yalnızca cihazda tutulur; sunucu, telemetri ve uzak API yoktur.
- **Çevrimdışı:** ilk açılıştan sonra internet olmadan çalışır.
- **Güncelleme:** yeni sürüm hazır olduğunda “Yeni sürüm hazır · Yenile” bildirimi çıkar.

## Geliştirme

```bash
npm install
npm run dev        # geliştirme
npm run test       # birim testleri
npm run build      # üretim derlemesi (dist/)
npm run preview    # derlemeyi önizleme
npm run test:field # uçtan uca akış testi (yerel Chromium gerekir)
```

## Örnek dosyalar

`public/samples/` altındadır; kurgusaldır:

- `ornek-veri.xlsx` — 380 kayıtlık örnek
- `ornek-veri-sifreli.xlsx` — aynı dosyanın parola korumalı sürümü (parola `1234`)
- `ornek-veri.pdf` — 3 kayıtlık PDF örneği

## Yayın

`main` dalına push, GitHub Actions ile test + derleme yapar ve `gh-pages` dalına yayınlar. Pages kaynağı `gh-pages` dalıdır.

## Sınırlılıklar

- PDF’ten kayıt çıkmazsa Excel/CSV önerilir.
- OCR kalitesi taranmış belge kalitesine bağlıdır.
- Rapor bilirkişi tarafından gözden geçirilip imzalanmalıdır.
