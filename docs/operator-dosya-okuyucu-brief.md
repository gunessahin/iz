# Operatör Döküm Dosyası Okuyucu — Görev Tanımı

Bu belge, sıfırdan küçük bir araç yazacak bir ajan içindir.
Belge bağımsızdır: belirli bir projeye, koda, dosyaya veya kişiye bağlı değildir.
Bütün değerler yer tutucudur.

## 1. Amaç ve kapsam

Tek iş: operatör döküm dosyalarını okuyup **tek tip kayıt listesi** üretmek.

Kapsam dışı: rapor, grafik, arayüz, yorum, hukuki değerlendirme, kimlik veya konum çıkarımı.

## 2. Girdi türleri

| Tür | Durum | Not |
|---|---|---|
| `.xlsx` | Ana yol | Tablo üstünde serbest başlık bloğu olabilir |
| `.csv` | Ana yol | Ayırıcı otomatik seçilmeli |
| `.xls` (BIFF) | Desteklenir | Kenar durumları deneysel |
| `.pdf` (metin gömülü) | Ana yol | Heuristik gerekir, bkz. bölüm 6 |
| `.pdf` (taranmış) | Son çare | OCR, bkz. bölüm 7 |
| Şifreli `.xlsx` / `.xls` | Parola ile | bkz. bölüm 3 |
| Şifreli `.pdf` | Parola ile | bkz. bölüm 3 |
| Parola korumalı `.zip` | Parola ile | bkz. bölüm 3 |

## 3. Şifreli dosyalar

### 3.1 Nasıl tanınır

- Dosya adına güvenilmez. **İlk baytlara bakılır.**
- `D0 CF 11 E0 A1 B1 1A E1` ile başlıyorsa: OLE/CFB kabı. İçinde `EncryptionInfo` ve `EncryptedPackage` akışları varsa dosya şifrelidir (OOXML, ECMA-376).
- `.xls` şifreliyse aynı CFB kabıdır; şifreleme bilgisi `Workbook` akışının başlığındadır.
- PDF şifreliyse `/Encrypt` sözlüğü bulunur; kullanıcı parolası ile açılır.
- ZIP şifreliyse girişlerin başlığında şifreleme bayrağı bulunur.

### 3.2 Şifreleme türleri

| Kap | Yöntem | Not |
|---|---|---|
| OOXML (`.xlsx`) | ECMA-376 Agile | AES-256 + SHA-512; güncel varsayılan |
| OOXML (`.xlsx`) | ECMA-376 Standard | AES-128 + SHA-1; eski |
| OOXML (`.xlsx`) | Standart (CryptoAPI) | AES/RC4; eski |
| BIFF (`.xls`) | RC4 / RC4-CryptoAPI | Deneysel |
| BIFF (`.xls`) | XOR obfuscation | Çok eski; güvenlik sağlamaz |
| PDF | Standard security handler | RC4, AES-128, AES-256 |
| ZIP | ZipCrypto veya AES | İki ayrı yöntem |

### 3.3 Davranış kuralları

1. Parola istenmeli. Parola asla dosyaya, günlüğe veya çıktıya yazılmamalı.
2. Parola yanlışsa "parola hatalı" hatası verilmeli; bozuk dosya hatasından ayrılmalı.
3. Şifre çözümü bellek içinde yapılmalı; çözülmüş kopya diske yazılmamalı.
4. Parola yoksa veya bilinmiyorsa dosya atlanmalı; diğer dosyaların okunması sürmeli.
5. Dosyanın kendisi değiştirilmemeli; özgün dosyanın özeti (hash) alınmalı.
6. Şifreli PDF'te yalnız sahibi parolası olan dosyalarda kısıt olabilir; kullanıcı parolası ile metin okunabiliyorsa okunur.

## 4. Çıktı

Her satır bir kayıt. Değerler yer tutucudur; biçimler bağlayıcıdır.

