/**
 * Hazır örnek projelerin metinleri (TR + EN).
 * Kurgusaldır: kişiler, mekânlar, kulüp ve taraftar grubu uydurmadır.
 * Bu metinler Stüdyo OS'un çalışma yöntemini (diyalektik eleştiri, yaratıcı kısıt kartı,
 * disiplinler arası çaprazlama) gösterecek biçimde yazıldı; kullanıcı bunları değiştirip kendi eserine dönüştürür.
 */

export interface SampleSection {
  agentId: string;
  title: string;
  content: string;
}
export interface SampleText {
  title: string;
  welcome: string;
  sections: SampleSection[];
  support: { heading: string; goal: string; note: string; raised: number; target: number };
}
export interface Sample {
  id: "anahtarlar" | "tribun";
  type: "animation" | "magazine";
  mode: "AUTEUR" | "YAYIN";
  /** Okuma Odası dosya adı (site/demos/ altında) */
  file: string;
  tr: SampleText;
  en: SampleText;
}

/* ------------------------------------------------------------------ */
/* 1) Kısa animasyon pilotu: yerinden edilme ve yaratıcı direniş       */
/* ------------------------------------------------------------------ */

const KEYS_EN: SampleText = {
  title: "The Weight of Keys — Animated Short Pilot",
  welcome:
    "**Sample project: The Weight of Keys.** A 12-minute animated pilot about displacement and creative resistance. The writers' room, the art department and the Critical Advisor have already worked on it; every section is sealed so you can export it as a Reading Room right away. Change anything: it is yours now.",
  sections: [
    {
      agentId: "director",
      title: "Logline & director's note",
      content: `**Logline.** In a laundromat on the edge of a northern city, a twelve-year-old girl and the displaced people who wash their clothes there rebuild their lost neighbourhood out of cardboard, one frame per night, until the city starts to see it too.

**Format.** Pilot episode, 12 minutes. Cut-paper and cardboard stop-motion composited over documentary sound. Designed to be produced by two people on a laptop without a GPU.

**Why this, why now.** More than a hundred million people are displaced. The stories told about them are almost always told *for* them: by news crews, by charities, by algorithms that turn grief into engagement. *The Weight of Keys* reverses the camera. The people in the laundromat are not subjects; they are the animation studio.

**The rule we set ourselves.** No drowning boats, no barbed wire, no crying children in close-up. Displacement is shown only through what people *carry* and what they *make*. Every image of loss must also be an image of labour.

> "We are not asking for a home. We are building one at twelve frames per second."`,
    },
    {
      agentId: "head_writer",
      title: "Treatment",
      content: `**Act one: the key.** Nesrin (12) lives with her grandmother Peri in a one-room flat above a 24-hour laundromat. Peri wears a heavy iron key on a string around her neck: the key to a house in a town that no longer exists on any map. Nesrin is embarrassed by it. At school, a teacher asks the class to draw "where you are from". Nesrin hands in a blank page.

**Act two: the frames.** Unable to sleep, Nesrin goes down to the laundromat at 3 a.m. and finds Hamid, a former cinema projectionist, cutting houses out of detergent boxes. He shows her how twelve slightly different drawings make one second of a door opening. Night after night, more people join: a Somali seamstress who sews the curtains, a Ukrainian bus driver who remembers every street name, Peri, who finally says the name of her town aloud. The washing machines become their soundtrack; the dryer windows become their screens.

**Act three: the screening.** The landlord announces the laundromat will be sold. The group has one week. They project their cardboard town onto the building's outside wall, through the dryer glass, for the whole street. Peri takes off the key and hangs it on the paper door of her paper house. The door opens: twelve frames, one second.

**Ending.** The laundromat closes anyway. But the next morning, a child from the street knocks on Nesrin's door holding a detergent box and a pair of scissors.`,
    },
    {
      agentId: "head_writer",
      title: "Pilot excerpt: scene 4",
      content: `\`\`\`fountain
INT. LAUNDROMAT - NIGHT

Fluorescent hum. Six machines turn in different rhythms, like an orchestra tuning. HAMID (60s), reading glasses on his forehead, cuts a window into a cardboard wall with a kitchen knife.

NESRIN (12) stands in the doorway in socks, holding her shoes.

HAMID
You are either a thief or a critic.

NESRIN
I can't sleep. The machines are loud.

HAMID
The machines are the only ones in this building who still keep time.

He slides a stack of drawings across the folding table. A door, closed. The same door, a hair open. Open a little more.

HAMID (CONT'D)
Twelve of these and the door opens for one second. Twenty-four and it opens slowly, like someone is afraid of what is inside.

NESRIN
What's inside?

HAMID
That is what you are going to draw.

Nesrin hesitates, then picks up a pencil. Behind her, MACHINE 4 begins its spin cycle. The whole room trembles.

PERI (O.S.)
(from upstairs, half asleep)
Nesrin? Ahmed's bakery was on the left. Not the right. Never the right.

Nesrin and Hamid look at each other. Hamid smiles and turns the cardboard street around.
\`\`\``,
    },
    {
      agentId: "art_director",
      title: "Visual language: cardboard, steam and documentary sound",
      content: `**Cross-disciplinary method.** We edit to the rhythm of the washing machines, not to a score. Each machine has its own tempo (wash 52 bpm, rinse 76 bpm, spin 140 bpm); scenes are cut on the drum's rotation. Music only enters in act three.

**Materials, not pixels.** Everything on screen is a real object that could exist in a laundromat: detergent boxes, receipt rolls, lint, coins, plastic hangers. The palette comes from the packaging itself: bleach blue, fabric-softener lilac, cardboard brown, the orange of the "out of order" sign.

**Documentary within animation.** Voices are recorded with real displaced speakers in their own languages and lightly re-voiced by neural text-to-speech only where a speaker asks for anonymity. The animation never illustrates the words literally: when Peri describes the market, we see Hamid's hands cutting, not the market.

**Production on a laptop.** Frames are photographed on a phone, cleaned and composited in Stüdyo OS's FFmpeg pipeline (Ken Burns moves, steam overlays, crossfades). The full pilot is planned as about 1,400 photographed frames, held on twos.`,
    },
    {
      agentId: "philosopher_critic",
      title: "Antithesis: against the beautiful refugee",
      content: `*Creative constraint card drawn: "Honour thy error as a hidden intention."*

**Thesis (the writers' room).** A tender story of community: art as a home that cannot be taken away.

**Antithesis.** The danger of this project is that it becomes comfortable. A European audience can cry at a cardboard house and leave the cinema feeling that displacement is sad but artistic, a problem solved by creativity. The "beautiful refugee" who turns trauma into craft is also a cliché; it asks displaced people to be grateful, talented and quiet. Where is the anger? Where is the bureaucracy, the waiting, the boredom? And who owns this film: the laundromat collective, or the studio that animates them?

**Synthesis (accepted by the director).**
1. The landlord's sale is not a plot device but the point: the ending is a defeat, and we keep it.
2. Add a running motif of forms: a residence-permit letter is cut up and becomes the roof tiles of the paper town. Bureaucracy is literally recycled into architecture, and the audience sees the text.
3. The end credits list every participant as a co-director, and the Reading Room support block sends money to the collective, not to the studio.`,
    },
    {
      agentId: "composer",
      title: "Sound and music plan",
      content: `- **Acts one and two:** no score. Only the room: machine drums, coins, the fluorescent buzz tuned to B flat, the street through the glass.
- **First musical cue (act three):** when the projection starts, the six machines are sampled and pitched into a slow chord, so the music grows out of the same sounds we have heard all film.
- **Peri's town:** one melody, hummed by Peri, never orchestrated. Recorded once, on a phone, and left imperfect.
- **Final door (12 frames):** total silence for one second, then the spin cycle of a single machine.
- **Free pipeline:** ambience and machine textures assembled locally with FFmpeg; voice placeholders with Edge-TTS until real voices are recorded.`,
    },
  ],
  support: {
    heading: "Help the laundromat collective finish the pilot",
    goal: "Recording fees for six displaced voice performers and paper, light and phone tripods for 1,400 frames.",
    note: "Sample block: in a real work, these buttons point to the artist's own pages. The links below open the platforms' home pages.",
    raised: 860,
    target: 2400,
  },
};

