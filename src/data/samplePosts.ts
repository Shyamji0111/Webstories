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
  category: 'Cricket';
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
    slug:
