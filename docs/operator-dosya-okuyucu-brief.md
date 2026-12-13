# Operatör Döküm Dosyası Okuyucu — Görev Tanımı

Bu belge başka bir ajanın sıfırdan küçük bir araç yazması için hazırlandı.
Amaç deneyimi aktarmak; kod kopyalamak değil.

## 1. Amaç

Tek iş: operatör döküm dosyalarını okuyup **tek tip kayıt listesi** üretmek.

Kapsam dışı: rapor üretimi, grafik, ısı haritası, arayüz, yorum, hukuki değerlendirme.

## 2. Girdi

| Tür | Durum |
|---|---|
| `.xlsx`, `.csv` | Ana yol, güvenilir |
| `.xls` (BIFF) | Desteklenir, kenar durumları deneysel |
| Metin tabanlı `.pdf` | Ana yol, heuristik (bkz. bölüm 5) |
| Taranmış `.pdf` | Son çare, OCR (Tesseract, `tur`) |
| Şifreli `.xlsx` | Parola ile açılır (ECMA-376 Agile) |

## 3. Çıktı

Her satır bir kayıt:

```json
{
  "kaynak": "dosya.pdf",
  "sayfa": 13,
  "satir": 7,
  "tip_kodu": "14",
  "tur": "sesli",
  "arayan": "05000002001",
  "aranan": "05000003001",
  "yon": "MO",
  "baslangic": "2024-02-10T13:22:03+03:00",
  "sure_sn": 1040,
  "ham_satir": "14 5393836389 905302351283 10/02/2024 13:22:03 1040",
  "uyari": []
}
```

Dosya bazında özet:

- `bildirilen_kayit_sayisi` (dosyanın kendi bildirimi, varsa)
- `okunan_satir`
- `atlanan_satir[]` (satır no, sebep, ham içerik)
- `sayfa_tablosu[]` (sayfa, satır, tarihli satır, veri satırı, ilk kayıt, son kayıt)

## 4. Dosya biçimleri — gözlenen gerçekler

### 4.1 PDF döküm

- Metin gömülüdür; OCR gerekmez.
- Sütunlar: `TİP`, `ARAYAN`, `ARANAN`, `YÖNLENDİRME`, `TARİH/SAAT`, `SÜRE`.
- **Başlık satırı yalnız ilk sayfadadır.** Sonraki sayfalarda yoktur.
- `YÖNLENDİRME` çoğu satırda boştur; bu yüzden veri satırı başlıktan bir hücre eksik gelir.
- `SÜRE` sağa yaslıdır; 1–4 hanede x konumu kayar.
- Altbilgi: `Sayfa N`.
- Son sayfa: lejant (TİP kodlarını açıklayan 3–5 satır), veri değildir.
- İlk sayfa üstünde bilgi bloğu: `ARAMA NO`, `ARAMA KRİTERİ`, `SORGULANAN TARİH ARALIĞI`, `TESPİT EDİLEN KAYIT SAYISI`.
- Türkçe karakterler bazen ASCII'ye düşer (`TARIH ARALIGI`); iki yazımı da tanı.

### 4.2 Excel / CSV

- Tablo üstünde 1–3 satırlık serbest başlık bloğu (etiket + değer).
- Sonra tablo başlığı, sonra veri, sonra 1–3 lejant satırı.
- Bazı dosyalarda kayıt sayısı bildirimi bulunur.
- Şifreli dosyada parola sorulmalı; yanlış parola ayrı hata olarak bildirilmeli.

### 4.3 Taranmış PDF

- OCR son çare. Sütun konumu güvenilmez.
- OCR sonrası mutlaka sayfa tablosu ile sayım kontrolü yap.

## 5. Ayrıştırma kuralları

Sırayla uygula. Her madde sahada bir hatadan doğdu.