```json
{
  "kaynak": "<dosya adı>",
  "sayfa": "<sayfa no veya boş>",
  "satir": "<kaynak satır no>",
  "tip_kodu": "<ham kod>",
  "tur": "sesli | sms | veri | diger",
  "arayan": "<normalize numara>",
  "aranan": "<normalize numara>",
  "yon": "MO | MT | SMS-MO | SMS-MT | bilinmiyor",
  "baslangic": "YYYY-MM-DDThh:mm:ss+TZ",
  "sure_sn": "<tam sayı; yoksa boş>",
  "ham_satir": "<okunan satır aynen>",
  "uyari": []
}
```

Dosya bazında özet:

- `bildirilen_kayit_sayisi` — dosyanın kendi bildirimi (varsa)
- `okunan_satir` — okunan veri satırı sayısı
- `atlanan_satir[]` — satır no, sebep, ham içerik
- `sayfa_tablosu[]` — sayfa, satır, tarihli satır, veri satırı, ilk kayıt, son kayıt

## 5. Düz metin tablo dosyaları

- Tablonun üstünde 1–3 satırlık serbest başlık bloğu olabilir (etiket + değer çiftleri).
- Başlık bloğundan sonra tablo başlığı, sonra veri satırları gelir.
- Veriden sonra 1–3 satır açıklama/lejant olabilir; bunlar veri değildir.
- Bazı dosyalarda kayıt sayısı bildirimi bulunur; okunan satırla karşılaştırılmalı.
- Ayırıcı (sekme, noktalı virgül, virgül, çoklu boşluk) içerikten seçilmeli.
- Sayı hücreleri metin olarak da gelebilir; baştaki sıfır korunmalı.

## 6. PDF döküm biçimi

- Metin gömülüdür; OCR gerekmez.
- Tipik sütunlar: tip kodu, arayan, aranan, yönlendirme, tarih/saat, süre.
- **Başlık satırı yalnız ilk sayfada olabilir.** Sonraki sayfalarda bulunmayabilir.
- Yönlendirme sütunu çoğu satırda boştur; bu yüzden veri satırı başlıktan bir hücre eksik gelir.
- Süre sütunu sağa yaslı olabilir; hane sayısı değiştikçe konumu kayar.
- Sayfa altbilgisi (sayfa numarası) ve son sayfada kod açıklamaları bulunur; veri değildir.
- İlk sayfada bilgi bloğu olabilir: abone numarası, arama kriteri, sorgulanan tarih aralığı, bildirilen kayıt sayısı.
- Türkçe karakterler bazen ASCII'ye düşer; iki yazım da tanınmalı.

## 7. Taranmış PDF

- OCR son çaredir; sütun konumu güvenilmez.
- Dil paketi belge diline göre seçilmeli.
- OCR sonrası sayfa tablosu ile sayım kontrolü zorunludur.

## 8. Ayrıştırma kuralları

Sırayla uygulanır. Her madde bir hata sınıfına karşılık gelir.

1. PDF metin parçalarını dikey konuma göre satıra grupla (küçük tolerans), sonra yatay konuma göre sırala.
2. Sütun konumlarını başlık satırından çıkar. Başlık yoksa en çok hücreli veri satırından çıkar.
3. Sayfaları ayrı çöz. Başlıkla aynı olan satırı **yalnız gerçek başlık bulunduysa** at; bulunmadıysa o satır veridir.
4. Eksik hücre: boşluk satır sonunda olmayabilir. Her konumu dene; tarih, numara ve süre sütunlarına en iyi oturan yerleşimi seç.
5. Sayfa sonu bölünmesi: tarih bir satırda, numaralar sonraki satırda kalırsa birleştir.
6. Aynı hizada iki kayıt: dikey konumla ayrılamaz. Hücre başına parça sayısına göre böl.
7. Sağa yaslı süre: sütun merkezi kayar; konum ve içerik birlikte değerlendirilir.
8. Tarih ve saat ayrı hücre olabilir; tek hücrede de olabilir.
9. Tip kodu süre sanılmamalı.
10. Bilgi, açıklama ve altbilgi satırlarını veri sayma: tarih aralığı, arama kriteri, bildirilen kayıt sayısı, sayfa numarası, tek hücreli uzun metinler.
11. Birebir aynı satırlar gerçekten tekrar edebilir. Silme; say ve işaretle. Tekrar temizliği yalnız aynı dosya içinde yapılır.
12. Bildirilen kayıt sayısı ile okunan satır sayısını karşılaştır; farkı atlanan satırlarla birlikte bildir.

