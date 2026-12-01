/**
 * Accurate Uzbekistan 14-region detector combining:
 * 1. Comprehensive keyword matching (Russian, Uzbek Cyrillic, Uzbek Latin) for all 14 regions and their districts/cities.
 * 2. GPS coordinate fallback using district/city anchor points across all 14 regions of Uzbekistan.
 *
 * NEVER falls back blindly to a hardcoded region like 'Samarqand'.
 */

export type UzRegionName =
  | 'Toshkent shahri'
  | 'Toshkent'
  | 'Sirdaryo'
  | 'Jizzax'
  | 'Samarqand'
  | 'Navoiy'
  | 'Buxoro'
  | 'Qashqadaryo'
  | 'Surxondaryo'
  | 'Andijon'
  | "Farg'ona"
  | 'Namangan'
  | 'Xorazm'
  | "Qoraqalpog'iston";

interface RegionRule {
  region: UzRegionName;
  keywords: string[];
}

// Order matters: more specific districts/regions before broader ones
const REGION_RULES: RegionRule[] = [
  {
    region: 'Sirdaryo',
    keywords: [
      'сырдар', 'сирдар', 'sirdaryo', 'syrdar',
      'гулистан', 'гулистон', 'guliston', 'gulistan',
      'янгиер', 'yangiyer',
      'ширин', 'shirin',
      'мирзаабад', 'мирзаобод', 'mirzaobod', 'mirzaabad',
      'сайхунабад', 'сайхунобод', 'sayxunobod', 'saykhunabad',
      'баяут', 'боёвут', 'бойовут', 'boyovut', 'bayaut',
      'хавас', 'ховос', 'xovos', 'khavas', 'havas',
      'акалтын', 'оқолтин', 'околтин', 'oqoltin', 'akaltyn',
      'сардоб', 'sardoba',
      'бахт шаҳ', 'бахт шах', 'г. бахт', 'baxt shah',
    ],
  },
  {
    region: 'Jizzax',
    keywords: [
      'джиззак', 'жиззах', 'jizzax', 'jizzakh',
      'дустлик', 'дўстлик', 'do\'stlik', 'dostlik',
      'пахтакор', 'paxtakor',
      'арнасай', 'арнасой', 'arnasoy', 'arnasay',
      'замин', 'зомин', 'zomin', 'zaamin',
      'бахмал', 'baxmal', 'bakhmal',
      'галляарал', 'ғаллаорол', 'галлаорол', 'gallaorol', 'g\'allaorol',
      'зарбдар', 'зарбдор', 'zarbdor',
      'зафарабад', 'зафаробод', 'zafarobod',
      'мирзачул', 'мирзачўл', 'mirzacho\'l', 'mirzachul',
      'фариш', 'фориш', 'forish', 'farish',
      'шароф рашидов', 'sharof rashidov',
      'янгиабад', 'янгиобод', 'yangiobod',
      'даштобод', 'даштабад', 'dashtobod',
    ],
  },
  {
    region: 'Samarqand',
    keywords: [
      'самарканд', 'самарқанд', 'samarqand', 'samarkand',
      'каттакурган', 'каттақўрғон', 'kattaqo\'rg\'on', 'kattakurgan',
      'пастдаргом', 'пастдарғом', 'pastdarg\'om', 'pastdargom',
      'булунгур', 'булунғур', 'bulung\'ur', 'bulungur',
      'тайлак', 'тойлоқ', 'toyloq', 'taylak',
      'джамбай', 'жомбой', 'jomboy', 'jambay',
      'нарпай', 'narpay',
      'пахтачи', 'paxtachi',
      'нурабад', 'нуробод', 'nurobod', 'nurabad',
      'ургут', 'urgut',
      'иштыхан', 'иштихон', 'ishtixon', 'ishtykhan',
      'пайарык', 'пайариқ', 'payariq', 'payaryk',
      'акдарь', 'оқдарё', 'oqdaryo', 'akdarya',
      'кошрабат', 'қўшработ', 'qo\'shrabot', 'koshrabat',
      'джума', 'жума', 'juma',
      'челек', 'chelak',
    ],
  },
  {
    region: 'Navoiy',
    keywords: [
      'навои', 'navoiy', 'navoi',
      'зарафшан', 'зарафшон', 'zarafshon', 'zarafshan',
      'учкудук', 'учқудуқ', 'uchquduq', 'uchkuduk',
      'карман', 'karmana',
      'кызылтеп', 'қизилтепа', 'qiziltepa',
      'хатырчи', 'хатирчи', 'xatirchi',
      'нурата', 'нурота', 'nurota',
      'канимех', 'конимех', 'konimex',
      'тамды', 'томди', 'tomdi',
      'навбахор', 'навбаҳор', 'navbahor',
      'гозгон', 'ғозғон', 'g\'ozg\'on',
    ],
  },
  {
    region: 'Buxoro',
    keywords: [
      'бухар', 'бухоро', 'buxoro', 'bukhara',
      'каган', 'когон', 'kogon', 'kagan',
      'гиждуван', 'ғиждувон', 'g\'ijduvon', 'gijduvan',
      'вабкент', 'вобкент', 'vobkent',
      'ромитан', 'romitan',
      'шафиркан', 'шофиркон', 'shofirkon',
      'пешку', 'пешкў', 'peshku',
      'джандар', 'жондор', 'jondor',
      'каракуль', 'қоракўл', 'qorako\'l', 'karakul',
      'алат', 'олот', 'olot',
      'караулбазар', 'қоровулбозор', 'qorovulbozor',
    ],
  },
  {
    region: 'Qashqadaryo',
    keywords: [
      'кашкадар', 'қашқадар', 'qashqadaryo', 'kashkadarya',
      'карши', 'қарши', 'qarshi', 'karshi',
      'шахрисабз', 'шаҳрисабз', 'shahrisabz',
      'китаб', 'китоб', 'kitob',
      'гузар', 'ғузор', 'g\'uzor', 'guzar',
      'дехканабад', 'деҳқонобод', 'dehqonobod',
      'камаши', 'қамаши', 'qamashi',
      'касан', 'косон', 'koson',
      'касби', 'kasbi',
      'мубарек', 'муборак', 'muborak',
      'нишан', 'нишон', 'nishon',
      'чиракчи', 'чироқчи', 'chiroqchi',
      'яккабаг', 'яккабоғ', 'yakkabog\'', 'yakkabog',
      'миришкор', 'mirishkor',
      'кукдала', 'кўкдала', 'ko\'kdala',
    ],
  },
  {
    region: 'Surxondaryo',
    keywords: [
      'сурхандар', 'сурхондар', 'surxondaryo', 'surkhandarya',
      'термез', 'термиз', 'termiz', 'termez',
      'денау', 'денов', 'denov', 'denau',
      'байсун', 'бойсун', 'boysun',
      'шерабад', 'шеробод', 'sherobod',
      'джаркурган', 'жарқўрғон', 'jarqo\'rg\'on',
      'кумкурган', 'қумқўрғон', 'qumqo\'rg\'on',
      'шурчи', 'шўрчи', 'sho\'rchi',
      'алтынсай', 'олтинсой', 'oltinsoy',
      'сариасия', 'сариосиё', 'sariosiyo',
      'узун', 'uzun',
      'ангор', 'angor',
      'музрабад', 'музработ', 'muzrabot',
      'кизирик', 'қизириқ', 'qiziriq',
      'бандихан', 'бандихон', 'bandixon',
    ],
  },
  {
    region: 'Andijon',
    keywords: [
      'андижан', 'андижон', 'andijon', 'andijan',
      'асака', 'asaka',
      'шахрихан', 'шаҳрихон', 'shahrixon',
      'ханабад', 'хонобод', 'xonobod',
      'кургантеп', 'қўрғонтепа', 'qo\'rg\'ontepa',
      'ходжаабад', 'хўжаобод', 'xo\'jaobod',
      'джалакудук', 'жалақудуқ', 'jalaquduq',
      'булакбаши', 'булоқбоши', 'buloqboshi',
      'мархамат', 'марҳамат', 'marhamat',
      'алтынкуль', 'олтинкўл', 'oltinko\'l',
      'балыкчи', 'балиқчи', 'baliqchi',
      'бўстон тум', 'bo\'ston tum', 'бустанский',
      'избаскан', 'избоскан', 'izboskan',
      'пахтаабад', 'пахтаобод', 'paxtaobod',
      'улугнор', 'улуғнор', 'ulug\'nor',
    ],
  },
  {
    region: "Farg'ona",
    keywords: [
      'ферган', 'фарғона', 'фаргона', 'farg\'ona', 'fargona', 'fergana',
      'коканд', 'қўқон', 'qo\'qon', 'kokand',
      'маргилан', 'марғилон', 'marg\'ilon', 'margilan',
      'кувасай', 'қувасой', 'quvasoy',
      'кува', 'қува', 'quva',
      'ришта', 'rishton',
      'багдад', 'бағдод', 'bag\'dod',
      'бешарык', 'бешариқ', 'beshariq',
      'бувайда', 'buvayda',
      'дангара', 'данғара', 'dang\'ara',
      'узбекистанский', 'ўзбекистон тум',
      'ташлак', 'тошлоқ', 'toshloq',
      'алтыарык', 'олтиариқ', 'oltiariq',
      'учкуприк', 'учкўприк', 'uchko\'prik',
      'фуркат', 'фурқат', 'furqat',
      'язъяван', 'ёзявон', 'yozyovon',
      'сохский', 'сўх тум', 'so\'x tum',
    ],
  },
  {
    region: 'Namangan',
    keywords: [
      'наманган', 'namangan',
      'чуст', 'chust',
      'папский', 'поп тум', 'pop tum',
      'туракурган', 'тўрақўрғон', 'to\'raqo\'rg\'on',
      'касансай', 'косонсой', 'kosonsoy',
      'чартак', 'чортоқ', 'chortoq',
      'уйчи', 'uychi',
      'учкурган', 'учқўрғон', 'uchqo\'rg\'on',
      'нарын', 'норин', 'norin',
      'минбулак', 'мингбулоқ', 'mingbuloq',
      'янгикурган', 'янгиқўрғон', 'yangiqo\'rg\'on',
      'давлятабад', 'давлатобод', 'davlatobod',
    ],
  },
  {
    region: 'Xorazm',
    keywords: [
      'хорезм', 'хоразм', 'xorazm', 'khorezm',
      'ургенч', 'урганч', 'urganch', 'urgench',
      'хива', 'xiva', 'khiva',
      'багат', 'боғот', 'bog\'ot',
      'гурлен', 'гурлан', 'gurlan',
      'кошкупыр', 'қўшкўпир', 'qo\'shko\'pir',
      'шават', 'шовот', 'shovot',
      'хазарасп', 'ҳазорасп', 'hazorasp',
      'ханка', 'хонқа', 'xonqa',
      'янгиарык', 'янгиариқ', 'yangiariq',
      'янгибазар', 'янгибозор', 'yangibozor',
      'тупраккала', 'тупроққалъа', 'tuproqqal\'a',
    ],
  },
  {
    region: "Qoraqalpog'iston",
    keywords: [
      'каракалпак', 'қорақалпоғ', 'қорақалпоқ', 'qoraqalpog', 'karakalpak',
      'нукус', 'nukus',
      'беруни', 'беруний', 'beruniy',
      'турткуль', 'тўрткўл', 'to\'rtko\'l', 'turtkul',
      'элликкала', 'элликқалъа', 'ellikqal\'a',
      'ходжейли', 'хўжайли', 'xo\'jayli',
      'чимбай', 'чимбой', 'chimboy',
      'кунград', 'қўнғирот', 'qo\'ng\'irot', 'kungrad',
      'муйнак', 'мўйноқ', 'mo\'ynoq',
      'тахиаташ', 'тахиатош', 'taxiatosh',
      'амударь', 'амударё', 'amudaryo',
      'кегейли', 'kegeyli',
      'канлыкуль', 'қанликўл', 'qanliko\'l',
      'караузяк', 'қораўзак', 'qorao\'zak',
      'тахтакупыр', 'тахтакўпир', 'taxtako\'pir',
      'шуманай', 'шуманой', 'shumanay',
      'бозатау', 'бўзатов', 'bo\'zatov',
      'мангит', 'манғит', 'mang\'it',
    ],
  },
  {
    region: 'Toshkent',
    keywords: [
      'чирчик', 'чирчиқ', 'chirchiq', 'chirchik',
      'алмалык', 'олмалиқ', 'olmaliq', 'almalyk',
      'ангрен', 'angren',
      'бекабад', 'бекобод', 'bekobod', 'bekabad',
      'янгиюль', 'янгийўл', 'yangiyo\'l', 'yangiyul',
      'ахангаран', 'оҳангарон', 'ohangaron',
      'нурафшан', 'нурафшон', 'nurafshon', 'туйтепа', 'тўйтепа',
      'газалкент', 'ғазалкент', 'g\'azalkent',
      'бостанлык', 'бўстонлиқ', 'bo\'stonliq',
      'бука', 'бўка', 'bo\'ka',
      'аккурган', 'оққўрғон', 'oqqo\'rg\'on',
      'пскент', 'пискент', 'piskent',
      'паркент', 'parkent',
      'кибрай', 'қибрай', 'qibray',
      'зангиата', 'зангиота', 'zangiota',
      'чиназ', 'чиноз', 'chinoz',
      'уртачирчик', 'ўртачирчиқ', 'o\'rtachirchiq',
      'юкоричирчик', 'юқоричирчиқ', 'yuqorichirchiq',
      'куйичирчик', 'қуйичирчиқ', 'quyichirchiq',
      'ташкентская обл', 'тошкент вил', 'toshkent vil',
    ],
  },
  {
    region: 'Toshkent shahri',
    keywords: [
      'ташкент', 'тошкент', 'toshkent', 'tashkent',
      'чиланзар', 'чилонзор', 'chilonzor',
      'юнусабад', 'юнусобод', 'yunusobod',
      'мирзо-улугбек', 'мирзо улуғбек', 'mirzo ulug\'bek',
      'мирабад', 'миробод', 'mirobod',
      'шайхантахур', 'шайхонтоҳур', 'shayxontohur',
      'алмазар', 'олмазор', 'olmazor',
      'учтепа', 'uchtepa',
      'яккасарай', 'яккасарой', 'yakkasaroy',
      'яшнабад', 'яшнобод', 'yashnobod',
      'сергели', 'sergeli',
      'бектемир', 'bektemir',
      'янгихаёт', 'yangihayot',
    ],
  },
];