const KEYS_TR: SampleText = {
  title: "Anahtarların Ağırlığı — Kısa Animasyon Pilotu",
  welcome:
    "**Örnek proje: Anahtarların Ağırlığı.** Yerinden edilme ve yaratıcı direniş üzerine 12 dakikalık bir animasyon pilotu. Senaryo odası, sanat bölümü ve Eleştirel Danışman üzerinde çalıştı; her bölüm mühürlü, istersen hemen Okuma Odası olarak dışa aktarabilirsin. Her şeyi değiştir: artık senin.",
  sections: [
    {
      agentId: "director",
      title: "Logline ve yönetmen notu",
      content: `**Logline.** Kuzeyde bir şehrin kenarındaki çamaşırhanede, on iki yaşında bir kız ve orada çamaşır yıkayan yerinden edilmiş insanlar, kaybettikleri mahalleyi her gece bir kare olmak üzere kartondan yeniden kurar; ta ki şehir de onu görmeye başlayana dek.

**Biçim.** Pilot bölüm, 12 dakika. Belgesel ses üzerine kesik kâğıt ve karton stop-motion. Ekran kartı olmayan bir dizüstüyle iki kişinin üretebileceği şekilde tasarlandı.

**Neden bu, neden şimdi.** Yüz milyondan fazla insan yerinden edilmiş durumda. Onlar hakkında anlatılan hikâyeler neredeyse hep onların *yerine* anlatılıyor: haber ekipleri, yardım kuruluşları, yası etkileşime çeviren algoritmalar. *Anahtarların Ağırlığı* kamerayı ters çeviriyor. Çamaşırhanedeki insanlar konu değil; animasyon stüdyosunun kendisi.

**Kendimize koyduğumuz kural.** Batan bot yok, dikenli tel yok, yakın planda ağlayan çocuk yok. Yerinden edilme yalnızca insanların *taşıdıkları* ve *yaptıkları* üzerinden gösterilir. Her kayıp görüntüsü aynı zamanda bir emek görüntüsü olmak zorunda.

> "Bir ev istemiyoruz. Saniyede on iki kareyle bir ev kuruyoruz."`,
    },
    {
      agentId: "head_writer",
      title: "Tretman",
      content: `**Birinci perde: anahtar.** Nesrin (12), anneannesi Peri ile 24 saat açık bir çamaşırhanenin üstündeki tek odalı dairede yaşıyor. Peri boynunda ipe geçirilmiş ağır bir demir anahtar taşıyor: artık hiçbir haritada olmayan bir kasabadaki evin anahtarı. Nesrin bundan utanıyor. Okulda öğretmen sınıftan "nereli olduğunuzu" çizmelerini istiyor. Nesrin boş bir sayfa teslim ediyor.

**İkinci perde: kareler.** Uyuyamayan Nesrin gece üçte çamaşırhaneye iniyor ve eski bir sinema makinisti olan Hamid'i deterjan kutularından evler keserken buluyor. Hamid ona, birbirinden azıcık farklı on iki çizimin bir kapının açılışının bir saniyesi olduğunu gösteriyor. Geceler boyunca başkaları da katılıyor: perdeleri diken Somalili bir terzi, her sokağın adını hatırlayan Ukraynalı bir otobüs şoförü ve sonunda kasabasının adını yüksek sesle söyleyen Peri. Çamaşır makineleri müzikleri, kurutma makinelerinin camları perdeleri oluyor.

**Üçüncü perde: gösterim.** Ev sahibi çamaşırhanenin satılacağını duyuruyor. Grubun bir haftası var. Karton kasabalarını kurutucu camının içinden, bütün sokak için binanın dış duvarına yansıtıyorlar. Peri anahtarı çıkarıp kâğıt evinin kâğıt kapısına asıyor. Kapı açılıyor: on iki kare, bir saniye.

**Son.** Çamaşırhane yine de kapanıyor. Ama ertesi sabah sokaktan bir çocuk, elinde bir deterjan kutusu ve bir makasla Nesrin'in kapısını çalıyor.`,
    },
    {
      agentId: "head_writer",
      title: "Pilottan bir sahne: 4. sahne",
      content: `\`\`\`fountain
İÇ. ÇAMAŞIRHANE - GECE

Floresan uğultusu. Altı makine farklı ritimlerde dönüyor, akort eden bir orkestra gibi. HAMİD (60'larında), okuma gözlüğü alnında, bir mutfak bıçağıyla karton duvara pencere açıyor.

NESRİN (12) kapıda çorapla duruyor, ayakkabıları elinde.

HAMİD
Ya hırsızsın ya eleştirmen.

NESRİN
Uyuyamıyorum. Makineler çok gürültülü.

HAMİD
Bu binada hâlâ tempo tutan bir tek makineler kaldı.

Katlanır masanın üstünden bir deste çizim kaydırıyor. Bir kapı, kapalı. Aynı kapı, kıl payı aralık. Biraz daha açık.

HAMİD (DEVAM)
Bunlardan on iki tane ve kapı bir saniyeliğine açılır. Yirmi dört tane ve yavaş açılır, içinde ne olduğundan korkan biri açıyormuş gibi.

NESRİN
İçinde ne var?

HAMİD
İşte onu sen çizeceksin.

Nesrin duraksıyor, sonra bir kalem alıyor. Arkasında 4 NUMARALI MAKİNE sıkmaya başlıyor. Bütün oda titriyor.

PERİ (S.D.)
(yukarıdan, yarı uykulu)
Nesrin? Ahmet'in fırını soldaydı. Sağda değil. Asla sağda değil.

Nesrin ile Hamid birbirine bakıyor. Hamid gülümseyip karton sokağı ters çeviriyor.
\`\`\``,
    },
    {
      agentId: "art_director",
      title: "Görsel dil: karton, buhar ve belgesel ses",
      content: `**Disiplinler arası yöntem.** Kurguyu müziğe göre değil, çamaşır makinelerinin ritmine göre yapıyoruz. Her makinenin kendi temposu var (yıkama 52 bpm, durulama 76 bpm, sıkma 140 bpm); sahneler tamburun dönüşünde kesiliyor. Müzik ancak üçüncü perdede giriyor.

**Piksel değil malzeme.** Ekrandaki her şey bir çamaşırhanede bulunabilecek gerçek bir nesne: deterjan kutuları, fiş ruloları, tüy topakları, bozuk paralar, plastik askılar. Palet ambalajların kendisinden geliyor: çamaşır suyu mavisi, yumuşatıcı lilası, karton kahvesi, "arızalı" tabelasının turuncusu.

**Animasyonun içinde belgesel.** Sesler gerçek yerinden edilmiş konuşmacılarla kendi dillerinde kaydediliyor; yalnızca anonim kalmak isteyen konuşmacılarda sinirsel seslendirmeyle hafifçe yeniden seslendiriliyor. Animasyon sözleri asla birebir resimlemiyor: Peri pazarı anlatırken pazarı değil, Hamid'in kesen ellerini görüyoruz.

**Dizüstünde üretim.** Kareler telefonla fotoğraflanıyor, temizleniyor ve Stüdyo OS'un FFmpeg hattında birleştiriliyor (Ken Burns hareketleri, buhar katmanları, geçişler). Pilotun tamamı ikişer karede tutulan yaklaşık 1.400 fotoğraf karesi olarak planlandı.`,
    },
    {
      agentId: "philosopher_critic",
      title: "Antitez: güzel mülteciye karşı",
      content: `*Çekilen yaratıcı kısıt kartı: "Hatanı gizli bir niyet gibi onurlandır."*

**Tez (senaryo odası).** Dayanışmanın şefkatli hikâyesi: elinden alınamayacak bir ev olarak sanat.

**Antitez.** Bu projenin tehlikesi rahatlatıcı olması. Avrupalı bir seyirci karton bir eve ağlayıp sinemadan, yerinden edilmenin üzücü ama sanatsal bir şey, yaratıcılıkla çözülen bir sorun olduğu hissiyle çıkabilir. Travmayı zanaata çeviren "güzel mülteci" de bir klişe; yerinden edilmiş insanlardan minnettar, yetenekli ve sessiz olmalarını bekler. Öfke nerede? Bürokrasi, bekleme, can sıkıntısı nerede? Ve bu film kimin: çamaşırhane kolektifinin mi, onları canlandıran stüdyonun mu?

**Sentez (yönetmen kabul etti).**
1. Ev sahibinin satışı bir olay örgüsü aracı değil, meselenin kendisi: son bir yenilgi ve onu koruyoruz.
2. Tekrarlanan bir form motifi ekle: bir oturma izni mektubu kesilip kâğıt kasabanın kiremitleri oluyor. Bürokrasi kelimenin tam anlamıyla mimariye dönüşüyor ve seyirci metni okuyor.
3. Jenerikte her katılımcı ortak yönetmen olarak yazılıyor; Okuma Odası'ndaki destek bloğu parayı stüdyoya değil kolektife gönderiyor.`,
    },
    {
      agentId: "composer",
      title: "Ses ve müzik planı",
      content: `- **Birinci ve ikinci perde:** müzik yok. Yalnızca oda: makine tamburları, bozuk paralar, si bemole akort edilmiş floresan vızıltısı, camın ardından sokak.
- **İlk müzik girişi (üçüncü perde):** gösterim başladığında altı makine örneklenip yavaş bir akora dönüştürülüyor; müzik film boyunca duyduğumuz seslerin içinden büyüyor.
- **Peri'nin kasabası:** tek bir ezgi, Peri'nin mırıldandığı, asla orkestraya verilmeyen. Bir kez, telefonla kaydedildi ve kusurlu bırakıldı.
- **Son kapı (12 kare):** bir saniyelik mutlak sessizlik, ardından tek bir makinenin sıkma sesi.
- **Ücretsiz hat:** ambiyans ve makine dokuları FFmpeg ile yerelde kuruluyor; gerçek sesler kaydedilene dek geçici seslendirme Edge-TTS ile.`,
    },
  ],
  support: {
    heading: "Çamaşırhane kolektifinin pilotu bitirmesine destek ol",
    goal: "Yerinden edilmiş altı seslendirme sanatçısının kayıt ücreti ve 1.400 kare için kâğıt, ışık ve telefon tripodu.",
    note: "Örnek blok: gerçek bir eserde bu düğmeler sanatçının kendi sayfalarına gider. Aşağıdaki bağlantılar platformların ana sayfalarını açar.",
    raised: 860,
    target: 2400,
  },
};