## 9. Kod sözlüğü

Kodlar kuruma göre değişebilir. Aşağıdaki tablo genel bir başlangıçtır; her kurumun kendi sözlüğü tutulmalı.

| Kod grubu | Anlam |
|---|---|
| Sesli arama kodları | Sesli görüşme; yön kodu ile birlikte gelen/giden |
| SMS kodları | Kısa mesaj; yurt içi ve yurt dışı ayrımı olabilir |
| MMS kodları | Multimedya mesajı; genelde SMS gibi işlenir |
| Veri kodları | Veri oturumu |
| Yönlendirme kodları | Yönlendirilmiş arama |
| Diğer | Tanımsız veya hizmet kaydı |

Kural: kod sözlüğü veri dosyasında açıklanıyorsa (lejant satırları) önce o okunur; yoksa yerleşik sözlük kullanılır.

## 10. Numara ve operatör

Numara normalizasyonu:

- Ülke kodu ile başlayan 12 haneli değer → baştaki ülke kodu atılır, `0` eklenir.
- `0` ile başlayan 11 hane → olduğu gibi bırakılır.
- `5` ile başlayan 10 hane → başına `0` eklenir.
- Diğer uzunluklar → dokunulmaz, uyarı üretilir.

Operatör eşlemesi: numara ön eki aralıklarına göre bir tablo tutulur. Tablo ulusal numara planından alınır ve sürüm tarihiyle saklanır. Örnek yapı:

| Ön ek aralığı | Operatör |
|---|---|
| `<aralık>` | `<operatör>` |
| `<aralık>` | `<operatör>` |

Yön kuralı: gelen (MT) kayıtta aranan numara hattın kendisidir; karşı taraf arayan numaradır.

## 11. Doğrulama yöntemi

En işe yarayan araç **sayfa tablosudur**. Her sayfa için:

- toplam satır
- tarih içeren satır
- veri satırı
- ilk ve son kayıt zamanı

Beklenen: ara sayfalar aynı sayıda, ilk ve son sayfa farklı. Bir sayfa bir eksik veya fazlaysa hata oradadır.

İkinci araç: dosyanın bildirdiği kayıt sayısı ile okunan satır sayısı farkı.

Üçüncü araç: okunan ham metni sayfa işaretleriyle saklamak. Aynı metne bakmayı sağlar.

## 12. Test

- Sentetik veri üret; bütün numaralar ve tarihler kurgusal olsun.
- Sentetik testin geçmesi doğru okunduğu anlamına gelmez; gerçek dosyayla doğrula.
- Kırılma testleri: eksik hücre, sayfa sonu bölünmesi, aynı hizada mükerrer kayıt, sağa yaslı süre, mesaj kaydında süre sıfır, şifreli dosyada yanlış parola.
- Kabul ölçütü: bildirilen kayıt sayısı = okunan satır sayısı; her sayfa beklenen sayıda; süreler dolu; tarihler artan.

## 13. Yapılmayacaklar

- Hukuki nitelendirme, kimlik veya kesin konum iddiası üretme.
- Ham delili değiştirme; dosyanın özetini (hash) al ve sakla.
- Parolayı, kişisel veriyi veya gerçek dökümü örneğe, test verisine, depoya koyma.
- Rapor ve analiz katmanı bu aracın işi değildir.

## 14. Bilinen sınırlar

- Ayrıştırıcı heuristiktir: yeni biçim yeni kural demektir.
- OCR doğruluğu tarama kalitesine bağlıdır.
- Eski şifreleme türlerinde destek deneyseldir.
- Çok karmaşık düzenlerde metin elle düzeltilebilir.
