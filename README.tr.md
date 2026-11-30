# Mateless

**Bu taraf hâlâ mat edebilir mi?** Mateless bu soruyu bir satranç oyununun her hamlesinden sonra,
iki taraf için de cevaplıyor ve cevabı saklıyor: mat edemeyeceği ispatlanan taraf oyunun geri
kalanında da mat edemez. FIDE kuralları bu soruyu üç anda soruyor:

- **süre bitimi** (FIDE 6.9): süresi biten oyuncu kaybeder; ama rakip hiçbir yasal hamle
  dizisiyle mat edemiyorsa oyun berabere biter;
- **terk** (FIDE 5.1.2): aynı soru, aynı cevap;
- **ölü pozisyon** (FIDE 5.2.2): iki taraf da mat edemiyorsa oyun o an berabere biter.

Mateless bir kütüphane (JavaScript, Rust, WebAssembly; bağımlılık yok) ve bir hakem sayfası.
**Sağlam ama eksik**: ispatı olmadan hiçbir zaman beraberlik demiyor; ispatlayamadığını
platformun kuralına (süresi biten kaybeder) ve oyundan sonra tam bir çözücüye bırakıyor.

**[Site](https://cuneytinann.github.io/Mateless/)** · [English](README.md) ·
[Tasarım](docs/DESIGN.md) · [Sonuçlar](docs/RESULTS.md) ·
[Lichess için: scalachess/](scalachess/)
(belgeler İngilizce)

## Neden önemli: önerilen model

İki katman: biri oyunun içinde, biri oyundan sonra.

**Oyun içinde: hızlı sürüm** (ya da iki kademesiyle tam sürüm), her hamleden sonra, iki taraf için.
Hamle başına maliyeti Rust'ta bir mikrosaniyenin altında, JavaScript'te bir iki mikrosaniye (bir
oyunun iki bayrağı için ~0,35 ve ~1,6 µs, aşağıda). Hakem sayfası, ısınmış haliyle, chasolver'ın
listesi ve `lichess.txt`'nin 270.020 pozisyonunu (204.484 süre kaybı ve gerçek oyunlardan 65.536
pozisyon) bir masaüstü tarayıcıda JavaScript'te 1,8 sn'de yargıladı: FEN okuma ve sayfa dahil pozisyon
başına 6,8 µs. Artık varsayılan olarak WebAssembly'de yargılıyor, iki üç kat hızlı
([docs/RESULTS.md](docs/RESULTS.md)). İspatın kendisi bunun küçük bir kısmı; Rust ve WebAssembly de JavaScript'ten birkaç kat hızlı
(hızlı sürüm, 2 vCPU'lu bir bulut makinesinin tek çekirdeği, aynı 270.020 pozisyon):

| | JavaScript | WebAssembly | Rust |
|---|---|---|---|
| ispat, pozisyon okunmuşken | 0,78 µs | 0,34 µs | 0,16 µs |
| FEN okumayla | 4,4 µs | | 1,0 µs |

Bunun kazandırdığı yalnızca düzelen sonuçlar değil:
- **Ölü pozisyonlar hemen biter** (FIDE 5.2.2): ölmüş bir oyun oynanmaya devam etmez. Lichess'te
  ayda 5.200–5.600 kadar dereceli oyun (Ağustos–Ekim 2026) ancak pozisyonu öldükten sonra, ortanca
  11–12 ply sonra berabere bitti; ayda 23–25 saat kadar saat süresi. Bunların 4.300–4.600'ü kilitti:
  kontrol onları çok sonra bir tekrarda, anlaşmada ya da bayrakta değil, kilitlendikleri anda bitirir.
- **Sonuçlar düzelir.** Hiç mat edemeyecek bir tarafa karşı düşen bayrak ya da terk beraberliktir
  (FIDE 6.9, 5.1.2). chasolver'ın listesinde bunun yerine galibiyet sayılmış 204.484 Lichess oyunu
  var; scalachess #821'den beri hâlâ günde 19 kadar (7 Eylül–31 Ekim 2026'da 1.054), %93'ü kilit; Ağustos
  ve Eylül'de bu türden 170 de terk.

**Oyundan sonra: sınırsız tam sürüm, ay ay.** Oyundaki kontrolün ispatsız bıraktığını (chasolver'ın
listesinde hızlı sürümde 803, tamda 2) ayın oyunlarının üzerinden geçen bir analiz yakalar: üçüncü
kademesi ve gerektiği kadar büyük bir bütçesiyle tam sürüm, arkasında da tam çözücü chasolver.
Yanlış sonuçlandığı bulunan oyunun puanları geri verilir, platformların hile kapatmalarından sonra
zaten yaptığı gibi. Maliyet, buradaki ölçümlerden: Lichess'te bir ay yaklaşık 90 milyon dereceli
oyun (Ağustos ve Eylül 2026'da 181,5 milyon). Üçüncü kademesiyle tam sürüm gerçek oyun
pozisyonlarında Rust'ta pozisyon başına ~15 µs (JavaScript'te ~51 µs) harcıyor; yani bütün bir ayın
son pozisyonları, analizin gerektirdiğinden fazlası (yalnız süreden ya da terkle kazanılan oyunlar
sorulur), tek çekirdekte yarım saatin altında. Hamle sayaçlarıyla, yani araması o zaman 150 ply'a
uzanan 75 hamle ve beşli tekrar kurallarıyla pozisyon başına ~0,95 ms: ~24 çekirdek-saat, bir
sunucunun çekirdeklerinde birkaç saat. Ayın PGN'ini okumak bunun üstüne.

Yani her hamlede ödenen mikrosaniyeler çok daha fazlasını geri kazandırır: bittiğinde biten oyunlar
ve doğru sonuçlar; oyunda, ya da oyundaki kontrolün bıraktığı çok nadir pozisyon için, ondan sonra.

## Bütün yapının bit düzeyinde tespiti

Mateless'in merkezinde bir **kilit dedektörü** var: hiçbir yasal hamle dizisinin açamayacağı
piyon, şah ve fil yapılarını tek bir hamle üretmeden, yaklaşık 90 nanosaniyede tanıyor.

Yapının bütününe bir kerede, bit düzeyinde bakıyor: bir tarafın bütün piyonları tek bir koni, bir
şah tek bir erişim kümesi; 64 bitlik kümeler üzerinde birkaç işlem bütün yapıyı bir sabit noktaya
taşıyor. Bildiğimiz kadarıyla bu, onu türünün en hızlı yöntemi yapıyor: dedektörün arkasındaki
kısa aramayla Mateless, aşağıdaki Lichess verisinin **%99,92'sini** bilinen en yakın yöntemden
**~17–18 kat hızlı** kapsıyor (Rust'a karşı Rust); bu ölçümlerde arama 6 ply ve 100 düğümdü. 26
Kasım 2026'dan beri arama 3 ply ve 10 düğüm: gerçek oyun pozisyonlarında yaklaşık iki kat hızlı,
süre kayıplarında aynı hızda; chasolver'ın 19 Kasım listesinin %99,61'ini (204.484 satırın
203.681'ini; 6 ve 100 ile 204.312'sini) ispatlıyor, aşağıdaki tam sürüm 2'si dışında hepsini,
hakem sayfasının oyun sonrası analiz için 3. kapısıyla hepsini.

Alanın referansı [chasolver](https://github.com/miguel-ambrona/chasolver) (Miguel Ambrona, FUN 2022)
tam bir çözücü: Mateless'in denemediği bestelenmiş problemleri de çözüyor. Mateless böyle bir
çözücünün önüne konan hızlı katman; bir oyun sunucusunun içinde her hamlede çalışacak kadar küçük.

## Hız

Kilitli bir pozisyon **yaklaşık 90 nanosaniyede** ispatlanıyor (Rust; pozisyon önbellekteyken
~60 ns). Gerçek bir oyundan, tahtasında at, kale ya da vezir olan bir pozisyonu kilit dedektörü
**~9 ns'de** eliyor. Merdivenin tamamı Lichess süre bitimi başına ortalama **~0,23 µs**; bir
oyunu izlemek, iki tarafın bayrağı için **hamle başına ~0,35 µs**. Hızlar chasolver'ın temmuz
2026'ya kadarki listesinde (201.060 satır, 50.970 kilit) ölçüldü; ağustos–eylül taramasının
satırları sonradan eklendi.

| | Rust | JavaScript |
|---|---|---|
| kilitli bir pozisyon, ispatıyla | ~60–90 ns | ~0,2–0,8 µs |
| gerçek oyun pozisyonu, kilit dedektörü (tahtada at, kale ya da vezir) | ~9 ns | |
| merdivenin tamamı, Lichess süre bitimi başına (201.060 satır) | ~0,23 µs | ~0,9 µs |
| bir oyunun iki bayrağı, hamle başına | ~0,35 µs | ~1,6 µs |

chasolver'ın hızlı kontrolüne karşı, ikisi de Rust'ta, chasolver'ın kendi derleme ayarlarıyla tek
bir ikili dosyada (pozisyonlar önceden okunuyor, 64'lük parçalar dönüşümlü sırayla, 7 turun
ortancası; `rust/examples/vs_chasolver.rs`):

| küme | pozisyon | chasolver hızlı kontrol | Mateless | oran |
|---|---|---|---|---|
| **kilitli** | 50.970 | 6,46–6,52 µs | 0,093 µs | **~70×** |
| kilitli, yalnızca hesap (512, önbellek sıcak) | 512 | 5,70–5,77 µs | 0,058–0,062 µs | **~93–100×** |
| zorunlu çizgiler | 141.941 | 0,90–0,91 µs | 0,237 µs | ~3,8× |
| malzeme | 8.139 | 0,30 µs | 0,011 µs | ~27× |
| **201.060 Lichess satırının tamamı** | 201.060 | 3,97–4,05 µs | 0,224–0,235 µs | **~17–18×** |
| iki taraf birden, bütün satırlar | 201.060 | 6,52 µs (iki çağrı) | 0,41 µs | **~16×** |
| gerçek oyun pozisyonları (chasolver'ın `lichess.txt`'i, iki taraf) | 131.072 | 2,41 µs | 0,563 µs | ~4,3× |

chasolver 201.060 satırın hepsini, Mateless 201.024'ünü ispatlıyor (tablonun tamamı gibi, 6 ply ve 100 düğümle). Kapsam yalnızca chasolver'ın
listesinde sayılıyor: ağustos–eylül taramasının 3.000 satırı, hem chasolver'ın hem Mateless'in
ispatladığı satırlar olarak seçildi. Tarayıcı aynı motoru
çalıştırıyor: hakem sayfası kilitli bir pozisyonu bir mikrosaniyenin altında ispatlıyor;
WebAssembly bütün ispatlarda JavaScript'ten 2,5–4 kat hızlı. Ayrıntılar ve JavaScript'e karşı
JavaScript karşılaştırmasının neden Mateless'i olduğundan iyi gösterdiği (~85–95×)
[docs/RESULTS.md](docs/RESULTS.md)'de.

## Merdiven

Her hamleden sonra bayrağı hâlâ yerinde olan her taraf bir merdiven çıkıyor. O tarafın bir daha
hiç mat edemeyeceğini ispatlayan ilk basamak bayrağını indiriyor, kalıcı olarak.

| basamak | ne zaman | neyi ispatlıyor | süre (JS; Rust 3–5 kat hızlı) |
|---|---|---|---|
| **1. malzeme testi** | alıştan ya da piyon hamlesinden sonra (aramada: alış ya da terfiden sonra) | mat için malzeme hiç yetmiyor | ~0,1 µs |
| **2. kilit dedektörü** | alıştan, piyon hamlesinden, en passant hakkının düşmesinden ya da şahın piyon şahından çıkmasından sonra | piyon, şah ve fil yapısı hiçbir yasal hamle dizisiyle açılamıyor (tahtada at, kale ya da vezir varsa hemen düşüyor) | ~0,3–0,8 µs |
| **3. Domino araması** | her hamleden sonra | 3 ply ve 10 düğümlük (26 Kasım 2026'ya kadar 6 ve 100) bir helpmate araması mat bulmuyor; her dizi görülmüş bir pozisyonda, statik bir ispatta ya da patta bitiyor | ~1–5 µs |

- **İki bayrak da düştüyse** pozisyon ölü (FIDE 5.2.2): oyun berabere biter.
- **Süre bitince ya da bir taraf terk edince** hesap yapılmaz: rakibin bayrağı düşmüşse
  beraberlik (FIDE 6.9, 5.1.2), düşmemişse kayıp.
- İki taraf tek geçişte inceleniyor: kilit dedektörünün taraftan bağımsız kısmı ve iki aramanın
  yürüyüşü ortak.
- Statik testler yalnızca cevaplarını değiştirebilecek bir hamleden sonra soruluyor
  (`testsAfter`). Bunun için bayraklar bir önceki ply'dan iki şey hatırlıyor: en passant karesi
  var mıydı, sıradaki taraf piyon şahında mıydı. Ply atlanırsa ya da hamle geri alınırsa
  pozisyonun kendisi karar veriyor (yarım hamle sayacı en fazla 1 ise iki test de).
- **Hiçbir hamle sayacı kuralı ispata katılmıyor:** 50 ve 75 hamle kuralları ve tekrarlar dizileri
  yalnızca kısaltır; onları dışarıda bırakmak bir ispatı kaybettirebilir, yanlış bir ispat
  üretemez.

> **Hamle geri alma.** Düşen bir bayrak, o pozisyondan sonra gelen her pozisyon için geçerli.
> Hamle geri almaya izin veren bir platform, oyunun döndüğü ply'la `flags.rewind(ply)` çağırır
> (bir `Game`'de `game.flags.rewind(ply)`; JS, Rust ve WebAssembly'de aynı): o ply'dan sonra
> düşen bayraklar yeniden kalkar.

**Oyun sonu kuralları.** Mateless yalnızca iddia gerektirmeyen bitişlere karar veriyor: mat, pat,
75 hamle kuralı, beşli tekrar ve ölü pozisyon, bu sırayla (FIDE 9.6). Üçlü tekrar (9.2) ve 50 hamle kuralı
(9.3) iddiayla, anlaşmalı beraberlik anlaşmayla olur: bunlar platformun işi. `Game` tekrar
sayısını, her pozisyon kendi yarım hamle sayacını tutuyor.

## Sonuçlar

**Veri.** Miguel Ambrona'nın chasolver projesi, rakip hiçbir zaman mat edemeyecekken süreden
kaybedilmiş dereceli Lichess oyunlarını topluyor ve CSV dosyaları olarak
[chasolver.org/unfair-games](https://chasolver.org/unfair-games) adresinde yayımlıyor: 19 Kasım 2026
listesinde 31 Ekim 2026'ya kadar 204.484 oyun var, hepsi yanlış sonuçlanmış. İki sınıf Lichess'te
artık görülmüyor: malzeme (8.139 satır, sonuncusu 2020'de; Lichess bunu o sıralarda düzeltmiş) ve
sunucu patları (464 satır; kısa süreli bir hata: süresi biten tarafın yasal hamlesi yoktu, oyun
zaten bitmişti). Listenin ağustos ve eylül satırları, oyunu oyununa, Lichess'in aylık
veritabanlarında yaptığımız kendi taramamızın (181,5 milyon dereceli oyun) 2.830 süre kaybıyla aynı.
204.484 satır, Mateless'in sınıflamasıyla, araması varsayılanında, 3 ply ve 10 düğümle (JS, Rust ve
WebAssembly her satırda aynı cevabı veriyor):

| sınıf | satır | pay | Lichess bugün berabere veriyor (scalachess 18.1.0) | oyun içinde kilit kontrolü (in-game) | bayrakta kilit kontrolü (a-lock) |
|---|---|---|---|---|---|
| malzeme | 8.139 | %4,0 | 8.139 | 8.139 | 8.139 |
| **kilitli pozisyonlar** (kilit dedektörü) | **52.333** | %25,6 | 0 | **52.317** | 52.333 |
| zorunlu çizgiler (Domino araması; sunucu patları da içinde) | 143.209 | %70,0 | 138.128 | 138.128 | 138.353 |
| ispatlanamayan | 803 | %0,39 | 444 | 444 | 444 |
| **hepsi** | **204.484** | | **146.711** (%71,7) | **199.028** (%97,3) | 199.269 (%97,4) |

Lichess bugün zorunlu çizgilerin çoğunu berabere veriyor: scalachess #821 (Ağustos 2026'da
birleşti; veriye göre Lichess'te 6 Eylül'den beri kullanılıyor), lila'nın süre bitince sorduğu
teste bir hamlelik ileri bakış ekledi. Hâlâ kaçırdıkları neredeyse tamamen **kilitli
pozisyonlar**: 57.773 kaçırılan satırın 52.333'ü. 7 Eylül–31 Ekim'de, #821 kullanılırken, 1.054 oyun
yine böyle süreden kaybedildi; 979'u (%93) kilitti.

Lichess için önerilen kilit yaması
([lichess-org/scalachess#916](https://github.com/lichess-org/scalachess/pull/916); #907'nin
yerini aldı) yalnızca kilit dedektörünü (156 satır Scala) iki yerde soruyor; Standart, Chess960 ve
From Position oyunlarında. **Oyun içinde**
[`scalachess/`](scalachess/) klasöründeki `in-game`:
scalachess'in `autoDraw`'unda bir ölü pozisyon kontrolü (FIDE 5.2.2); yarım hamle sayacı 0 ya da 1
iken, yani bir alıştan ya da piyon hamlesinden hemen sonra ve bir hamle sonra, iki taraf için
soruluyor: kilit ancak o anlarda oluşabilir. Oyun kilitlendiği anda berabere bitiyor; yukarıdaki
satırların 52.317'si süre bitmeden önce biterdi; hepsini Lichess bugün kazanç sayıyor, 7 Eylül'den
beri olan 979 da bunların içinde. **Süre bitince ya da bir oyuncu terk
edince** `a-lock`: aynı dedektör bir kez daha, pozisyonda ve #821'in ileri bakışında soruluyor.
Oyun içi kontrolün göremediklerini berabere veriyor: yalnızca bir tarafın kilidi olan 16 satır
(ölü değil: süresi biten taraf hâlâ mat edebilirdi; bu süre bitiminin sorusu, FIDE 6.9) ve kilidin
süre bittikten bir hamle sonra geldiği 225 satır. Toplam: 199.269 satır (%97,4). Yalnızca süre
bitince sorulsaydı ölü bir oyun başka bir yoldan bitene kadar oynanmaya devam ederdi: ağustos ve
eylülde 8.693 berabere oyun, böyle bir kilit oluştuktan sonra ortanca 14 ply daha sürdü. Merdivenin
tamamı, Mateless'in kendisi, 203.681 satırı (%99,61) berabere veriyor; araması 26 Kasım 2026'ya
kadarki varsayılanıyla, 6 ply ve 100 düğümle, o repodaki `c-ladder` yamasında olduğu gibi, 204.312
satırı (%99,92).

Satırların 118.048'inde (%58) son pozisyon zaten ölüydü, iki taraf da mat edemiyordu: FIDE 5.2.2'ye
göre bu oyunlar süre bitmeden önce berabere bitmişti.

Sınıflama [`data/`](data) klasöründe, en yeni oyun en üstte: `timeouts_classified.tsv` (her satır:
oyun kimliği, tarih, sınıf, Lichess bugün, bayrakta `a-lock` ile, ölü pozisyon, `in-game` ile),
`locked_positions.tsv` (30 Eylül'e kadarki 51.776 kilitli pozisyon, mat edemeyen tarafla),
`lichess_2026-08_09.tsv` (taramamızın satırları son pozisyonlarıyla; yanlarında rakip hiçbir zaman
mat edemezken terk edilen 170 oyun: FIDE 5.1.2'ye göre beraberlik, Lichess ise her terki kayıp
sayıyor) ve `lichess_late_ends_2026-08_10.tsv` (ağustos–ekimde pozisyon öldükten sonra berabere
biten 16.061 oyun, 13.312'si kilitte). İspatlanamayan 803 satırın 623'ünde arama 10 düğümlük
bütçesini bitiriyor, 180'inde 3 ply'lık tavanına varıyor. 6 ply ve 100 düğümle 172'si kalıyor.
136'sı hiç oynayamayan, çoğu köşeye kapanmış bir şahın etrafındaki kilitler: onları yalnızca tam
sürümün donmuş şah kuralı ispatlıyor. Kalan 36'sı, hepsi temmuza kadarki listeden: 32'si,
ulaşılabilen pozisyonları arasında pat bulunan kafesler (çoğu köşeye kapanmış bir şah, son piyonu
almak pat getiriyor; 6'sında vezir ya da kale var), 3'ü önü açık bir piyon çifti (bir sütunda bir
beyaz ve bir siyah piyon, aralarında tek boş kare, yapının geri kalanı kilitli), 1'i kendi
piyonlarının arasına kapanmış bir at. Oyundan sonra bir puan iadesinin kapsayacağı şey bunlar ve
platformun kendi kurallarının bıraktıkları: oyun bittikten sonra tam bir çözücü (chasolver) onlara
bakar. Merdivenin tamamıyla bu 204.484 satırda 803 satır (6 ply ve 100 düğümle 172); bugünkü
Lichess'in üstüne yalnızca kilit dedektörüyle 5.456 (yalnızca `in-game`) ya da 5.215 (`a-lock` ve
ikisini birden yapan #916).

**Sağlamlık.** Henüz yazılı bir ispat yok; güçlü test kanıtı var.
- chasolver'ın etiketlerine karşı yanlış beraberlik yok (68.950 etiketli pozisyonu, iki taraf;
  `test/classify.js`). Hamle hamle oynanan ~10.000 oyunda düşen ~5.700 bayrağın hiçbirinde
  chasolver'ın tam çözücüsü mat bulmadı (`test/game_flags_check.js`).
- Kilit dedektörünün fuzz pozisyonlarındaki (chasolver pozisyonlarının mutasyonları ve rastgele
  kilitli yapılar) sertifikalarının hepsine chasolver'ın tam araması "kazanılamaz" diyor: yeni bir
  koşuda 50.000'in 50.000'i (30 Kasım 2026), önceki koşularda 23.001 ve 54.587 (`test/fuzz_lock_gen.js`,
  `rust/examples/oracle.rs`).
- **Değişmez kontrolü** (`test/lock_invariant.js`) hükmü değil gerekçeyi sınıyor: her kilit
  sertifikasından ulaşılabilen pozisyonları dolaşıyor ve her birinin sertifikanın iddiasını
  koruduğunu kontrol ediyor (piyonlar konilerinde, sabit piyonlar yerinde, şahlar ve filler erişim
  kümelerinde, terfi yok, mat yok). Temmuz 2026'ya kadarki 50.699 kilitli pozisyonun hepsinde,
  dolaşılan 267,6 milyon pozisyonda ihlal yok; 50.421'inde ulaşılabilir küme sonuna kadar
  dolaşıldı, bu o pozisyon için bir ispat. Ağustos ve eylülün 1.171 kilidinde (süre kayıpları ve
  terkler) 5,7 milyon pozisyonda ihlal yok, 1.167'si sonuna kadar dolaşıldı.

## Kullanım

**Sayfa.** Bütün site tek dosyada, `index.html`'de: tarayıcıda açılır, kurulum gerekmez. Sitenin ön
sayfası odur, [cuneytinann.github.io/Mateless](https://cuneytinann.github.io/Mateless/); İndir
bağlantısı aynı dosyayı kaydeder, o da internetsiz çalışır (yalnızca yazı tipleri internetten
gelir). Varsayılan dil İngilizce; Türkçe seçilebilir. Yedi sekme:
- **Hakem**: üstte elle kurulan bir tahta (taşlar sürüklenerek konup kaldırılıyor; sıra, rok, geçerken alma,
  yarım hamle sayacı): üstünde ve altında, hemen, her tarafın hâlâ mat edip edemeyeceği; yanında motor ayarları.
  Tahtanın altında PGN oyunları bu ayarlarla (sürüm, hamle ve tekrar kuralları, Chess960) yeniden
  oynanıyor: oyun, kuralların onu bitirdiği hamlede tahtaya geliyor, hamle hamle gezilebiliyor ve bir
  renk hakemin onu nasıl gördüğünü söylüyor: yeşil, sonuç doğru; sarı, sonuç doğru ama kurallar oyunu
  daha önce bitiriyor (ölü pozisyon, hamle kuralı ya da tekrar; sonrasında kaç yarım hamle oynandığı
  da); kırmızı, sonuç yanlış (berabere olması gerekirken süreden ya da terkle kazanılmış, ya da
  kurallar bitirdikten sonra oynanıp başka bir sonuca varmış); gri, yeniden oynanamayan bir PGN ya da
  hiçbir kuralın bitirmediği yarım bir oyun. Yapıştırılan oyunlar yazıldıkça oynanıyor; birden çok oyun
  renge göre süzülebilen bir liste oluyor. Altında bir FEN, CSV ya da TXT pozisyon dosyaları. Her hüküm bir
  skor ve gerekçesiyle (yetersiz materyal, kilitli pozisyon, Domino etkisi, mat bulundu, ispat yok)
  ve ona götüren basamaklarla gösterilir; ölü pozisyonlar işaretlenir; sonuçlar CSV olarak
  indirilir. chasolver'ın, berabere bitmesi gerekirken süreden kaybedilmiş Lichess oyunları
  listeleri ([chasolver.org/unfair-games](https://chasolver.org/unfair-games)) doğrudan bırakılabilir.
  İki sürümden biri seçilebilir: hızlı olan (bu kütüphane, Lichess'e önerilen kurallar) ve tam
  olan (`second-version` dalı, aşağıda), seçilebilir bir hamle sınırı (75 ya da 50 hamle) ve tekrar kuralıyla
  (beşli ya da üçlü) ve Chess960'la (rok onun kurallarıyla, tahtanın rok sütunları bir başlangıç pozisyonunun
  numarasından, 0–959); bir kutu, seçili sürümün kilit dedektörünü tek başına çalıştırıp
  hangi pozisyonları yakaladığını gösteriyor. Aramanın sınırları tahtanın yanındaki motor
  ayarlarında: ilk arama iki sürümde de 3 ply ve 10 düğüm; tam olan, bu arama mat bulmadan
  başarısız olunca, hamle hamle hamlesiz rakibi ve 9 ply ve 5.000 düğümlük ikinci bir kademeyi
  ekliyor, ikisi de ayarlanabilir. 150 ply ve 5.000.000 düğümlük 3. kapı sayfanın kendisinin, oyun
  sonrası analiz için: kutusu işaretlenmedikçe kapalı, mat bulmadan başarısız olan bir merdivenden
  sonra çalışır ve ne sayfanın indirdiği ne de repodaki hiçbir motorda var. Pozisyonlar varsayılan
  olarak WebAssembly'de (sürümün tarayıcı için derlenmiş Rust çevirisi) yargılanıyor: aynı cevaplar,
  düğüm sayılarına kadar; FEN okuma dahil pozisyon başına JavaScript'ten iki üç kat hızlı. Sürümün
  yanındaki seçim onları JavaScript'te (`mateless.js`) yargılatıyor.
- **Kilit dedektörü**: ikinci basamak; önce oyunları oynatan ve her testi tahtada çizen slaytlar:
  soruyu ne tetikliyor (yarım hamle sayacı, bayrak düşmesi ya da terk), kapsamı ne, yapı, cevap,
  tek taraflı kilitler ve hız. Sonra her FEN için geçişleri adım adım gösteren bir
  gezgin; tahtaları tarayıcıda hesaplanıyor ve çizildikçe mateless.js ile denetleniyor.
  Dedektörün kendisi, 20 dilde, oradan `mateless-lock.zip` olarak iniyor.
- **Nasıl çalışır**: algoritmanın yazılı anlatımı; tahtalarla ve sayfanın WebAssembly'sinin
  derlendiği Rust koduyla (sayfa kurulurken `rust/src/`'den alınıyor). İlk bölümü kilit
  dedektörü: Lichess kilitlerinde ne var, at, kale, vezir ve ikiz filler neden dışarıda;
  bitboard'larla piyonlar ve şahlar (alış varsa kilit yok; koniler; duvarlar, sabit piyonlar, şah
  erişimleri ve alım karelerinin sabit noktası; tek duvar, iki yarı); filler (temas,
  mat ağı), geçerken alma ve mat eden hamle; her varsayım ve neden güvenli olduğuyla. Materyal
  testi, Domino etkisi ve tam sürüm ardından gelecek.
- **Kurallar**: FIDE 5.2.2, 6.9 ve 5.1.2; kitap ne diyor, bir algoritma onu nasıl okuyabilir.
- **Lichess taraması**: Lichess'in aylık veritabanlarından birini (`.pgn.zst`) bırak, tarayıcıda,
  bütün çekirdeklerle, dosya açılmadan taransın: kazananın hiç mat edemeyeceği hâlde kazançla
  biten oyunlar ve pozisyon öldükten sonra oynanmaya devam eden beraberlikler, Mateless ve
  chasolver için, CSV dosyaları olarak.
- **chasolver**: Miguel Ambrona'nın chasolver 3.0.0'ının JavaScript çevirisi (resmi değil; MIT),
  ana dalındaki pat süzgeci düzeltmesiyle (11 Kasım 2026) ve aynı süzgece bizim, henüz chasolver'da
  olmayan bir düzeltmemizle: rakip şahın alabileceği taşlar artık onun duvarı sayılmıyor. Bu,
  bildirdiğimiz 57 Lichess oyununda ana dalın hâlâ verdiği 44 yanlış "kazanamaz" hükmünü bitiriyor.
  Tam çözücü; kazanılabilir her pozisyon için bir mat hattı gösterir. Aynı düzeltmeli Rust
  sürümüyle her satırda aynı cevabı verdi: hızlı kontrol 342.559 girdide, tam analiz, mat hatları
  dahil, 138.075 girdide. Hakemdeki "chasolver'a sor" düğmesi pozisyonu ona aktarır.
- **Motor**: bir platform için motor, tarayıcıda hazırlanan bir .zip olarak: dil (JavaScript, Rust
  ya da WebAssembly), sürüm (hızlı ya da tam; tam sürüm 3. kademesiz) ve platformun kendi
  kuralları: merdivenin ne kadarı çalışacak (materyal testi; kilit dedektörüyle; tüm merdiven),
  arama her hamleden sonra mı yoksa yalnızca süre bitince ya da terkte mi çalışacak, hamle ve tekrar
  kuralları (FIDE'deki gibi 50 hamlede iddia ve 75'te otomatik son; 50'de otomatik son; iddia yok;
  üçlü ve beşli tekrar için de aynısı). Motor hiç kırpılmıyor: seçimler bir ayar dosyasına giriyor;
  yanında README, lisans, öz test ve SHA256SUMS (`site/download/builder.js`; `test/package_check.js`
  her dil ve sürümden paketler üretip çalıştırıyor). Aramanın bütçesi bir seçim değil; README
  nerede değiştirileceğini söylüyor.

Sayfa `site/`'tan kuruluyor (her sekmeye bir klasör, bkz. [site/README.md](site/README.md)) ve
motoru gömülü taşıyor; `src/` ya da `site/` değişince:

```sh
node tools/build.js && node tools/build-site.js
```

**Node:**

```js
const E = require('./mateless.js');
const { position } = E.fromFen('8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92');

E.cannotMate(position, E.BLACK);          // true: Siyah'ın süresi bitse bile Beyaz mat edemez (statik)
E.lockCannotMate(position, E.BLACK);      // true: bunu kilit dedektörü ispatlıyor
E.proveCannotBeMated(position, E.BLACK);  // { proven: true, staticProof: true, failure: null, foundBy: null, nodes: 0 }
E.cannotMate2(position, E.FLAGGED_WHITE | E.FLAGGED_BLACK);   // 3: iki taraf da mat edilemez (tek geçişte)
E.proveBoth(position);                    // [Beyaz için, Siyah için]: iki ispat tek geçişte
E.RESULT_NAMES[E.flagVerdict(position, E.BLACK)];   // 'draw on time': süreden beraberlik
E.RESULT_NAMES[E.gameStatus(position)];             // 'dead position': ölü pozisyon, oyun zaten bitmiş

// Hamle hamle oynanan oyun: bayraklar her hamleyi izler, süre bitimi bayraklardan okunur.
const game = new E.Game(E.fromFen('7k/8/8/8/3q4/8/8/7K w - - 0 60').position);
E.RESULT_NAMES[game.status()];                      // 'ongoing': oyun sürüyor
game.neverMates(E.WHITE);                           // true: Beyaz'ın yalnızca şahı var, bayrağı düştü
game.neverMates(E.BLACK);                           // false
E.RESULT_NAMES[game.flagVerdict(E.BLACK)];          // 'draw on time': Siyah'ın süresi biterse beraberlik
E.RESULT_NAMES[game.flagVerdict(E.WHITE)];          // 'black wins on time': Beyaz'ın süresi biterse Siyah kazanır
E.RESULT_NAMES[game.flagVerdict(E.BLACK, { resigned: true })];   // 'draw on resignation': Siyah terk ederse de beraberlik (FIDE 5.1.2)
game.play(E.parseSquare('h1'), E.parseSquare('g2'));   // Beyaz bir daha incelenmez

// Platformun kendi kuralları: oyun ne zaman kendiliğinden biter, ne zaman beraberlik iddia edilebilir,
// merdivenin ne kadarı çalışır (varsayılanlar FIDE'ninkiler ve tüm merdiven).
const g2 = new E.Game(position, { moveRule: 100, repetition: 3, claimMoves: 0, claimRepetition: 0, rungs: 2 });
g2.claimable() & E.Claim.THREEFOLD;                 // oyuncunun şimdi yapabileceği bir iddia (burada yok, kendiliğinden biter)
new E.Game(position, { dominoAtEnd: true });        // arama yalnızca süre bitince ya da terkte

// Kendi oyun nesnesi olan bir platform yalnızca bayrakları tutar: yeni pozisyon ve ply'ı.
const flags = new E.Flags();
flags.update(position, 0);                          // ilk pozisyon (ply 0): iki taraf da kilitli
flags.neverMates(E.WHITE) && flags.neverMates(E.BLACK);   // true: ölü pozisyon
```

`mateless.js` hem klasik `<script>` olarak (`globalThis.Mateless`) hem Node modülü olarak çalışıyor;
`mateless.mjs` aynı tek dosyanın ES modülü hali (`import { fromFen, proveBoth } from
'./mateless.mjs'` ya da `import Mateless from './mateless.mjs'`). Kaynak modüller
(`./src/index.js`) aynı cevapları veriyor ama V8'de ~%10–30 yavaş.

**WebAssembly.** Rust çevirisi `mateless.wasm` olarak derlendi (136 KB); bağımlılıksız köprüsü
`mateless-wasm.js`. Merdivenin tamamını (statik testler, Domino, iki ispat, bir oyunun bayrakları,
perft) ve bütün bir oyunu (`W.Game`: aynı seçenekler, sonuçlar ve iddialar, legal hamleler, FEN)
veriyor, `mateless.js` ile düğüm sayısına kadar aynı cevaplarla (`test/game_check.js` ikisini yan
yana oynatıyor). İspatlar JS'ten ~2,5–4
kat, bir oyunun bayrakları ply başına ~3,2 kat hızlı; yerel Rust bundan da ~1,5–1,9 kat hızlı.
Yeniden derlemek için `node tools/build-wasm.js`.

```js
const W = require('./mateless-wasm.js').instantiate(require('fs').readFileSync('mateless.wasm'));   // tarayıcıda: await MatelessWasm.load('mateless.wasm')
W.proveBoth('8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92');   // [Beyaz için, Siyah için], mateless.js'tekiyle aynı
const flags = new W.Flags();                                // bir oyunun bayrakları
flags.update(fen, ply);                                     // her hamleden sonra, FEN ya da W.fromFen(fen).position ile
```

**Rust** ([rust/README.md](rust/README.md)):

```rust
let pos = mateless::from_fen("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92").unwrap();
let mut search = mateless::Domino::new();
let proof = mateless::prove_cannot_be_mated(&mut search, &pos, mateless::BLACK, mateless::DOMINO_PLY, mateless::DOMINO_BUDGET);
assert!(proof.proven && proof.static_proof);    // kilit dedektörü: Beyaz hiçbir zaman mat edemez

// Platformun kendi kurallarıyla bir oyun (GameOptions::DEFAULT: FIDE'ninkiler, tüm merdiven).
let mut game = mateless::Game::new(&pos, mateless::GameOptions::DEFAULT).unwrap();
let result = game.flag_verdict(mateless::BLACK, false);   // 11: süreden beraberlik
```

**TypeScript.** Tipler motorun yanındaki `mateless.d.ts`'te; TypeScript onları kendiliğinden buluyor:

```ts
import Mateless = require('./mateless');      // ya da: import { fromFen, proveBoth } from './mateless';
const r = Mateless.fromFen('8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92');
if (r.error === undefined) Mateless.proveCannotBeMated(r.position, Mateless.BLACK);   // Proof
```

**FEN okumak.** `fromFen` (`src/fen.js`), dışarıdan gelen her konumun girdiği dış katman; merdiven
onu hiç çağırmaz, onun kabul ettiği bir konumdan yasal hamlelerle ulaşılan konuma ikinci kez
bakmak gerekmez. `{ position, halfmoveGiven, fullmove, fixed, fen }` ya da `{ error, detail }`
döndürür ve hiçbir satranç ya da Chess960 oyununun ulaşamayacağı konumu bilinen gerekli koşullarla
reddeder:

| hata | konum |
|---|---|
| `syntax`, `kings`, `pawnrank` | FEN değil; her tarafta tek şah yok; ilk ya da son yatayda piyon var |
| `oppcheck` | sırası olmayan taraf şah altında (yan yana iki şah da bu sayılır) |
| `pawns`, `pieces` | bir tarafta 8'den fazla piyon ya da 16'dan fazla taş |
| `promo` | başlangıç takımından (bir vezir, iki kale, iki at, her renkte bir fil: fil rengini hiç değiştirmez) eksik piyonların terfiyle olabileceğinden fazla taş |
| `captures` | kendi sütununda olmayan piyonlar: her biri ayrı bir sütundan gelmek için karşı tarafın eksik taşından fazla alma istiyor |
| `checks` | şahları karşı tarafın hiçbir son hamlesi vermiyor: geri alınınca her hamle (hamle, alma, terfi, geçerken alma, rok) sırası gelen tarafı şah altında bırakıyor ya da tahtada olmayan bir taş istiyor (alınan taş ancak tarafının 16'dan az taşı varsa geri gelir, terfi ancak hamle yapanın 8'den az piyonu varsa geri alınır). Yani üçlü şah, tek hamlenin veremeyeceği her çifte şah (iki at, şahtan geçen tek hat üzerinde iki taş, hamle eden taşın hiç durmadığı bir hattan açılan şah, alarak terfi olmadan iki kale), başlangıç yatayından şah çeken piyon, hiçbir yerden gelemeyen taş |

Tek bir okunuşu olan şey reddedilmek yerine düzeltilir ve `fixed`'de adı geçer: tahtanın izin
vermediği rok hakları (`castling`); hiçbir iki kare ilerleyişin bırakmadığı geçerken alma karesi:
yanlış yatay, boş olmayan kareler, 0'dan büyük yarım hamle sayacı ya da ilerleyişin veremeyeceği bir
şah (`en passant`); şahı ancak bir alma ya da piyon hamlesi vermiş olabilecekken 0'dan büyük yarım
hamle sayacı (`halfmove`, 0 yapılır); yarım hamle sayacının gerektirdiğinden küçük hamle numarası
(`fullmove`). `fen`, bunlar düzeltilmiş FEN. Bunlar yalnızca gerekli koşullar: hepsinden geçen bir
konuma da ulaşılamıyor olabilir (bu daha geriye giden bir retro analiz ister).
`fromFen(fen, { strict: false })` yalnızca `syntax`, `kings`, `pawnrank` ve `oppcheck`'i tutar;
bestelenmiş konumlar ve test kümeleri için.

Hiçbir yasal konum reddedilmez ya da değişmez: python-chess'in rastgele oyunlarının, standart ve
Chess960, şahı bol, sundukları her çifte şah, rok, geçerken alma ve terfi şahıyla, geçerken alma
alanının iki biçiminde, her konumu (`test/fen_check.js`; uzun koşularda 2,17 milyon FEN); ve
python-chess'in geçersiz bulduğu her rastgele tahta reddedilir. Rust portu (`from_fen`,
`from_fen_with`) ve `mateless.wasm` (`W.fromFen(fen, { strict })`) 2,27 milyon FEN'de aynı okur.
Sayfada konumlar kutusu ve tahta editörü, kutudan çıkılınca FEN'i motorun düzelttiği gibi yazar.

**scalachess (Lichess)** için ayrı bir repo var:
[`scalachess/`](scalachess/). scalachess 18.0.1'e yama
setleri: `autoDraw`'da ölü pozisyon kontrolü olarak yalnızca kilit dedektörü (`in-game`), aynı
dedektör süre bitince (`a-lock`) ve merdivenin tamamı (`c-ladder`, başvuru için). Lichess için
önerilen #916, `in-game` ile `a-lock`'un ikisi birden.

## Yalnızca kilit dedektörünü almak

Merdivenin geri kalanı olmadan yalnızca kilit dedektörünü almak isteyen bir platform için.

**En sade yol:** [`mateless-lock.zip`](mateless-lock.zip) ([`lock/`](lock/) klasörü) dedektörün
kendisini en sade hâliyle 20 dilde taşıyor: C, C++, C#, Crystal, Go, Haskell, Java, JavaScript,
Kotlin, Lua, Nim, OCaml, Pascal, PHP, Python, Ruby, Rust, Scala, TypeScript, Zig. Her biri kendi
dilinin standart kütüphanesi üzerinde iki yüz kadar satır ve hepsi aynı 36.291 test pozisyonunda
aynı cevapları veriyor ([lock/README.tr.md](lock/README.tr.md)). Aşağıdaki tablo Mateless'in
içindeki hızlı sürümler.

**Ne istiyor:** piyonların, şahların ve fillerin (renkleriyle) bitboard'ları, tahtada at, kale ya
da vezir olup olmadığı ve en passant karesi (yalnızca o kareye yasal bir alış varsa). Hamle
üretmiyor, aramıyor.

| dil | fonksiyon |
|---|---|
| JS | `lockCannotMate(pos, flagged)` (`src/lock.js`) |
| WebAssembly | `lockCannotMate(fen ya da Position, flagged)` (`mateless-wasm.js`) |
| Rust | `lock_test(&pos, flagged)` (`rust/src/lock.rs`) |
| Scala (scalachess) | `chess.mateless.Lock.cannotBeMated(position, flagged)` (`scalachess/`: `in-game`, `a-lock`) |

**Maliyeti** (çağrı başına):

| | Rust | JS | Scala (scalachess) |
|---|---|---|---|
| tahtada at, kale ya da vezir var (oyunun çoğu): hemen çıkıyor | ~9 ns | | ~30–35 ns |
| kilitli pozisyon (sabit noktanın tamamı) | ~105 ns | ~0,3–0,8 µs | ~150–190 ns |

**Tek başına neyi görür:** pozisyonun kendisinde duran bir kilidi: yukarıdaki 204.484 Lichess
satırının 52.333'ü; hepsini Lichess bugün kaçırıyor.

**Neyi görmez:** bir hamle ötedeki kilidi.
1. **Piyon şahından çıkış.** Piyon şahındaki şah, bir piyonun saldırdığı bir karede duruyor ve
   erişimi oradan, başka türlü giremeyeceği karelere de yayılıyor; oradan çıkınca kilit
   tamamlanabiliyor. `8/8/1k6/p2p2p1/PK1P2Pp/7P/8/8 w`: Beyaz'ın her şah hamlesi kilide giriyor.
2. **Zorunlu alış.** Son atı, kaleyi ya da veziri almak tek hamleyse, alıştan sonra bir kilit (ya da
   çıplak malzeme) geliyor. `8/8/6R1/1p1p1k2/1P1Pp3/4P1p1/6P1/6K1 b`: Şxg6 tek hamle.
3. **En passant hakkının düşmesi.** Hak dururken dedektör başarısız; sonraki herhangi bir hamle hakkı
   düşürüyor.

**Sormanın üç yolu:**
- **Her hamleden sonra ölü pozisyon kontrolü** (`in-game`, #916'nın ilk yarısı,
  scalachess'in `autoDraw`'unda): yarım hamle sayacı 0 ya da 1 iken kilidi iki taraf için sor; iki
  taraf da mat edilemiyorsa pozisyon ölüdür (FIDE 5.2.2) ve oyun hemen biter. Kilit ancak bir
  alıştan ya da piyon hamlesinden sonra, hemen ya da bir hamle sonra oluşur: piyon şahı da en
  passant hakkı da az önce oynanan piyon hamlesinden gelir, bir sonraki ply onların bitişini
  kapsar. Ne zaman sorulacağını yalnızca sayaç söyler; hiçbir şey hatırlanmaz. Yukarıdaki üç durum
  da hamle oynandığı anda yakalanır. Yalnızca bir tarafın kilidini görmez (o, süre bitince sorulan
  sorudur, FIDE 6.9); süre bittikten sonraki hamlenin tamamlayacağı kilidi de görmez. Lichess
  verisinde: 199.028 satır (%97,3); 52.317'si süre bitmeden önce biterdi, hepsi bugün süre
  kaybı.
  ```
  kilitle ölü  ⇔  yarım hamle sayacı ≤ 1  ve  kilit(pozisyon, Beyaz)  ve  kilit(pozisyon, Siyah)
  ```
- **Süre bitince, bir hamlelik ileri bakışla** (`a-lock`, #916'nın ikinci yarısı; scalachess #821
  süresi biten tarafın her hamlesine bakıyor): kilidi pozisyonda ve her çocuk pozisyonda sor. Üç
  durum da kendiliğinden gelir; çocuk pozisyonda en passant hakkı kalmamıştır. Lichess verisinde
  çocuk pozisyonlar 225 satır ekledi: 217'si şahtan çıkan bir şah, 8'i son kalenin ya da vezirin
  zorunlu alışı. Ama ölü
  bir oyun, süre bitene ya da başka bir yoldan bitene kadar sürer.
  ```
  süre bitince beraberlik  ⇔  kilit(pozisyon)
                              ya da süresi biten tarafın her yasal hamlesinden sonra: onun verdiği
                              bir mat, pat, rakip için yetersiz malzeme ya da kilit(o pozisyon)
  ```
- **Oyunu hamle hamle izleyen platform:** kilidi bir alıştan, piyon hamlesinden, en passant hakkı
  varken yapılan bir hamleden ve piyon şahından çıkan bir hamleden sonra sor; ispatı oyunun geri
  kalanı için tut. Mateless'in tetikleyicisi ve bayrakları tam olarak bu (`testsAfter`, `Flags`).
  Üç durumu da hamle oynandığı anda yakalar; ama süre tam o hamleden önce biterse (şah henüz piyon
  şahındayken, alış henüz yapılmamışken, hak henüz dururken) onu yalnızca bir ileri bakış ya da
  Domino araması görür.

**Ötesi:** birden fazla hamle süren zorunlu çizgiler (verideki 4.532 satır) kısa bir arama ister:
Domino araması.

## Katmanlar

Kaynak `src/` altında, her katman bir ES modülü. Mateless'in kendisi bunların dördü; gerisi onun
üzerinde durduğu standart altyapı. Her katmanın `import` satırları tahtadan tam olarak ne aldığını
söylüyor.

| dosya | katman | tahtadan ne istiyor |
|---|---|---|
| `src/material.js` | **1. basamak:** malzeme testi | taş kümeleri; hamle üretmiyor |
| `src/lock.js` | **2. basamak:** kilit dedektörü; iki statik test birlikte | taş kümeleri, en passant karesi, birkaç kaydırma; hamle üretmiyor |
| `src/domino.js` | **3. basamak:** Domino araması (3 ply / 10 düğüm) | taş taş, sabit sırada legal hamleler, yerinde yapıp geri alma, "yasal hamle var mı?", pozisyonun birebir kodu |
| `src/ladder.js` | **merdiven:** basamakların ne zaman sorulduğu, tek pozisyon için ispatlar, bir oyunun iki bayrağı (`Flags`) | yarım hamle sayacı ve en passant karesi |
| `src/board.js` | referans tahta: bitboard, magic bitboard, legal hamleler, FEN, Chess960 | — |
| `src/fen.js` | **dış katman:** FEN'i bir oyunun ulaşabileceği konum olarak okumak (`fromFen`): neyi düzelttiği, neyi reddettiği | tahtanın FEN okuyucusu ve saldırı testi |
| `src/game.js` | referans oyun: sonuç kodları, tekrarlar, 75 hamle, beşli tekrar, `Game` | — |
| `src/index.js` | genel API | |

`tools/build.js` katmanları tek dosyada, `mateless.js`'te (ve `mateless.mjs`'te) birleştiriyor: aynı
kod, satırı satırına; import satırları ve `export` kelimeleri çıkıyor. Rust çevirisi aynı
katmanlardan oluşuyor (`rust/src/board.rs`, `material.rs`, `lock.rs`, `domino.rs`, `ladder.rs`).

## Dosyalar

```
src/                 kaynak: board, fen, material, lock, domino, ladder, game, index (ES modülleri)
mateless.js          motor, tek dosya (src/'den tools/build.js ile; elle düzenlenmez)
mateless.mjs         aynı dosya, ES modülü olarak (o da tools/build.js'ten)
mateless.d.ts        TypeScript tipleri
mateless.wasm        Rust çevirisi, WebAssembly olarak (tools/build-wasm.js); köprüsü mateless-wasm.js
index.html           bütün site tek sayfada: hakem, kilit dedektörü, kurallar, Lichess taraması, chasolver
lock/                kilit dedektörünün kendisi, en sade hâliyle, 20 dilde, ve hepsini deneyen
                     pozisyonlar (lock/README.tr.md)
mateless-lock.zip    lock/ tek bir indirme olarak (tools/build-lock-zip.js)
site/                kaynakları, her sekmeye bir klasör; tools/build-site.js birleştiriyor (site/README.md)
rust/                Rust çevirisi: kütüphane, komut satırı aracı, chasolver karşılaştırmaları;
                     rust/wasm: WebAssembly için ince bir C arayüzü
tools/               build.js, build-wasm.js, build-site.js, build-lock-zip.js, lock-positions.js
test/                test takımı (test/README.md)
data/                Lichess verisinin sınıflaması (data/README.md)
docs/                DESIGN.md (nasıl çalışıyor, neden), RESULTS.md (ölçümler)
README.tr.md         bu dosya
LICENSE              MIT
```

## Testler

Ayrıntılar [test/README.md](test/README.md)'de. En sık kullanılanlar, `test/` içinden (chasolver'ın
test dosyaları için `CHASOLVER=<chasolver>/tests`):

```sh
node smoke.js                                    # perft
node perft_cpw.js 5                              # Chess Programming Wiki'nin altı pozisyonu
python3 perft_python.py | node perft960.js -     # Chess960 hamleleri = python-chess'inkiler (her başlangıç, ~780.000 pozisyon)
python3 fen_python.py | node fen_check.js -      # fromFen: python-chess'in yasal oyunları olduğu gibi okunur, geçersiz tahtaları reddedilir
node classify.js 6 100 1                         # chasolver etiketlerine karşı: FALSE DRAWS 0 olmalı
node game_flags_check.js 1 3000 200              # düşen her bayrak, chasolver'ın tam çözücüsüne karşı
node twosided_check.js <dosyalar>                # iki taraf tek geçişte = taraf taraf, her alanda
node trigger_check.js                            # testsAfter = sayaç kuralı, geri almalar dahil
node build_check.js                              # mateless.js ve .mjs = src/'nin derlemesi, sayfa aynı motoru taşıyor,
                                                 # lock/positions.tsv ve mateless-lock.zip güncel
(cd ../lock && sh test-all.sh)                   # kilit dedektörünün kendisi, her dilde, lock/positions.tsv üzerinde
node page_check.js                               # sayfa, her sekmesiyle, başsız Chromium'da
node wasm_check.js                               # mateless.wasm = mateless.js
node types_check.js                              # mateless.d.ts motora karşı (npm i --no-save typescript)
node lock_invariant.js ../data/locked_positions.tsv 50   # değişmez kontrolü, her 50. kilit
```

## Sırada ne var

Bu sürüm, hızlı olanı, bir oyun sunucusu için yapılan katman: sağlam, küçük ve her hamleden sonra
çalışmak için yapıldı. Yanında `second-version` dalında tam sürüm duruyor; hakem sayfası, seçilince
onu çalıştırıyor. O da tam değil; "tam" hedefinin adı ve yeni kurallar eklendikçe büyüyor: karesinde
donmuş, iki taraf için de duvar olan şah; önü açık piyon çiftleri, kutulu at, kale ve vezir (kendi piyonları ve taşlarıyla, aralarında hareketsiz bir
fil ya da donmuş şahlarıyla kapanmış), ikiz filler, şah ve piyonlu bir oyunun pata gidiş yolları
için dört kural, bayrağı düşen tarafın patı (mat edecek taraf ne oynarsa oynasın, şahı ve
piyonlarıyla kalan bayrağı düşen tarafın hamlesi kalmıyor ve şahı tehdit altında olmuyor; şimdi ya
da elindeki tek hamleden sonra), Domino aramasının mat bulmadan başarısız olduğu yerde hamle hamle
hamlesiz rakip (bayrağı düşen ne oynarsa oynasın, şahı ve piyonlarıyla kalan öbür tarafın hamlesi
yok) ve aramanın ikinci bir kademesi (9 ply ve 5.000 düğüm), ve istenirse 75 ya da 50 hamle kuralı
ile beşli ya da üçlü tekrar (JavaScript, Rust ve WebAssembly'de). chasolver'ın 19 Kasım listesinde
(204.484 satır) bu sürüm 803 satırı ispatsız bırakıyor, tam olan 2'sini; hakem sayfasının 3.
kapısıyla (150 ply, 5.000.000 düğüm, oyun sonrası analiz için, motorda yok) 75 hamle kuralı altında
hiçbirini. Yani oyun içinde tam sürüm de, çok nadiren, mat edilemeyen bir pozisyonu ispatsız
bırakabilir; oyun sonrası analiz onu yakalar.
Hamle sınırına yakınken matın zamanında gelip gelemeyeceğine, saatin kendisiyle sınırlı ve mata ya
da bir alışa veya piyon hamlesine kalan yarım hamlelerin alt sınırıyla budanan bir arama karar
veriyor: üç ile beş taşlı oyun sonlarında, kural uzaklıklarının çevresinde, zamanında mat
edilemeyen durumların %99,8'ini ispatlıyor, edilebilenlerden hiçbirini değil (yerine geçtiği, ply
tavanlı arama %85,6'sını ispatlıyordu). Bu sürüm o listenin %99,61'ini zaten ispatlıyor; bu yüzden tam sürüm pratikte en çok meraklıları ve araştırmayı ilgilendiriyor, aceleye
getirilmiyor.

## Lisans ve teşekkür

- MIT Lisansı, © 2026 Cüneyt İnan ([LICENSE](LICENSE)).
- FideLite.Art golfstack motorundan esinlenildi.
- Lichess verisi ve etiketli test pozisyonları Miguel Ambrona'nın
  [chasolver](https://github.com/miguel-ambrona/chasolver) projesinden. chasolver sekmesi
  chasolver'ın MIT lisanslı kodunun bir çevirisini çalıştırıyor (`site/chasolver/`); lisans metni
  `site/chasolver/LICENSE.txt`'te ve `index.html`'in başında. chasolver'ın kendi sitesi:
  [chasolver.org](https://chasolver.org).
- Kurallar sekmesi FideLite.Art'ın kurallarından (5. ve 6. bölümleri) uyarlandı.
- Lichess taraması [fzstd](https://github.com/101arrowz/fzstd) ile açıyor (MIT, Arjun Barrett).