/* ------------------------------------------------------------------ */
/* 2) Bağımsız taraftar topluluğu için yerel tribün fanzini            */
/* ------------------------------------------------------------------ */

const TERRACE_EN: SampleText = {
  title: "Terrace Without Permission — Fanzine No. 0",
  welcome:
    "**Sample project: Terrace Without Permission.** Issue zero of an independent, uncensored fanzine made by and for the supporters of a small coastal football club. The magazine desk wrote it in Broadcast rhythm; it is sealed and ready to export as a Reading Room or a print PDF. Everything here is fictional: replace it with your own terrace.",
  sections: [
    {
      agentId: "magazine_editor_in_chief",
      title: "Editorial: nobody gave us permission",
      content: `This fanzine has no sponsor, no club logo and no algorithm deciding who sees it. It is photocopied, folded by hand and sold on matchday for the price of a tea. If you are reading it on a screen, someone forwarded you a file that needs no app, no account and no internet to open.

We started it because the club's official channels have become an advert, the local paper only calls us when there is trouble, and the platforms where we used to talk now show us betting ads between every post. The terrace has always produced culture: songs, banners, nicknames, memory. It deserves its own press.

Three rules for every issue:

1. **Nothing is written about the terrace that the terrace has not read first.** Every article goes round the stands as a Reading Room file; readers leave notes in the margin before we print.
2. **No hate.** Racism, sexism and homophobia are not "terrace culture"; they are the reason half the town stays home.
3. **Nobody is paid by an owner, a sponsor or a bookmaker.** If you want to support us, the details are at the back. Every cent goes into paper and toner.`,
    },
    {
      agentId: "essay_editor",
      title: "Feature: a ticket price is a border",
      content: `Five seasons ago a ticket for the east stand cost the same as a kilo of sea bass from the harbour market. This season it costs the same as four. The club calls it "modernisation". We call it a border, drawn at the turnstile.

Borders do not only keep people out. They also decide who is visible inside. The new family zone has cushioned seats and a screen that plays sponsor reels during the half-time break. The old corner where the dockworkers stood is now a hospitality box with tinted glass. The dockworkers are not gone; they watch from the wall of the fish market across the road, where you can see one goal and hear the other.

We asked the club for its pricing model. We received a brochure.

So we did our own numbers. Across 19 home games, a season ticket now costs 11% of the minimum wage in our region. For a family of three, it is a month's rent. Meanwhile the matchday revenue from the east stand is less than the shirt sponsorship from a single betting company.

The cheapest seats are not a cost to the club. They are its memory. Our proposal is simple: a "harbour price" for residents, fixed to the price of fish, voted every season by the members.`,
    },
    {
      agentId: "researcher",
      title: "Oral history: the night the floodlights failed (1987)",
      content: `*Collected at the harbour café from four supporters. Names changed at their request. Each claim was checked against a second account before printing.*

> "Seventy-third minute, one-nil down, and every light in the ground went out. Not just ours: the whole quarter."
> — Selma, 71, former net-mender

> "People thought it was a fight starting. Then somebody on the east stand lit a fishing lamp. Then another. In two minutes the whole stand was lamps."
> — Rıza, 66

> "The referee said he would abandon the match unless there was light on the pitch. So the boats in the harbour turned their deck lights to face the ground. We finished the game by boat light."
> — Kemal, 69, retired skipper

> "We lost two-nil. Nobody remembers the score. Everybody remembers the boats."
> — Selma

**Archive note.** The regional newspaper of the following day reports only "a power cut and crowd disturbance". There is no mention of the boats. This is why we keep our own archive.`,
    },
    {
      agentId: "short_form_writer",
      title: "Our terrace, our rules",
      content: `- Sing for ninety minutes. Silence is for the hospitality boxes.
- Every chant must be one a ten-year-old can sing next to her grandmother.
- The away fans are opponents, not enemies. They also pay too much for tickets.
- Banners are made by hand, by whoever turns up on Thursday night. Paint is free; ego is not welcome.
- If someone is targeted for their skin, their faith, their accent or who they love, the whole stand turns around and stands with them.
- Photos of faces go nowhere without consent. The police already have enough cameras.
- The fanzine is free for anyone who cannot pay. Ask at the table by gate 3.`,
    },
    {
      agentId: "distribution_strategist",
      title: "Distribution: paper first, files second",
      content: `**Print run.** 300 copies, A4 folded to A5, black toner on recycled paper, printed at the community library's copier. Cost: about 0.11 per copy.

**Matchday.** Sold at gate 3 and the harbour café for "the price of a tea". Unsold copies are left at the barber, the fish market and the bus station.

**Files.** The same issue goes out as a single offline Reading Room file (.html, under 2 MB) through WhatsApp and Telegram groups. Readers can annotate any paragraph and send their notes back as a small .json file; the editorial meeting reads them before the next issue.

**No platform dependency.** There is no account to ban, no page to shadow-ban, no subscription to cancel. If every app disappears tomorrow, the fanzine still exists on paper and on USB sticks.

**Next issue.** Women on the terrace: forty years of the east stand from the women who were told it was not their place.`,
    },
  ],
  support: {
    heading: "Keep the terrace press independent",
    goal: "Paper and toner for the next three issues (900 copies) and a second-hand risograph for the supporters' association.",
    note: "Sample block: in a real fanzine, these buttons point to the collective's own pages. The links below open the platforms' home pages.",
    raised: 214,
    target: 650,
  },
};