/**
 * District & city reference anchors across all 14 regions of Uzbekistan.
 * Used when text/name does not specify a region (e.g. "Hotel", "Меҳмонхона", "Центр").
 */
const REGION_ANCHORS: Array<{ region: UzRegionName; lat: number; lng: number }> = [
  // Toshkent shahri
  { region: 'Toshkent shahri', lat: 41.3111, lng: 69.2797 },
  { region: 'Toshkent shahri', lat: 41.2615, lng: 69.2163 }, // Sergeli / Chilonzor
  { region: 'Toshkent shahri', lat: 41.3550, lng: 69.2860 }, // Yunusobod

  // Toshkent viloyati
  { region: 'Toshkent', lat: 41.4689, lng: 69.5822 }, // Chirchiq
  { region: 'Toshkent', lat: 41.5567, lng: 69.7706 }, // Gazalkent / Bo'stonliq
  { region: 'Toshkent', lat: 41.0167, lng: 70.1436 }, // Angren
  { region: 'Toshkent', lat: 40.8447, lng: 69.5983 }, // Olmaliq
  { region: 'Toshkent', lat: 40.9064, lng: 69.6383 }, // Ohangaron
  { region: 'Toshkent', lat: 40.2206, lng: 69.2697 }, // Bekobod
  { region: 'Toshkent', lat: 40.7647, lng: 69.1942 }, // Bo'ka
  { region: 'Toshkent', lat: 40.8969, lng: 69.3494 }, // Piskent
  { region: 'Toshkent', lat: 41.0314, lng: 69.3547 }, // Nurafshon
  { region: 'Toshkent', lat: 40.8878, lng: 69.0469 }, // Oqqo'rg'on
  { region: 'Toshkent', lat: 41.1125, lng: 69.0472 }, // Yangiyo'l
  { region: 'Toshkent', lat: 40.9367, lng: 68.7614 }, // Chinoz
  { region: 'Toshkent', lat: 41.2944, lng: 69.6764 }, // Parkent

  // Sirdaryo viloyati (full district coverage!)
  { region: 'Sirdaryo', lat: 40.4897, lng: 68.7842 }, // Guliston
  { region: 'Sirdaryo', lat: 40.8436, lng: 68.6617 }, // Sirdaryo tumani / Baxt
  { region: 'Sirdaryo', lat: 40.7153, lng: 68.7039 }, // Baxt
  { region: 'Sirdaryo', lat: 40.6736, lng: 68.8383 }, // Sayxunobod
  { region: 'Sirdaryo', lat: 40.5172, lng: 68.6108 }, // Mirzaobod
  { region: 'Sirdaryo', lat: 40.5567, lng: 68.3742 }, // Oqoltin (Sardoba)
  { region: 'Sirdaryo', lat: 40.4083, lng: 68.4200 }, // Sardoba
  { region: 'Sirdaryo', lat: 40.2750, lng: 68.8225 }, // Yangiyer
  { region: 'Sirdaryo', lat: 40.2683, lng: 69.0517 }, // Boyovut
  { region: 'Sirdaryo', lat: 40.2156, lng: 68.8136 }, // Xovos
  { region: 'Sirdaryo', lat: 40.2333, lng: 69.1067 }, // Shirin

  // Jizzax viloyati
  { region: 'Jizzax', lat: 40.1158, lng: 67.8422 }, // Jizzax shahri
  { region: 'Jizzax', lat: 40.5247, lng: 68.0358 }, // Do'stlik
  { region: 'Jizzax', lat: 40.3153, lng: 67.9544 }, // Paxtakor
  { region: 'Jizzax', lat: 40.4869, lng: 67.9347 }, // Arnasoy
  { region: 'Jizzax', lat: 40.5625, lng: 67.7097 }, // Mirzacho'l (Gagarin)
  { region: 'Jizzax', lat: 40.3886, lng: 67.8292 }, // Zafarobod
  { region: 'Jizzax', lat: 40.0906, lng: 68.1714 }, // Zarbdor
  { region: 'Jizzax', lat: 39.9606, lng: 68.3958 }, // Zomin
  { region: 'Jizzax', lat: 40.1264, lng: 68.4944 }, // Dashtobod / Yangiobod
  { region: 'Jizzax', lat: 39.7367, lng: 67.6214 }, // Baxmal
  { region: 'Jizzax', lat: 40.0258, lng: 67.5950 }, // G'allaorol
  { region: 'Jizzax', lat: 40.5667, lng: 67.2500 }, // Forish

  // Samarqand viloyati
  { region: 'Samarqand', lat: 39.6542, lng: 66.9597 }, // Samarqand shahri
  { region: 'Samarqand', lat: 39.7644, lng: 67.2711 }, // Bulung'ur
  { region: 'Samarqand', lat: 39.7014, lng: 67.0933 }, // Jomboy
  { region: 'Samarqand', lat: 39.6011, lng: 67.1200 }, // Toyloq
  { region: 'Samarqand', lat: 39.4022, lng: 67.2431 }, // Urgut
  { region: 'Samarqand', lat: 39.7158, lng: 66.6639 }, // Pastdarg'om (Juma)
  { region: 'Samarqand', lat: 39.8350, lng: 66.8542 }, // Oqdaryo / Payariq
  { region: 'Samarqand', lat: 39.9850, lng: 66.8450 }, // Payariq / Chelak
  { region: 'Samarqand', lat: 39.9664, lng: 66.4861 }, // Ishtixon
  { region: 'Samarqand', lat: 40.2500, lng: 66.6833 }, // Qo'shrabot
  { region: 'Samarqand', lat: 39.8989, lng: 66.2561 }, // Kattaqo'rg'on
  { region: 'Samarqand', lat: 39.9358, lng: 65.9486 }, // Narpay (Oqtosh)
  { region: 'Samarqand', lat: 39.9272, lng: 65.6544 }, // Paxtachi
  { region: 'Samarqand', lat: 39.6075, lng: 66.2861 }, // Nurobod

  // Navoiy viloyati
  { region: 'Navoiy', lat: 40.0844, lng: 65.3792 }, // Navoiy / Karmana
  { region: 'Navoiy', lat: 40.0333, lng: 64.8500 }, // Qiziltepa
  { region: 'Navoiy', lat: 40.0439, lng: 65.9667 }, // Xatirchi
  { region: 'Navoiy', lat: 40.5614, lng: 65.6886 }, // Nurota
  { region: 'Navoiy', lat: 40.2833, lng: 65.1500 }, // Konimex
  { region: 'Navoiy', lat: 41.5744, lng: 64.2000 }, // Zarafshon
  { region: 'Navoiy', lat: 42.1567, lng: 63.5556 }, // Uchquduq
  { region: 'Navoiy', lat: 41.7600, lng: 64.6200 }, // Tomdi

  // Buxoro viloyati
  { region: 'Buxoro', lat: 39.7747, lng: 64.4286 }, // Buxoro shahri
  { region: 'Buxoro', lat: 39.7228, lng: 64.5517 }, // Kogon
  { region: 'Buxoro', lat: 40.1000, lng: 64.6833 }, // G'ijduvon
  { region: 'Buxoro', lat: 40.0300, lng: 64.5172 }, // Vobkent
  { region: 'Buxoro', lat: 40.1200, lng: 64.5017 }, // Shofirkon
  { region: 'Buxoro', lat: 39.9294, lng: 64.3794 }, // Romitan
  { region: 'Buxoro', lat: 39.7433, lng: 64.1744 }, // Jondor
  { region: 'Buxoro', lat: 39.5333, lng: 63.8500 }, // Qorako'l
  { region: 'Buxoro', lat: 39.4150, lng: 63.8033 }, // Olot
  { region: 'Buxoro', lat: 39.5006, lng: 64.7936 }, // Qorovulbozor

  // Qashqadaryo viloyati
  { region: 'Qashqadaryo', lat: 38.8606, lng: 65.7891 }, // Qarshi
  { region: 'Qashqadaryo', lat: 39.0578, lng: 66.8342 }, // Shahrisabz
  { region: 'Qashqadaryo', lat: 39.1167, lng: 66.8833 }, // Kitob
  { region: 'Qashqadaryo', lat: 38.9767, lng: 66.6833 }, // Yakkabog'
  { region: 'Qashqadaryo', lat: 39.0333, lng: 66.5700 }, // Chiroqchi
  { region: 'Qashqadaryo', lat: 38.8167, lng: 66.4667 }, // Qamashi
  { region: 'Qashqadaryo', lat: 38.6208, lng: 66.2481 }, // G'uzor
  { region: 'Qashqadaryo', lat: 38.3567, lng: 66.4694 }, // Dehqonobod
  { region: 'Qashqadaryo', lat: 39.0375, lng: 65.5850 }, // Koson
  { region: 'Qashqadaryo', lat: 39.2556, lng: 65.1528 }, // Muborak
  { region: 'Qashqadaryo', lat: 38.6783, lng: 65.7022 }, // Nishon

  // Surxondaryo viloyati
  { region: 'Surxondaryo', lat: 37.2242, lng: 67.2783 }, // Termiz
  { region: 'Surxondaryo', lat: 38.2675, lng: 67.8989 }, // Denov
  { region: 'Surxondaryo', lat: 38.4106, lng: 67.9450 }, // Sariosiyo / Uzun
  { region: 'Surxondaryo', lat: 38.0000, lng: 67.7833 }, // Sho'rchi
  { region: 'Surxondaryo', lat: 37.8281, lng: 67.5708 }, // Qumqo'rg'on
  { region: 'Surxondaryo', lat: 37.5086, lng: 67.4189 }, // Jarqo'rg'on
  { region: 'Surxondaryo', lat: 37.6753, lng: 67.0156 }, // Sherobod
  { region: 'Surxondaryo', lat: 38.2061, lng: 67.1986 }, // Boysun
  { region: 'Surxondaryo', lat: 37.4600, lng: 67.1500 }, // Angor / Muzrabot

  // Andijon viloyati
  { region: 'Andijon', lat: 40.7821, lng: 72.3442 }, // Andijon shahri
  { region: 'Andijon', lat: 40.6417, lng: 72.2386 }, // Asaka
  { region: 'Andijon', lat: 40.7133, lng: 72.0572 }, // Shahrixon
  { region: 'Andijon', lat: 40.8000, lng: 73.0000 }, // Xonobod
  { region: 'Andijon', lat: 40.7289, lng: 72.7617 }, // Qo'rg'ontepa
  { region: 'Andijon', lat: 40.5067, lng: 72.3133 }, // Marhamat
  { region: 'Andijon', lat: 40.9000, lng: 71.8500 }, // Baliqchi

  // Farg'ona viloyati
  { region: "Farg'ona", lat: 40.3864, lng: 71.7864 }, // Farg'ona shahri
  { region: "Farg'ona", lat: 40.4711, lng: 71.7247 }, // Marg'ilon
  { region: "Farg'ona", lat: 40.5286, lng: 70.9425 }, // Qo'qon
  { region: "Farg'ona", lat: 40.5219, lng: 72.0728 }, // Quva
  { region: "Farg'ona", lat: 40.3567, lng: 71.2847 }, // Rishton
  { region: "Farg'ona", lat: 40.4600, lng: 71.2000 }, // Bag'dod
  { region: "Farg'ona", lat: 40.4358, lng: 70.6103 }, // Beshariq
  { region: "Farg'ona", lat: 40.4200, lng: 71.5000 }, // Oltiariq

  // Namangan viloyati
  { region: 'Namangan', lat: 41.0011, lng: 71.6681 }, // Namangan shahri
  { region: 'Namangan', lat: 41.0033, lng: 71.2367 }, // Chust
  { region: 'Namangan', lat: 40.8736, lng: 71.1089 }, // Pop
  { region: 'Namangan', lat: 41.2500, lng: 71.5500 }, // Kosonsoy
  { region: 'Namangan', lat: 41.0717, lng: 71.8233 }, // Chortoq
  { region: 'Namangan', lat: 41.1136, lng: 72.0792 }, // Uchqo'rg'on
  { region: 'Namangan', lat: 40.9989, lng: 71.5117 }, // To'raqo'rg'on

  // Xorazm viloyati
  { region: 'Xorazm', lat: 41.5500, lng: 60.6333 }, // Urganch
  { region: 'Xorazm', lat: 41.3783, lng: 60.3639 }, // Xiva
  { region: 'Xorazm', lat: 41.8447, lng: 60.3919 }, // Gurlan
  { region: 'Xorazm', lat: 41.6500, lng: 60.3000 }, // Shovot
  { region: 'Xorazm', lat: 41.3194, lng: 61.0742 }, // Hazorasp
  { region: 'Xorazm', lat: 41.3500, lng: 60.8333 }, // Bog'ot
  { region: 'Xorazm', lat: 41.4667, lng: 60.7833 }, // Xonqa

  // Qoraqalpog'iston
  { region: "Qoraqalpog'iston", lat: 42.4531, lng: 59.6103 }, // Nukus
  { region: "Qoraqalpog'iston", lat: 42.4000, lng: 59.4500 }, // Xo'jayli / Taxiatosh
  { region: "Qoraqalpog'iston", lat: 43.0764, lng: 58.9025 }, // Qo'ng'irot
  { region: "Qoraqalpog'iston", lat: 43.7683, lng: 59.0214 }, // Mo'ynoq
  { region: "Qoraqalpog'iston", lat: 42.9333, lng: 59.7833 }, // Chimboy
  { region: "Qoraqalpog'iston", lat: 41.6911, lng: 60.7525 }, // Beruniy
  { region: "Qoraqalpog'iston", lat: 41.5500, lng: 61.0000 }, // To'rtko'l
  { region: "Qoraqalpog'iston", lat: 41.8500, lng: 60.9500 }, // Ellikqal'a (Bo'ston)
  { region: "Qoraqalpog'iston", lat: 42.1156, lng: 60.0597 }, // Mang'it (Amudaryo)
];

function sqDistDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const cosLat = Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const dLat = lat1 - lat2;
  const dLng = (lng1 - lng2) * cosLat;
  return dLat * dLat + dLng * dLng;
}

export function isValidUzCoords(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return lat >= 36.5 && lat <= 46.5 && lng >= 55.5 && lng <= 74.0;
}

/**
 * Detects Uzbekistan region by GPS coordinates (nearest district/city anchor).
 * Returns null if coordinates are outside Uzbekistan or invalid (e.g. 0, 0).
 */
export function detectRegionByCoords(lat?: number | null, lng?: number | null): UzRegionName | null {
  if (!isValidUzCoords(lat, lng)) return null;
  let best: UzRegionName | null = null;
  let bestDist = Infinity;
  for (const a of REGION_ANCHORS) {
    const d = sqDistDeg(lat!, lng!, a.lat, a.lng);
    if (d < bestDist) {
      bestDist = d;
      best = a.region;
    }
  }
  return best;
}

export function detectRegionByText(name = '', address = ''): UzRegionName | null {
  const s = `${name} ${address}`.toLowerCase().replace(/[’`ʻ]/g, "'");
  for (const rule of REGION_RULES) {
    for (const kw of rule.keywords) {
      if (s.includes(kw)) {
        return rule.region;
      }
    }
  }
  return null;
}

/**
 * Detects Uzbekistan region from GPS coordinates AND name/address text.
 * Priority:
 *  1. Valid Uzbekistan GPS coordinates (ground truth — even if a hotel in Sirdaryo is named "Hotel Samarkand").
 *     If the coordinate sits near a regional border between two regions, text keywords break the tie.
 *  2. Text keywords (all 14 regions & districts in RU / UZ Cyrillic / UZ Latin) when GPS is missing/invalid.
 *  3. '—' (never silently guesses a hardcoded region like 'Samarqand').
 */
export function detectRegion(
  name = '',
  address = '',
  lat?: number | null,
  lng?: number | null
): string {
  const byText = detectRegionByText(name, address);

  if (isValidUzCoords(lat, lng)) {
    let bestRegion: UzRegionName | null = null;
    let bestDist = Infinity;
    let secondRegion: UzRegionName | null = null;
    let secondDist = Infinity;

    for (const a of REGION_ANCHORS) {
      const d = sqDistDeg(lat!, lng!, a.lat, a.lng);
      if (d < bestDist) {
        if (bestRegion && bestRegion !== a.region) {
          secondRegion = bestRegion;
          secondDist = bestDist;
        }
        bestDist = d;
        bestRegion = a.region;
      } else if (a.region !== bestRegion && d < secondDist) {
        secondDist = d;
        secondRegion = a.region;
      }
    }

    if (bestRegion) {
      // Near a regional border: let explicit text match break the tie between the two candidate regions
      const nearBorder = secondRegion && bestDist >= secondDist * 0.45;
      if (nearBorder && byText && (byText === bestRegion || byText === secondRegion)) {
        return byText;
      }
      return bestRegion;
    }
  }

  return byText || '—';
}
