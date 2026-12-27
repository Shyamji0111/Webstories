export interface StorySlide {
  heading: string;
  caption: string;
}

export interface ArticleFaq {
  question: string;
  answer: string;
}

export interface ArticleTable {
  headers: string[];
  rows: string[][];
}

export interface LocalizedArticle {
  title: string;
  excerpt: string;
  sections: { heading: string; paragraphs: string[] }[];
  bullets: string[];
  table: ArticleTable;
  faqs: ArticleFaq[];
  slides: StorySlide[];
}

export interface DemoPost {
  id: number;
  slug: string;
  category: 'Cricket' | 'Automobile' | 'Tech';
  createdAt: string;
  readTime: string;
  images: string[];
  hi: LocalizedArticle;
  en: LocalizedArticle;
}

export const DEMO_POSTS: DemoPost[] = [
  {
    id: 1,
    slug: 'india-test-series-floodlight-strategy-2026',
    category: 'Cricket',
    createdAt: '2026-12-26T08:30:00Z',
    readTime: '5 min read',
    images: [
      '/src/assets/images/news_cricket_stadium_1798305172098.jpg',
      '/src/assets/images/story_cricket_vertical_1798305173955.jpg',
      '/src/assets/images/news_cricket_stadium_1798305172098.jpg',
      '/src/assets/images/story_cricket_vertical_1798305173955.jpg',
    ],
    hi: {
      title: 'फ्लडलाइट्स के नीचे टीम इंडिया का नया मास्टरप्लान: निर्णायक टेस्ट से पहले बड़ा बदलाव',
      excerpt: 'शाम के सेशन में स्विंग और ड्यू फैक्टर से निपटने के लिए भारतीय टीम ने अभ्यास सत्र में खास रणनीति पर काम किया है।',
      sections: [
        {
          heading: 'नई गेंद और फ्लडलाइट्स की चुनौती',
          paragraphs: [
            'भारतीय क्रिकेट टीम आगामी निर्णायक टेस्ट मुकाबले के लिए पूरी तरह तैयार नज़र आ रही है। फ्लडलाइट्स के नीचे शाम के सत्र में गेंदबाज़ी और बल्लेबाज़ी के संतुलन को लेकर टीम प्रबंधन ने अभ्यास के दौरान कई अहम प्रयोग किए हैं।',
            'कोचिंग स्टाफ के अनुसार, शुरुआती 20 ओवरों में नई गेंद की स्विंग सबसे बड़ी चुनौती साबित हो सकती है। इसी कारण शीर्ष क्रम के बल्लेबाज़ों ने स्टंप लाइन को ध्यान में रखते हुए लंबे थ्रो-डाउन सेशन पूरे किए।',
          ],
        },
        {
          heading: 'पिच और गेंदबाज़ी संयोजन',
          paragraphs: [
            'गेंदबाज़ी आक्रमण में तीन तेज़ गेंदबाज़ों के साथ दो स्पिनरों का संयोजन मैदान पर उतारा जा सकता है। पिच क्यूरेटर ने संकेत दिए हैं कि पहले दो दिन तेज़ गेंदबाज़ों को अच्छी उछाल मिलेगी, जबकि चौथे और पाँचवें दिन टर्न निर्णायक भूमिका निभाएगा।',
          ],
        },
      ],
      bullets: [
        'पहले 20 ओवरों में संभलकर खेलने और ऑफ-स्टंप के बाहर गेंद छोड़ने पर जोर।',
        'शाम के समय ड्यू फैक्टर के कारण स्लिप कैचिंग और डीप फील्डिंग में खास ड्रिल्स।',
        'तीन पेसर और दो स्पिनरों के संतुलित कॉम्बिनेशन की मजबूत संभावना।',
      ],
      table: {
        headers: ['सत्र (Session)', 'पिच का मिज़ाज', 'अपेक्षित रणनीति'],
        rows: [
          ['पहला दिन (सुबह)', 'अच्छी उछाल व हल्की स्विंग', 'शीर्ष क्रम द्वारा धैर्यपूर्ण बल्लेबाज़ी'],
          ['शाम का सत्र', 'फ्लडलाइट्स में अतिरिक्त मूवमेंट', 'नई गेंद से विकेट निकालने पर फोकस'],
          ['दिन 4–5', 'सतह टूटने पर टर्न संभव', 'दोनों स्पिनरों द्वारा टाइट लाइन'],
        ],
      },
      faqs: [
        {
          question: 'फ्लडलाइट्स में बल्लेबाज़ी करना अधिक चुनौतीपूर्ण क्यों होता है?',
          answer: 'शाम के समय हवा में नमी और कृत्रिम रोशनी के कारण गेंद की स्विंग और दृश्यता दोनों पर असर पड़ता है।',
        },
        {
          question: 'इस मुकाबले में भारत कितने स्पिनरों के साथ उतर सकता है?',
          answer: 'अभ्यास सत्र के संकेतों के मुताबिक भारत तीन तेज़ गेंदबाज़ों और दो स्पिनरों का संतुलित आक्रमण चुन सकता है।',
        },
        {
          question: 'टॉस जीतने वाली टीम क्या फैसला ले सकती है?',
          answer: 'पहली पारी में बड़ा स्कोर खड़ा करने के लिए टॉस जीतने वाली टीम पहले बल्लेबाज़ी को प्राथमिकता दे सकती है।',
        },
      ],
      slides: [
        { heading: 'फ्लडलाइट्स की जंग', caption: 'शाम के सेशन में स्विंग और ड्यू के लिए खास तैयारी।' },
        { heading: 'टॉप ऑर्डर फोकस', caption: 'नई गेंद के खिलाफ स्टंप लाइन पर नियंत्रण का अभ्यास।' },
        { heading: 'गेंदबाज़ी कॉम्बिनेशन', caption: 'तीन पेसर और दो स्पिनर उतरने की प्रबल संभावना।' },
        { heading: 'पिच का मिज़ाज', caption: 'शुरुआत में उछाल, आखिरी दिनों में टर्न की उम्मीद।' },
        { heading: 'ड्यू फैक्टर', caption: 'सूर्यास्त के बाद नमी से गेंद पर पकड़ अहम होगी।' },
        { heading: 'फील्डिंग ड्रिल्स', caption: 'स्लिप कॉर्डन में तेज़ कैचिंग प्रैक्टिस पर जोर।' },
        { heading: 'टॉस का असर', caption: 'पहली पारी का बड़ा स्कोर मैच का रुख तय करेगा।' },
        { heading: 'पूरी रिपोर्ट पढ़ें', caption: 'विस्तृत पिच रिपोर्ट और FAQs के लिए लेख खोलें।' },
      ],
    },
    en: {
      title: 'Team India’s Floodlight Masterplan: Key Tactical Shift Ahead of the Decisive Test',
      excerpt: 'India fine-tuned batting discipline, slip catching, and bowler rotation under evening lights to counter swing and dew.',
      sections: [
        {
          heading: 'Tackling Swing Under Evening Lights',
          paragraphs: [
            'Ahead of the decisive Test match, India focused heavily on twilight batting drills under floodlights to prepare for extra lateral movement and changing visibility.',
            'Coaching staff emphasized patience during the opening 20 overs against the new ball, with top-order batters spending extended nets practicing judgment outside off stump.',
          ],
        },
        {
          heading: 'Pitch Outlook & Bowling Balance',
          paragraphs: [
            'A balanced attack combining three seamers and two spinners remains the frontrunner. Curators expect lively bounce during the first two days before surface wear brings spinners into play.',
          ],
        },
      ],
      bullets: [
        'Measured shot selection through the first 20 overs against fresh seam movement.',
        'Dedicated twilight slip-catching sessions to account for evening dew.',
        'Strong likelihood of a three-seamer, two-spinner playing XI.',
      ],
      table: {
        headers: ['Phase', 'Expected Surface', 'Tactical Priority'],
        rows: [
          ['Day 1 Morning', 'Firm bounce & seam', 'Protect wickets early'],
          ['Twilight Session', 'Pronounced swing under lights', 'Attack stumps with new ball'],
          ['Days 4–5', 'Dry patches & turn', 'Tight lines from both spinners'],
        ],
      },
      faqs: [
        {
          question: 'Why does batting get harder under floodlights?',
          answer: 'Cooler evening air increases swing movement while shifting light angles challenge depth perception.',
        },
        {
          question: 'How many spinners could India play in this Test?',
          answer: 'India is likely to field two spinners alongside three pace options for all-round balance.',
        },
        {
          question: 'What is the preferred call after winning the toss?',
          answer: 'Batting first to put a strong opening total on the board remains the favored strategy.',
        },
      ],
      slides: [
        { heading: 'Floodlight Showdown', caption: 'India sharpens evening tactics ahead of decisive Test.' },
        { heading: 'New-Ball Discipline', caption: 'Top order practices patience outside off stump.' },
        { heading: 'Balanced Attack', caption: 'Three pacers and two spinners remain frontrunners.' },
        { heading: 'Pitch Forecast', caption: 'Early seam bounce followed by late-match turn.' },
        { heading: 'Dew Factor', caption: 'Evening moisture could shape final-session bowling.' },
        { heading: 'Sharp Slip Drills', caption: 'Extra catching work under artificial lights.' },
        { heading: 'Toss Advantage', caption: 'Big first-innings runs remain crucial to control play.' },
        { heading: 'Read Full Report', caption: 'Tap below for pitch table and match FAQs.' },
      ],
    },
  },
  {
    id: 2,
    slug: 'coastal-range-test-electric-suv-india-2026',
    category: 'Automobile',
    createdAt: '2026-12-26T07:45:00Z',
    readTime: '5 min read',
    images: [
      '/src/assets/images/news_electric_suv_1798305173355.jpg',
      '/src/assets/images/news_cricket_stadium_1798305172098.jpg',
      '/src/assets/images/news_electric_suv_1798305173355.jpg',
      '/src/assets/images/news_smartphone_tech_1798305173846.jpg',
    ],
    hi: {
      title: 'तटीय हाईवे पर नई इलेक्ट्रिक SUV का रियल-वर्ल्ड रेंज टेस्ट: सिंगल चार्ज में कैसा रहा प्रदर्शन?',
      excerpt: 'AC ऑन, हाईवे क्रूज़िंग और तेज़ DC चार्जिंग के वास्तविक आंकड़े भारतीय EV खरीदारों के लिए बड़ा संकेत देते हैं।',
      sections: [
        {
          heading: 'असली भारतीय सड़कों पर परीक्षण',
          paragraphs: [
            'इलेक्ट्रिक वाहन खरीदने वाले ग्राहकों के लिए रियल-वर्ल्ड रेंज और चार्जिंग टाइम सबसे महत्वपूर्ण होते हैं। नई मैट-सिल्वर इलेक्ट्रिक SUV को तटीय हाईवे रूट पर सामान्य ड्राइव मोड में परखा गया।',
            'पूरे सफर के दौरान AC 23 डिग्री पर सेट रहा और घुमावदार पहाड़ी ढलानों पर मल्टी-लेवल रीजेनरेटिव ब्रेकिंग ने बैटरी खपत को काफी संतुलित रखा।',
          ],
        },
        {
          heading: 'चार्जिंग स्पीड और सेफ्टी फीचर्स',
          paragraphs: [
            'DC फास्ट चार्जर से 10% से 80% तक बैटरी चार्ज करने में लगभग 32 मिनट का समय लगा। छह एयरबैग, 360-डिग्री कैमरा और लेवल-2 ADAS लंबी ड्राइव को बेहद सुरक्षित बनाते हैं।',
          ],
        },
      ],
      bullets: [
        'नॉर्मल ड्राइव मोड और 23°C AC पर स्थिर हाईवे एफिशिएंसी।',
        'DC फास्ट चार्जर से 10–80% चार्जिंग लगभग 32 मिनट में।',
        'छह एयरबैग, 360° कैमरा और लेवल-2 ADAS स्टैंडर्ड सुरक्षा पैकेज।',
      ],
      table: {
        headers: ['पैरामीटर', 'सिटी ड्राइव', 'हाईवे क्रूज़'],
        rows: [
          ['AC सेटिंग', '23°C ऑटो', '23°C ऑटो'],
          ['रीजेन मोड', 'लेवल 3 (अधिकतम)', 'लेवल 1 (स्मूद कोस्टिंग)'],
          ['चार्जिंग (10–80%)', 'लगभग 32 मिनट (DC)', 'लगभग 32 मिनट (DC)'],
        ],
      },
      faqs: [
        {
          question: 'DC फास्ट चार्जर से SUV कितनी देर में चार्ज होती है?',
          answer: '10% से 80% तक चार्जिंग में लगभग 32 मिनट का समय लगता है।',
        },
        {
          question: 'क्या रीजेनरेटिव ब्रेकिंग से रेंज बढ़ती है?',
          answer: 'जी हां, ट्रैफिक और ढलान वाली सड़कों पर रीजेन ब्रेकिंग से अतिरिक्त ऊर्जा बैटरी में वापस जाती है।',
        },
        {
          question: 'इसमें कौन-से मुख्य सुरक्षा फीचर्स मिलते हैं?',
          answer: 'छह एयरबैग, 360-डिग्री कैमरा और लेवल-2 ADAS फीचर्स प्रमुख हैं।',
        },
      ],
      slides: [
        { heading: 'कोस्टल EV टेस्ट', caption: 'असली भारतीय सड़कों पर नई इलेक्ट्रिक SUV का परीक्षण।' },
        { heading: 'AC के साथ ड्राइव', caption: '23°C AC और नॉर्मल मोड में भरोसेमंद प्रदर्शन।' },
        { heading: 'रीजेन ब्रेकिंग', caption: 'ढलान वाले मोड़ों पर बैटरी खपत में साफ राहत।' },
        { heading: '32 मिनट फास्ट चार्ज', caption: 'DC चार्जर से 10–80% चार्जिंग का आसान सफर।' },
        { heading: 'शांत केबिन', caption: 'हाईवे स्पीड पर बेहतर साउंड इन्सुलेशन और आराम।' },
        { heading: 'लेवल-2 ADAS', caption: 'लंबी ड्राइव के लिए आधुनिक सुरक्षा असिस्टेंस।' },
        { heading: 'सिटी बनाम हाईवे', caption: 'ब्रेकिंग से शहर में बेहतर ऊर्जा बचत मिली।' },
        { heading: 'पूरा रिव्यू पढ़ें', caption: 'चार्जिंग तालिका और FAQs के लिए लेख खोलें।' },
      ],
    },
    en: {
      title: 'Coastal Highway Range Test: How the New Electric SUV Performs on Indian Roads',
      excerpt: 'Real-world AC efficiency, regenerative braking gains, and fast DC charging times put to the test.',
      sections: [
        {
          heading: 'Tested Under Everyday Indian Conditions',
          paragraphs: [
            'Real-world range and fast charging matter most to EV buyers. This matte-silver electric SUV was driven across mixed coastal highways with the AC fixed at 23°C in normal mode.',
            'On undulating coastal stretches, multi-level regenerative braking helped recover useful energy without interrupting cruising smoothness.',
          ],
        },
        {
          heading: 'Charging Speed & Highway Safety',
          paragraphs: [
            'A DC fast charger topped the battery from 10% to 80% in roughly 32 minutes. Six airbags, a 360-degree camera, and Level-2 ADAS complete the touring package.',
          ],
        },
      ],
      bullets: [
        'Consistent highway efficiency with climate control locked at 23°C.',
        'Roughly 32-minute 10–80% DC fast charging window.',
        'Six airbags, 360° surround view, and Level-2 ADAS suite.',
      ],
      table: {
        headers: ['Metric', 'City Traffic', 'Highway Cruise'],
        rows: [
          ['Climate Control', '23°C Auto', '23°C Auto'],
          ['Regen Setting', 'Level 3 (Strong)', 'Level 1 (Coasting)'],
          ['DC Fast Charge', '~32 min (10–80%)', '~32 min (10–80%)'],
        ],
      },
      faqs: [
        {
          question: 'How fast does the SUV charge on a DC fast charger?',
          answer: 'It charges from 10% to 80% in roughly 32 minutes on a compatible DC charger.',
        },
        {
          question: 'Does regenerative braking noticeably help range?',
          answer: 'Yes, especially in stop-and-go city traffic and downhill stretches.',
        },
        {
          question: 'What safety gear is offered?',
          answer: 'Six airbags, a 360-degree camera, and Level-2 driver assistance features are key highlights.',
        },
      ],
      slides: [
        { heading: 'Coastal Range Test', caption: 'Real-world highway drive in Indian road conditions.' },
        { heading: 'AC On Efficiency', caption: 'Stable energy usage at 23°C cabin temperature.' },
        { heading: 'Smart Regen Braking', caption: 'Recovers useful charge across undulating terrain.' },
        { heading: '32-Min Fast Charge', caption: 'Quick 10–80% DC top-ups ease highway trips.' },
        { heading: 'Quiet Cabin', caption: 'Refined insulation keeps long drives relaxed.' },
        { heading: 'Level-2 ADAS', caption: 'Modern safety suite supports confident cruising.' },
        { heading: 'City vs Highway', caption: 'Frequent braking favors higher urban efficiency.' },
        { heading: 'Read Full Review', caption: 'Open the article for full specs and FAQs.' },
      ],
    },
  },
  {
    id: 3,
    slug: 'titanium-flagship-smartphone-camera-chip-2026',
    category: 'Tech',
    createdAt: '2026-12-26T06:15:00Z',
    readTime: '4 min read',
    images: [
      '/src/assets/images/news_smartphone_tech_1798305173846.jpg',
      '/src/assets/images/news_electric_suv_1798305173355.jpg',
      '/src/assets/images/news_smartphone_tech_1798305173846.jpg',
      '/src/assets/images/news_cricket_stadium_1798305172098.jpg',
    ],
    hi: {
      title: 'टाइटेनियम फ्रेम और नए कैमरा सेंसर के साथ आया फ्लैगशिप स्मार्टफोन: भारत के लिए क्या है खास?',
      excerpt: 'हल्का टाइटेनियम डिज़ाइन, बेहतर लो-लाइट फोटोग्राफी और पूरे दिन चलने वाली बैटरी क्षमता के साथ नया अपडेट।',
      sections: [
        {
          heading: 'प्रीमियम डिज़ाइन और नया सेंसर',
          paragraphs: [
            'स्मार्टफोन बाजार में इस तिमाही का चर्चित लॉन्च हल्के टाइटेनियम फ्रेम और उन्नत पावर एफिशिएंसी के कारण सुर्खियों में है।',
            'बड़े कैमरा सेंसर ने कम रोशनी में नेचुरल स्किन टोन और कम नॉइज़ के साथ बेहतर डिटेल देने की क्षमता दिखाई है।',
          ],
        },
        {
          heading: 'डिस्प्ले और थर्मल नियंत्रण',
          paragraphs: [
            'एंटी-रिफ्लेक्टिव कोटिंग धूप में स्क्रीन को स्पष्ट रखती है, जबकि स्मार्ट थर्मल मैनेजमेंट लंबे गेमिंग सत्रों में फोन को ठंडा बनाए रखता है।',
          ],
        },
      ],
      bullets: [
        'मजबूत और हल्का ब्रश्ड टाइटेनियम फ्रेम।',
        'बेहतर लो-लाइट फोटोग्राफी के लिए बड़ा मुख्य सेंसर।',
        '120Hz एंटी-रिफ्लेक्टिव डिस्प्ले और लंबा सॉफ्टवेयर सपोर्ट।',
      ],
      table: {
        headers: ['फीचर', 'मुख्य अपग्रेड', 'उपयोगकर्ता लाभ'],
        rows: [
          ['बिल्ड मटेरियल', 'टाइटेनियम फ्रेम', 'हल्का व अधिक टिकाऊ'],
          ['कैमरा', 'बड़ा लो-लाइट सेंसर', 'कम नॉइज़, साफ तस्वीरें'],
          ['डिस्प्ले', 'एंटी-रिफ्लेक्टिव 120Hz', 'तेज़ धूप में साफ स्क्रीन'],
        ],
      },
      faqs: [
        {
          question: 'टाइटेनियम फ्रेम का सबसे बड़ा फायदा क्या है?',
          answer: 'यह पारंपरिक स्टील की तुलना में कम वज़न के साथ मजबूत संरचना प्रदान करता है।',
        },
        {
          question: 'क्या धूप में डिस्प्ले आसानी से दिखता है?',
          answer: 'हाँ, एंटी-रिफ्लेक्टिव कोटिंग चमक को कम करके आउटडोर विज़िबिलिटी बढ़ाती है।',
        },
        {
          question: 'बैटरी बैकअप कैसा है?',
          answer: 'सामान्य से भारी दैनिक उपयोग में यह फोन पूरे दिन का बैकअप देने के लिए डिज़ाइन किया गया है।',
        },
      ],
      slides: [
        { heading: 'टाइटेनियम फ्लैगशिप', caption: 'मजबूत बिल्ड और हल्के डिज़ाइन का नया संगम।' },
        { heading: 'लो-लाइट कैमरा', caption: 'रात की तस्वीरों में अधिक स्पष्टता और रंग।' },
        { heading: '120Hz डिस्प्ले', caption: 'तेज़ धूप में भी आसानी से पढ़ने योग्य स्क्रीन।' },
        { heading: 'स्मार्ट चिपसेट', caption: 'मल्टीटास्किंग और गेमिंग में बेहतर थर्मल संतुलन।' },
        { heading: 'ऑल-डे बैटरी', caption: 'पूरे दिन के भारी उपयोग में भरोसेमंद बैकअप।' },
        { heading: 'लंबे अपडेट्स', caption: 'सुरक्षा पैच और नए फीचर्स का विस्तारित समर्थन।' },
        { heading: 'भारत उपलब्धता', caption: 'ऑनलाइन और ऑफलाइन रिटेल नेटवर्क पर लॉन्च।' },
        { heading: 'स्पेक्स देखें', caption: 'तुलना तालिका और FAQs के लिए लेख खोलें।' },
      ],
    },
    en: {
      title: 'Titanium Flagship Smartphone Lands With Upgraded Low-Light Camera & Efficient Chip',
      excerpt: 'Lighter brushed titanium construction, sharper night photography, and all-day thermal stability lead the update.',
      sections: [
        {
          heading: 'Lighter Build, Stronger Night Imaging',
          paragraphs: [
            'This quarter’s standout flagship refresh focuses on everyday ergonomics via a lighter brushed titanium frame paired with improved battery efficiency.',
            'Its upgraded primary camera sensor captures cleaner low-light shots with natural skin tones and reduced digital noise.',
          ],
        },
        {
          heading: 'Outdoor Display & Thermals',
          paragraphs: [
            'An anti-reflective 120Hz display improves readability in harsh Indian sunlight, while updated thermal controls keep sustained workloads comfortable.',
          ],
        },
      ],
      bullets: [
        'Durable yet lighter brushed titanium perimeter frame.',
        'Larger low-light primary sensor for crisper night shots.',
        '120Hz anti-reflective display with extended software updates.',
      ],
      table: {
        headers: ['Feature', 'Key Upgrade', 'Real-World Benefit'],
        rows: [
          ['Chassis', 'Titanium frame', 'Lighter feel & durability'],
          ['Camera', 'Larger night sensor', 'Lower noise in dim light'],
          ['Display', 'Anti-reflective 120Hz', 'Clearer outdoor readability'],
        ],
      },
      faqs: [
        {
          question: 'Why does a titanium frame matter?',
          answer: 'It reduces overall hand fatigue while preserving structural rigidity.',
        },
        {
          question: 'Is the display easy to read outdoors?',
          answer: 'Yes, the anti-reflective coating cuts glare substantially in direct sunlight.',
        },
        {
          question: 'Can it last a full workday?',
          answer: 'Efficiency gains allow comfortable all-day endurance under heavy usage.',
        },
      ],
      slides: [
        { heading: 'Titanium Flagship', caption: 'Lighter frame meets durable flagship engineering.' },
        { heading: 'Night Camera Boost', caption: 'Larger sensor delivers cleaner low-light detail.' },
        { heading: 'Outdoor Clarity', caption: 'Anti-reflective 120Hz screen shines in sunlight.' },
        { heading: 'Thermal Control', caption: 'Cooler sustained performance during heavy tasks.' },
        { heading: 'All-Day Battery', caption: 'Reliable endurance from morning through night.' },
        { heading: 'Longer Updates', caption: 'Extended security patches keep value higher.' },
        { heading: 'India Availability', caption: 'Rolling out across major online & retail stores.' },
        { heading: 'See Full Specs', caption: 'Open the full article for comparison table & FAQs.' },
      ],
    },
  },
];