const TERRACE_TR: SampleText = {
  title: "İzinsiz Tribün — Fanzin Sayı 0",
  welcome:
    "**Örnek proje: İzinsiz Tribün.** Küçük bir sahil futbol kulübünün taraftarlarının, taraftarlar için çıkardığı bağımsız ve sansürsüz bir fanzinin sıfırıncı sayısı. Dergi masası Yayın ritminde yazdı; mühürlü, Okuma Odası ya da baskı PDF'i olarak dışa aktarmaya hazır. Buradaki her şey kurgusal: yerine kendi tribününü koy.",
  sections: [
    {
      agentId: "magazine_editor_in_chief",
      title: "Başyazı: kimse bize izin vermedi",
      content: `Bu fanzinin sponsoru yok, kulüp logosu yok, kimin göreceğine karar veren bir algoritması yok. Fotokopiyle basılıyor, elle katlanıyor ve maç günü bir çay parasına satılıyor. Bunu ekranda okuyorsan, biri sana açmak için uygulama, hesap ya da internet gerektirmeyen bir dosya göndermiştir.

Başladık, çünkü kulübün resmî kanalları bir reklama dönüştü, yerel gazete bizi yalnızca olay çıkınca arıyor ve eskiden konuştuğumuz platformlar artık her gönderinin arasına bahis reklamı koyuyor. Tribün her zaman kültür üretti: besteler, pankartlar, lakaplar, hafıza. Kendi basınını hak ediyor.

Her sayı için üç kural:

1. **Tribün hakkında, tribünün önce okumadığı hiçbir şey yazılmaz.** Her yazı bir Okuma Odası dosyası olarak tribünü dolaşır; okurlar baskıdan önce kenara notlarını bırakır.
2. **Nefret yok.** Irkçılık, cinsiyetçilik ve homofobi "tribün kültürü" değildir; kasabanın yarısının evde kalmasının sebebidir.
3. **Kimse bir patrondan, sponsordan ya da bahis şirketinden para almaz.** Destek olmak istersen bilgiler arkada. Her kuruş kâğıda ve tonere gider.`,
    },
    {
      agentId: "essay_editor",
      title: "Dosya: bilet fiyatı bir sınırdır",
      content: `Beş sezon önce doğu tribünü bileti, liman pazarından bir kilo levrekle aynı fiyattaydı. Bu sezon dört kiloyla aynı. Kulüp buna "modernleşme" diyor. Biz turnikede çizilmiş bir sınır diyoruz.

Sınırlar yalnızca insanları dışarıda tutmaz. İçeride kimin görünür olacağına da karar verir. Yeni aile bölümünde minderli koltuklar ve devre arasında sponsor filmleri oynatan bir ekran var. Liman işçilerinin durduğu eski köşe şimdi füme camlı bir loca. Liman işçileri gitmedi; yolun karşısındaki balık halinin duvarından izliyorlar, oradan bir kale görünüyor, öbürü duyuluyor.

Kulüpten fiyatlandırma modelini istedik. Bir broşür aldık.

Biz de kendi hesabımızı yaptık. 19 iç saha maçı için kombine bilet artık bölgemizdeki asgari ücretin yüzde 11'i. Üç kişilik bir aile için bir aylık kira. Bu arada doğu tribününün maç günü geliri, tek bir bahis şirketinin forma sponsorluğundan az.

En ucuz koltuklar kulüp için bir maliyet değil. Kulübün hafızası. Önerimiz basit: yerel halk için balık fiyatına sabitlenmiş, her sezon üyelerin oyuyla belirlenen bir "liman fiyatı".`,
    },
    {
      agentId: "researcher",
      title: "Sözlü tarih: ışıkların söndüğü gece (1987)",
      content: `*Liman kahvesinde dört taraftardan derlendi. İsimler kendi istekleriyle değiştirildi. Her iddia baskıdan önce ikinci bir anlatımla karşılaştırıldı.*

> "Yetmiş üçüncü dakika, bir sıfır yeniliyoruz ve stattaki bütün ışıklar söndü. Yalnızca bizimkiler değil: bütün mahalle."
> — Selma, 71, eski ağ örücüsü

> "İnsanlar kavga çıkıyor sandı. Sonra doğu tribününde biri bir balıkçı feneri yaktı. Sonra bir başkası. İki dakikada bütün tribün fener olmuştu."
> — Rıza, 66

> "Hakem sahada ışık olmazsa maçı tatil edeceğini söyledi. Limandaki tekneler güverte ışıklarını stada çevirdi. Maçı tekne ışığında bitirdik."
> — Kemal, 69, emekli kaptan

> "İki sıfır kaybettik. Skoru kimse hatırlamıyor. Tekneleri herkes hatırlıyor."
> — Selma

**Arşiv notu.** Ertesi günün bölge gazetesi yalnızca "elektrik kesintisi ve seyirci olayları" yazıyor. Teknelerden hiç söz edilmiyor. Kendi arşivimizi bu yüzden tutuyoruz.`,
    },
    {
      agentId: "short_form_writer",
      title: "Tribünümüz, kurallarımız",
      content: `- Doksan dakika şarkı söyle. Sessizlik localar için.
- Her beste, on yaşında bir kızın anneannesinin yanında söyleyebileceği bir beste olmalı.
- Deplasman taraftarı rakiptir, düşman değil. Onlar da bilete fazla para ödüyor.
- Pankartlar perşembe akşamı kim gelirse onunla, elle yapılır. Boya bedava; ego istenmez.
- Biri teni, inancı, aksanı ya da sevdiği kişi yüzünden hedef alınırsa bütün tribün dönüp onun yanında durur.
- Yüz fotoğrafları rıza olmadan hiçbir yere gitmez. Polisin zaten yeterince kamerası var.
- Fanzin, ödeyemeyen herkese ücretsiz. 3 numaralı kapının yanındaki masaya sor.`,
    },
    {
      agentId: "distribution_strategist",
      title: "Dağıtım: önce kâğıt, sonra dosya",
      content: `**Baskı.** 300 adet, A4 katlanıp A5, geri dönüştürülmüş kâğıda siyah toner, halk kütüphanesinin fotokopi makinesinde. Maliyet: adet başına yaklaşık 0,11.

**Maç günü.** 3 numaralı kapıda ve liman kahvesinde "bir çay parasına" satılır. Kalanlar berbere, balık haline ve otogara bırakılır.

**Dosya.** Aynı sayı, WhatsApp ve Telegram gruplarından tek dosyalık, internetsiz bir Okuma Odası (.html, 2 MB'tan küçük) olarak da gider. Okurlar istedikleri paragrafa not düşüp notlarını küçük bir .json dosyası olarak geri yollar; yayın toplantısı bir sonraki sayıdan önce bunları okur.

**Platform bağımlılığı yok.** Kapatılacak hesap, gizlice sınırlanacak sayfa, iptal edilecek abonelik yok. Yarın bütün uygulamalar kaybolsa fanzin kâğıtta ve USB belleklerde yaşamaya devam eder.

**Gelecek sayı.** Tribündeki kadınlar: orasının kendi yerleri olmadığı söylenen kadınların anlatımıyla doğu tribününün kırk yılı.`,
    },
  ],
  support: {
    heading: "Tribün basınını bağımsız tut",
    goal: "Sonraki üç sayının (900 adet) kâğıt ve toneri ile taraftar derneği için ikinci el bir risograf.",
    note: "Örnek blok: gerçek bir fanzinde bu düğmeler kolektifin kendi sayfalarına gider. Aşağıdaki bağlantılar platformların ana sayfalarını açar.",
    raised: 214,
    target: 650,
  },
};

export const SAMPLES: Sample[] = [
  { id: "anahtarlar", type: "animation", mode: "AUTEUR", file: "anahtarlarin-agirligi", tr: KEYS_TR, en: KEYS_EN },
  { id: "tribun", type: "magazine", mode: "YAYIN", file: "izinsiz-tribun", tr: TERRACE_TR, en: TERRACE_EN },
];

/** Örnek destek bloğundaki bağlantılar: yalnızca platformların ana sayfaları (gerçek bir hesaba işaret etmez). */
export const SAMPLE_SUPPORT_LINKS = [
  { platform: "opencollective" as const, url: "https://opencollective.com/" },
  { platform: "kofi" as const, url: "https://ko-fi.com/" },
  { platform: "steady" as const, url: "https://steadyhq.com/" },
];