1. PDF metin parçalarını y konumuna göre satıra grupla (tolerans ±2 pt), sonra x'e göre sırala.
2. Sütun merkezlerini başlık satırından al. Başlık yoksa en çok hücreli veri satırından al.
3. Başlık her sayfada olmadığı için her sayfayı ayrı çöz. Başlıkla aynı olan satırı **yalnız gerçek başlık bulunduysa** at; yoksa o satır veridir.
4. Eksik hücre: boşluk satır sonunda olmayabilir. Her konumu dene; tarih, numara ve süre sütunlarına en iyi oturan yerleşimi seç.
5. Sayfa sonu bölünmesi: tarih bir satırda, numaralar sonraki satırda/sayfada kalırsa birleştir.
6. Aynı hizada iki kayıt: y ile ayrılamaz. Her hücredeki parça sayısına göre böl.
7. Sağa yaslı süre: sütun merkezi kayar; en yakın merkez + içerik kontrolü birlikte kullan.
8. Tarih ve saat ayrı hücre olabilir; `17/09/2023 11:50:46` biçimi de olabilir.
9. TİP kodu (14, 90 gibi) süre sanılmamalı.
10. Bilgi, lejant ve altbilgi satırlarını veri sayma: `ARALIĞI`/`ARALIGI`, `ARAMA KRİTERİ`/`KRITERI`, `TESPİT EDİLEN KAYIT SAYISI`, `Sayfa N`, tek hücreli uzun metinler.
11. Birebir aynı satırlar dosyada gerçekten tekrar edebilir. Silme; say ve işaretle. Temizlik yalnız aynı dosya içinde yapılır.
12. Bildirilen kayıt sayısı ile okunan satır sayısını karşılaştır. Farkı atlanan satırlarla birlikte bildir.

## 6. TİP kodu sözlüğü

| Kod | Tür | Yön |
|---|---|---|
| 01 / 02 | Sesli | MO / MT |
| 10, 30 | Sesli (telefon) | — |
| 11 | Sesli (ödemeli) | — |
| 12 | Sesli (konuş gönder) | — |
| 14, 16, 17 | Sesli (4.5G / VoWiFi) | MO |
| 18, 19, 20, 21 | Sesli | MT |
| 23, 33 | Sesli (video) | — |
| 25, 35 | Sesli (dolaşım) | — |
| 40, 41, 43 | Sesli (yönlendirme) | — |
| 92, 110 | Sesli | — |
| 31 | SMS | SMS-MO |
| 26 / 36 | SMS (yurt dışı) | SMS-MT / SMS-MO |
| 32, 24, 34 | SMS | — |
| 50–55 | MMS | — |
| 80, 81, 86, 90, 95, 96, 120, 136, 138 | SMS | — |
| 46, 56, 91, 100 | Diğer | — |

Metin karşılıkları: `MO`, `MT`, `SMS-MO`, `SMS-MT`, `ses`, `arama`, `sms`, `mms`, `mesaj`, `gprs`, `veri`, `data`, `wap`.

## 7. Numara ve operatör

Numara normalizasyonu: `905xxxxxxxxx` → `05xxxxxxxxx`, `5xxxxxxxxx` → `05xxxxxxxxx`. Hedef: 11 hane, `05` ile başlar.

| Ön ek | Operatör |
|---|---|
| 500–509 | Türk Telekom |
| 516, 530–539, 561 | Turkcell |
| 540–549 | Vodafone |
| 550–559 | Türk Telekom |

Yön kuralı: gelen (MT) kayıtta `ARANAN` hattın kendisidir; karşı taraf `ARAYAN` olur.

## 8. Doğrulama yöntemi

En işe yarayan araç **sayfa tablosudur**. Her sayfa için:

- toplam satır
- tarih içeren satır
- veri satırı
- ilk ve son kayıt zamanı

Beklenen: her sayfa aynı sayıda (ör. 54), ilk ve son sayfa farklı. Bir sayfa bir eksik/fazlaysa hata oradadır. Bu tablo olmadan hata bulmak çok zordur.

İkinci araç: dosyanın bildirdiği kayıt sayısı ile okunan satır sayısı farkı.

Üçüncü araç: okunan ham metni dosya olarak saklamak (sayfa işaretleriyle). Kullanıcı ile aynı metne bakmayı sağlar.

## 9. Test

- Sentetik veri üret (kurgusal numaralar: `0500 000 xx xx`), ama **mutlaka gerçek dosyayla** doğrula. Sentetik test geçiyor demek doğru okuyor demek değildir.
- Kırılma testleri: eksik hücre, sayfa sonu bölünmesi, aynı hizada mükerrer kayıt, sağa yaslı süre, SMS'te süre 0.
- Kabul ölçütü: bildirilen kayıt sayısı = okunan satır sayısı; her sayfa beklenen sayıda; süreler dolu; tarihler artan.

## 10. Yapılmayacaklar

- Hukuki nitelendirme, kimlik veya kesin konum iddiası üretme.
- Ham delili değiştirme; dosyayı SHA-256 ile mühürle.
- Kişisel veriyi depoya, test verisine veya örneğe koyma.
- Rapor ve analiz katmanı bu aracın işi değil.

## 11. Bilinen sınırlar

- Ayrıştırıcı heuristiktir: yeni operatör biçimi yeni kural demektir.
- OCR doğruluğu tarama kalitesine bağlıdır.
- Şifreli `.xls` desteği deneyseldir.
- Çok karmaşık düzenlerde metin elle düzeltilebilir.
