import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api, productsApi } from '../api';
import { db } from '../offline/db';
import { useLang } from '../lang';
import { useAuth } from '../auth';
import { cx } from './ui';
import { IconClipboard, IconX } from './icons';
import CloudAiKeyPanel from './CloudAiKeyPanel';
import {
  askSaasCloudCopilot,
  isNewsOrResearchPrompt,
  speakSaasNeuralVoice,
  stopSaasNeuralVoice,
  getSavedAgentPersona,
  saveAgentPersonaLocal,
  getSavedLanguageMode,
  saveLanguageModeLocal,
  getSavedVoiceEmotion,
  saveVoiceEmotionLocal,
  getSavedVoiceProfile,
  saveVoiceProfileLocal,
  fetchSaasAiSettings,
  formatTextForSpeech,
  saveSaasAiSettings,
  unlockSaasAudio,
} from '../services/saasAiClient';

const PUBLIC_HELP_CHIPS = [
  { labelEn: '🆓 How to start free trial?', labelUr: '🆓 فری ٹرائل کیسے شروع کروں؟', q: 'free trial kaise start karun?' },
  { labelEn: '💰 Pricing & plans', labelUr: '💰 قیمتیں اور پلانز', q: 'pricing aur plans batao' },
  { labelEn: '📦 Which edition for me?', labelUr: '📦 میرے لیے کون سا ایڈیشن؟', q: 'mere business ke liye konsa edition best hai?' },
  { labelEn: '🔐 Login help', labelUr: '🔐 لاگ اِن مدد', q: 'login me masla aa raha hai, madad karein' },
];

function renderRichText(text) {
  const str = String(text || '');
  const parts = str.split(/\*\*([^*]+)\*\*/g);
  return parts.map((part, i) => (i % 2 === 1 ? <strong key={i} className="font-black">{part}</strong> : part));
}

export default function AIAssistantWidget() {
  const { lang, cycleLang } = useLang();
  const isUrdu = lang === 'ur';
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isAuthed } = useAuth();
  const isPosPage = pathname === '/pos';

  // Active business pack detection
  const [currentPack, setCurrentPack] = useState(() => localStorage.getItem('shopigo_active_pack') || 'retail');

  useEffect(() => {
    const handlePack = () => {
      setCurrentPack(localStorage.getItem('shopigo_active_pack') || 'retail');
    };
    window.addEventListener('shopigo_pack_changed', handlePack);
    window.addEventListener('storage', handlePack);
    return () => {
      window.removeEventListener('shopigo_pack_changed', handlePack);
      window.removeEventListener('storage', handlePack);
    };
  }, []);

  // Pack intelligence configuration (Pharmigo, Restaurant, Academic, Chakki, etc.)
  const packInfo = useMemo(() => {
    const baseActionChips = [
      { labelEn: '📰 Live News & Briefing', labelUr: '📰 آج کی خبریں و بریفنگ', q: 'Aaj ki Pakistan aur Business market news sunao' },
      { labelEn: '📋 Bulk Paste Items', labelUr: '📋 لسٹ پیسٹ انٹری', action: 'open_bulk_modal' },
      { labelEn: '➕ Add Product', labelUr: '➕ نیا پروڈکٹ ایڈ', action: 'add_prompt' },
      { labelEn: '💰 Update Price/Rate', labelUr: '💰 ریٹ تبدیل کریں', action: 'rate_prompt' },
      { labelEn: '💸 Add Expense', labelUr: '💸 خرچہ درج کریں', action: 'expense_prompt' },
      { labelEn: '🚚 Start Van Trip', labelUr: '🚚 وین ٹرپ روانہ', action: 'van_prompt' },
    ];

    if (currentPack === 'distribution' || currentPack === 'fmcg') {
      return {
        titleEn: 'Distribution & Fleet AI',
        titleUr: 'ڈسٹری بیوشن و وین سیلز AI کوپائلٹ',
        badge: 'FMCG Fleet & Booker',
        badgeColor: 'from-amber-600 to-emerald-600',
        icon: '🚚',
        accentBg: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
        chips: [
          ...baseActionChips,
          { labelEn: '📸 Order Booker Visits', labelUr: '📸 آرڈر بوکر لائیو وزٹ', q: 'aaj order bookers ne kitni shops visit keen aur kitni photos verify huin?' },
          { labelEn: '🚚 Van Mileage & Metres', labelUr: '🚚 وین ٹرپ و میٹر ریڈنگ', q: 'aaj van delivery trips ka start aur end meter, total KM aur diesel hisab batao' },
          { labelEn: '💰 Cash Handover Reconcile', labelUr: '💰 کیش ہینڈ اوور و کریڈٹ', q: 'delivery van driver se kitna cash receive hua aur kitna credit baqi hai?' },
          { labelEn: '📦 Route Order Bookings', labelUr: '📦 روٹ وائز بکنگ آرڈرز', q: 'aaj ke total route orders aur pending delivery challans kitnay hain?' },
        ]
      };
    }
    if (['school', 'madrasa', 'campus', 'academic'].includes(currentPack)) {
      return {
        titleEn: 'Academic & Madrasa AI',
        titleUr: 'اسکول و جامعہ اسلامیہ AI اسسٹنٹ',
        badge: 'Campus ERP',
        badgeColor: 'from-blue-500 to-indigo-600',
        icon: '🏫',
        accentBg: 'bg-blue-500/10 border-blue-500/30 text-blue-400',
        chips: [
          ...baseActionChips,
          { labelEn: '🎓 Today Attendance', labelUr: '🎓 آج کی طالب علم حاضری', q: 'aaj kitnay students hazir aur gher hazir hain?' },
          { labelEn: '📖 Daily Quran Sabaq', labelUr: '📖 روزانہ حفظ قرآن ڈائری', q: 'Quran Hifz sabaq aur tajweed average performance report do' },
          { labelEn: '💰 Fee Collection Dues', labelUr: '💰 فیس چالان وصولی و بقایا', q: 'is maah ki fee collection aur pending arrears kitnay hain?' },
        ]
      };
    }
    if (currentPack === 'chakki') {
      return {
        titleEn: 'Chakki & Mill AI',
        titleUr: 'آٹا چکی و فلور مل AI اسسٹنٹ',
        badge: 'Chakki ERP',
        badgeColor: 'from-yellow-600 to-amber-700',
        icon: '🌾',
        accentBg: 'bg-amber-500/10 border-amber-500/30 text-amber-400',
        chips: [
          ...baseActionChips,
          { labelEn: '🌾 Wheat Stock & Peesai', labelUr: '🌾 گندم اسٹاک و پسائی کٹوتی', q: 'gandum raw stock aur peesai katoti ka hisaab batao' },
          { labelEn: '📦 Flour Bags 5-50kg', labelUr: '📦 تیار آٹا تھیلے اسٹاک', q: '5kg, 10kg, 20kg aur 50kg atta bags kitnay baqi hain?' },
          { labelEn: '📊 Today Cash In-Hand', labelUr: '📊 آج کی نقد آمدنی', q: 'aaj ki peesai aur sale se net cash in hand kitna bana?' },
        ]
      };
    }
    return {
      titleEn: 'Enterprise AI Copilot',
      titleUr: 'اسمارٹ بزنس AI کوپائلٹ',
      badge: 'Live ERP Core',
      badgeColor: 'from-violet-600 via-indigo-600 to-amber-500',
      icon: '✨',
      accentBg: 'bg-violet-500/10 border-violet-500/30 text-violet-400',
      chips: [
        ...baseActionChips,
        { labelEn: '📊 Today Sales Report', labelUr: '📊 آج کی سیل و منافع', q: 'aaj ki sale aur orders kitnay huay?' },
        { labelEn: '⚠️ Low Stock Alerts', labelUr: '⚠️ کم اسٹاک الرٹس', q: 'kon sa stock khatam ho raha hai?' },
        { labelEn: '👥 Customer Ledgers', labelUr: '👥 کسٹمر ادھار کھاتہ', q: 'kis kis customer ka udhar baqi hai?' },
        { labelEn: '💡 Business Growth', labelUr: '💡 منافع کیسے بڑھائیں؟', q: 'karobar aur munafa barhane ke mashwaray do' },
      ]
    };
  }, [currentPack]);

  // Widget visibility & display mode ('corner_popup' vs 'drawer')
  const [isOpen, setIsOpen] = useState(false);
  const [displayMode, setDisplayMode] = useState('corner_popup'); // 'corner_popup' | 'drawer'
  const [brief, setBrief] = useState(null);

  // Bulk Paste State
  const [showBulkPasteModal, setShowBulkPasteModal] = useState(false);
  const [bulkPasteInput, setBulkPasteInput] = useState('');

  // Chat conversation
  const [messages, setMessages] = useState(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: isUrdu
        ? 'السلام علیکم! میں آپ کا **اسمارٹ بزنس AI کوپائلٹ** ہوں۔ میں آپ کے بزنس کا لائیو ڈیٹا (سیلز، اسٹاک، کھاتہ، منافع) دیکھ سکتا ہوں۔ آپ مجھ سے بول کر یا ٹائپ کر کے کچھ بھی پوچھ سکتے ہیں!'
        : 'Hello! I am your **Enterprise AI Business Copilot**. I have real-time access to your sales, inventory, ledgers, and profits. Ask me anything or tap the microphone to speak!',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      actions: [
        { label: '📊 Today Sales', labelUr: '📊 آج کی سیل رپورٹ', to: '/sales' },
        { label: '⚠️ Low Stock Alert', labelUr: '⚠️ کم اسٹاک الرٹس', to: '/products' },
        { label: '⚡ Fast POS Counter', labelUr: '⚡ پی او ایس کاؤنٹر', to: '/pos' }
      ]
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speechError, setSpeechError] = useState(null);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeVoiceName, setActiveVoiceName] = useState('');
  const [voicesList, setVoicesList] = useState([]);

  // Dynamically load and cache browser voices (handles async voice loading in Chrome/Edge/Safari)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const populateVoices = () => {
      const v = window.speechSynthesis.getVoices() || [];
      if (v.length > 0) setVoicesList(v);
    };
    populateVoices();
    window.speechSynthesis.onvoiceschanged = populateVoices;
    return () => {
      if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const messagesEndRef = useRef(null);
  const [showKeySettings, setShowKeySettings] = useState(false);
  const [aiMood, setAiMood] = useState('warm');
  const [agentPersona, setAgentPersona] = useState(() => getSavedAgentPersona('shopigo'));
  const [voiceEmotion, setVoiceEmotion] = useState(() => getSavedVoiceEmotion('shopigo'));
  const [voiceProfile, setVoiceProfile] = useState(() => getSavedVoiceProfile('shopigo'));
  const recognitionRef = useRef(null);

  useEffect(() => {
    let active = true;
    void fetchSaasAiSettings('shopigo').then((s) => {
      if (!active || !s?.preferences) return;
      if (s.preferences.agentPersona) {
        setAgentPersona(s.preferences.agentPersona);
        saveAgentPersonaLocal('shopigo', s.preferences.agentPersona);
      }
      if (s.preferences.languageMode) {
        setSpeechLang(s.preferences.languageMode);
        saveLanguageModeLocal('shopigo', s.preferences.languageMode);
      }
      if (s.preferences.voiceEmotion) {
        setVoiceEmotion(s.preferences.voiceEmotion);
        saveVoiceEmotionLocal('shopigo', s.preferences.voiceEmotion);
      }
      if (s.preferences.voiceProfile !== undefined) {
        setVoiceProfile(s.preferences.voiceProfile || '');
        saveVoiceProfileLocal('shopigo', s.preferences.voiceProfile || '');
      }
    });
    return () => { active = false; };
  }, []);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Load business brief when opened
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    api('/api/ai/brief')
      .then((data) => {
        if (alive && data?.ok) setBrief(data);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [isOpen]);

  // Global Keyboard Shortcut: Alt + A or Ctrl + Space toggles AI
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.altKey && (e.key === 'a' || e.key === 'A')) || (e.ctrlKey && e.code === 'Space')) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Speech language preference ('auto' | 'roman_urdu' | 'en' | 'urdu' | 'ps' | 'ar')
  const [speechLang, setSpeechLang] = useState(() => getSavedLanguageMode('shopigo') || localStorage.getItem('shopigo_speech_lang') || 'auto');

  // Keep the speech-language label honest: unless the user explicitly cycled
  // the speech language, it follows the app language — a stale persisted
  // 'roman_urdu' must not keep showing "Roman" while the app is in English.
  useEffect(() => {
    if (localStorage.getItem('shopigo_speech_lang_explicit') === '1') return;
    setSpeechLang('auto');
  }, [isUrdu]);

  const speechLangLabel =
    speechLang === 'auto'
      ? `Auto · ${isUrdu ? 'اردو' : 'EN'}`
      : speechLang === 'roman_urdu'
        ? 'Roman'
        : speechLang === 'ps'
          ? 'پښتو'
          : speechLang === 'urdu' || speechLang === 'ur'
            ? 'اردو'
            : speechLang === 'en'
              ? 'EN'
              : speechLang === 'hi'
                ? 'Hinglish'
                : 'عربي';

  const cycleSpeechLang = () => {
    const list = ['auto', 'roman_urdu', 'en', 'urdu', 'ps', 'ar'];
    const next = list[(list.indexOf(speechLang) + 1) % list.length];
    setSpeechLang(next);
    localStorage.setItem('shopigo_speech_lang', next);
    localStorage.setItem('shopigo_speech_lang_explicit', next === 'auto' ? '0' : '1');
    const lm = next === 'en' ? 'en' : next === 'roman_urdu' ? 'roman_urdu' : next === 'urdu' ? 'urdu' : 'auto';
    saveLanguageModeLocal('shopigo', lm);
    void saveSaasAiSettings('shopigo', { preferences: { languageMode: lm } });
  };

  // Detect incoming query language style (respects explicit English / Roman Urdu / Urdu / Pashto selection first)
  const detectQueryLang = (text) => {
    if (speechLang === 'en') return 'en';
    if (speechLang === 'roman_urdu' || speechLang === 'hi') return 'roman_urdu';
    if (speechLang === 'urdu' || speechLang === 'ur') return 'ur_script';
    if (speechLang === 'ps') return 'pashto';
    if (speechLang === 'ar') return 'ar';
    if (!text) return isUrdu ? 'ur_script' : 'en';
    const lower = text.toLowerCase();

    // 1. Pashto Unicode specific letters and vocabulary
    const pashtoUnicodeRegex = /[\u069A\u0685\u0681\u0689\u0695\u06BC\u0696\u067C\u06CD\u06D0]/;
    const pashtoScriptWords = [
      'څنګه', 'ښه', 'خرڅلاو', 'ګودام', 'پور', 'پيسې', 'روپۍ', 'نننی', 'نننۍ', 'راکړه',
      'ورکړه', 'ګټه', 'تاوان', 'خرڅ', 'څومره', 'ورزیات', 'کړه', 'کړی', 'ګاډی', 'ډرائیور',
      'پیرودونکی', 'بیه', 'نرخ', 'اوړه', 'غنم', 'درملتون', 'روغتون', 'بوجۍ', 'مننه', 'روغ',
      'کلدارې', 'اضافه کړه'
    ];
    if (pashtoUnicodeRegex.test(text) || pashtoScriptWords.some((w) => text.includes(w))) {
      return 'pashto';
    }

    // 2. Roman Pashto
    const romanPashtoWords = [
      'sangay', 'sanga', 'nananai', 'kharsoong', 'por', 'pise', 'dawa', 'gudam', 'kharcha',
      'daal kawa', 'wazyata', 'raoray', 'gari', 'saman', 'kaldare', 'staso', 'zama', 'dera',
      'manana', 'kharkh', 'naway', 'kawom', 'kawi', 'chahta'
    ];
    const words = lower.split(/[\s,.\-!?:;]+/);
    if (words.some((w) => romanPashtoWords.includes(w))) {
      return 'roman_pashto';
    }

    // 3. Urdu Script
    if (/[\u0600-\u06FF]/.test(text)) {
      return 'ur_script';
    }

    // 4. Roman Urdu
    const romanUrduWords = [
      'kardo', 'kar do', 'kr do', 'kro', 'kr', 'karo', 'karna', 'kese', 'kesy', 'kaise', 'batao', 'bata', 'kitna', 'kitni',
      'kitnay', 'hai', 'hain', 'ho', 'horha', 'raha', 'rahi', 'mein', 'main', 'mai', 'ko', 'ka', 'ki', 'ke', 'aur', 'kuch', 'hoga', 'hogi',
      'chahiye', 'khatam', 'dalo', 'daal', 'bhai', 'shamil', 'rupay', 'rupe', 'qeemat', 'keemat',
      'maal', 'tadad', 'tedad', 'aj', 'aaj', 'kal', 'konsa', 'konsi', 'kahan', 'kab', 'kyun', 'wala', 'wali',
      'wale', 'bhejo', 'dikhao', 'khol', 'kholo', 'udhar', 'kharcha', 'kharch', 'munafa',
      'khud', 'skty', 'sakte', 'ap', 'aap', 'koi', 'ye', 'yeh', 'wo', 'abi', 'abhi', 'tak', 'nai', 'nahi', 'han', 'haan', 'ji', 'deshbord', 'tarikh', 'waqt'
    ];
    const hits = words.filter((w) => romanUrduWords.includes(w)).length;
    if (hits >= 1 || /kardo|kese|kesy|kaise|batao|kitna|kitnay|hoga|khatam|daal|khud|skty|horha|kholo|abhi|nahi/i.test(lower)) {
      return 'roman_urdu';
    }

    return isUrdu ? 'ur_script' : 'en';
  };

  // Web Speech API Voice Recognition setup (with Pashto, Urdu, English, Hindi, Arabic)
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;

      if (speechLang === 'ps') recognition.lang = 'ps-PK';
      else if (speechLang === 'ur') recognition.lang = 'ur-PK';
      else if (speechLang === 'en') recognition.lang = 'en-US';
      else if (speechLang === 'hi') recognition.lang = 'hi-IN';
      else if (speechLang === 'ar') recognition.lang = 'ar-SA';
      else recognition.lang = isUrdu ? 'ur-PK' : 'en-PK';

      recognition.onstart = () => {
        setIsListening(true);
        setSpeechError(null);
      };

      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          setInput(transcript);
          handleSend(transcript);
        }
      };

      recognition.onerror = (event) => {
        console.warn('Speech recognition error:', event.error);
        setSpeechError(isUrdu ? 'آواز ریکارڈ نہیں ہو سکی' : 'Mic error');
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    }
  }, [isUrdu, speechLang]);

  const toggleVoiceInput = () => {
    if (!recognitionRef.current) {
      alert(isUrdu ? 'آپ کا براؤزر وائس ٹائپنگ سپورٹ نہیں کرتا۔ گوگل کروم یا مائیکروسافٹ ایج استعمال کریں۔' : 'Browser does not support Speech Recognition. Use Chrome or Edge.');
      return;
    }
    if (isListening) {
      recognitionRef.current.stop();
    } else {
      try {
        if (speechLang === 'ps') recognitionRef.current.lang = 'ps-PK';
        else if (speechLang === 'ur') recognitionRef.current.lang = 'ur-PK';
        else if (speechLang === 'en') recognitionRef.current.lang = 'en-US';
        else if (speechLang === 'hi') recognitionRef.current.lang = 'hi-IN';
        else if (speechLang === 'ar') recognitionRef.current.lang = 'ar-SA';
        else recognitionRef.current.lang = isUrdu ? 'ur-PK' : 'en-PK';
        recognitionRef.current.start();
      } catch (e) {
        recognitionRef.current.stop();
      }
    }
  };

  const stopSpeaking = () => {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
  };

  // Phonetic smoothing for Roman Urdu & Hinglish text so English & South Asian voices articulate authentically
  const normalizeRomanUrduPhonetics = (text) => {
    if (!text) return '';
    return text
      // Common prepositions and verb combinations
      .replace(/\bpar\s+jayein\b/gi, 'par jaaein')
      .replace(/\bpe\s+jayein\b/gi, 'pay jaaein')
      .replace(/\bpar\s+click\s+karein\b/gi, 'par click karain')
      .replace(/\bpe\s+click\s+karein\b/gi, 'pay click karain')
      .replace(/\bpar\s+karein\b/gi, 'par karain')
      .replace(/\bpar\s+rahein\b/gi, 'par rahain')
      // Verbs and conjugations
      .replace(/\bjayein\b/gi, 'jaaein')
      .replace(/\bjayen\b/gi, 'jaa-ein')
      .replace(/\baayein\b/gi, 'aaein')
      .replace(/\baayen\b/gi, 'aa-ein')
      .replace(/\bkarein\b/gi, 'karain')
      .replace(/\bkaren\b/gi, 'karain')
      .replace(/\bho\s+jayega\b/gi, 'ho jaayega')
      .replace(/\bho\s+jayegi\b/gi, 'ho jaayegi')
      .replace(/\bhoga\b/gi, 'hogaa')
      .replace(/\bhogi\b/gi, 'hogee')
      .replace(/\bhonge\b/gi, 'hongay')
      .replace(/\bchahiye\b/gi, 'chaahiye')
      .replace(/\bchahein\b/gi, 'chaahain')
      .replace(/\btariqa\b|\btareeqa\b/gi, 'tareeqa')
      .replace(/\bmehfooz\b/gi, 'meh-fooz')
      .replace(/\bshukriya\b/gi, 'shukriya')
      .replace(/\bwasooli\b/gi, 'vasooli')
      .replace(/\bkhatam\b/gi, 'khatam')
      .replace(/\bakhrajaat\b/gi, 'akhrajaat')
      .replace(/\bpoochein\b/gi, 'poochhein')
      .replace(/\blazmi\b/gi, 'laazmi')
      .replace(/\bkeemat\b|\bqeemat\b/gi, 'qeemat')
      .replace(/\brupay\b|\brupe\b/gi, 'rupay')
      .replace(/\bbatao\b/gi, 'bataao')
      .replace(/\bbataiye\b/gi, 'bataayein')
      .replace(/\bdein\b/gi, 'dain')
      .replace(/\blein\b/gi, 'lain')
      .replace(/\bdalo\b/gi, 'daalo')
      .replace(/\bdaal\s+do\b/gi, 'daal do')
      .replace(/\btheek\b|\btek\b/gi, 'theek')
      .replace(/\bkitna\b/gi, 'kitnaa')
      .replace(/\bkitnay\b/gi, 'kitnay')
      .replace(/\bkitni\b/gi, 'kitnee')
      .replace(/\bzarurat\b|\bzaroorat\b/gi, 'zaroorat')
      .replace(/\bdekhein\b/gi, 'dekhain')
      .replace(/\bkholiye\b|\bkholein\b/gi, 'kholain')
      .replace(/\bkijiye\b/gi, 'keejiye')
      .replace(/\bmadrasa\b/gi, 'madrasaa');
  };

  // Text to Speech playback: Neural Cloud Expressive Voice (Gemini 3.8 / Edge) -> Strict-Gender Browser Fallback
  const speakBrowserFallback = (text) => {
    if (!window.speechSynthesis || !text) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);

    // 1. Clean speech text thoroughly (never reads 1., timestamps, .., ,, or markdown)
    let cleanText = formatTextForSpeech(text);

    if (!cleanText) return;

    // 2. Identify Script & Language
    const isPashtoScript = /[\u069A\u0685\u0681\u0689\u0695\u06BC\u0696\u067C\u06CD\u06D0]/.test(cleanText);
    const hasArabicChars = /[\u0600-\u06FF]/.test(cleanText);
    const isArabicScript = hasArabicChars && !isPashtoScript && !/[\u0679\u0688\u0691\u06D2\u06AF\u0686\u067E]/.test(cleanText) && speechLang === 'ar';
    const isUrduScript = hasArabicChars && !isPashtoScript && !isArabicScript;

    // Detect Roman Urdu / Hinglish
    const lowerWords = cleanText.toLowerCase().split(/[\s,.\-!?:;]+/);
    const romanUrduIndicators = [
      'par', 'jayein', 'karein', 'karo', 'karna', 'hai', 'hain', 'mein', 'ko', 'ka', 'ki', 'ke',
      'aur', 'kuch', 'hoga', 'hogi', 'chahiye', 'khatam', 'dalo', 'rupay', 'qeemat', 'aaj',
      'kal', 'konsa', 'batao', 'udhar', 'kharcha', 'munafa', 'mehfooz', 'tariqa', 'wasooli', 'khabrain'
    ];
    const hasRomanUrdu = !hasArabicChars && (
      speechLang === 'roman_urdu' ||
      speechLang === 'hi' ||
      (speechLang !== 'en' && lowerWords.some((w) => romanUrduIndicators.includes(w)))
    );

    // Apply phonetic smoothing for Roman Urdu/Hinglish
    if (hasRomanUrdu) {
      cleanText = normalizeRomanUrduPhonetics(cleanText);
    }

    const utterance = new SpeechSynthesisUtterance(cleanText);
    const allVoices = (voicesList && voicesList.length > 0) ? voicesList : (window.speechSynthesis.getVoices() || []);
    const maleRx = /\b(?:david|mark|george|ravi|prabhat|asad|salman|hemant|madhur|rishi|arjun|kabir|guy|andrew|brian|christopher|eric|roger|steffan|daniel|ryan|james|oliver|arthur|thomas|aaron|fred|alex|male)\b/i;
    const femaleRx = /\b(?:zira|heera|neerja|swara|aria|jenny|ava|emma|sonia|libby|uzma|gul|kalpana|sara|salma|fatima|female)\b/i;
    const genderPool = allVoices.filter((v) =>
      agentPersona === 'male' ? !femaleRx.test(v.name) : !maleRx.test(v.name)
    );
    const voices = genderPool.length > 0 ? genderPool : allVoices;
    const pickExplicitGender = (list) =>
      agentPersona === 'male'
        ? list.find((v) => maleRx.test(v.name)) || list[0]
        : list.find((v) => femaleRx.test(v.name)) || null;

    const softStyle = voiceEmotion === 'romantic' || voiceEmotion === 'soft';
    let bestVoice = null;
    let rate = softStyle ? 0.94 : 1.01;
    let pitch = agentPersona === 'female' ? (softStyle ? 1.08 : 1.05) : 0.95;

    if (isPashtoScript || speechLang === 'ps') {
      bestVoice = pickExplicitGender(voices.filter((v) => (v.lang.startsWith('ps') || v.name.toLowerCase().includes('pashto')) && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('ps') || v.name.toLowerCase().includes('pashto'))) ||
                  pickExplicitGender(voices.filter((v) => (v.lang.startsWith('ur') || v.name.toLowerCase().includes('urdu')) && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('ur') || v.name.toLowerCase().includes('urdu'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('en'))) ||
                  voices[0];
      utterance.lang = bestVoice ? bestVoice.lang : 'ur-PK';
      rate = softStyle ? 0.93 : 0.96;
    } else if (isArabicScript || speechLang === 'ar') {
      bestVoice = pickExplicitGender(voices.filter((v) => (v.lang.startsWith('ar') || v.name.toLowerCase().includes('arabic')) && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('ar') || v.name.toLowerCase().includes('arabic'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('en')));
      utterance.lang = bestVoice ? bestVoice.lang : 'ar-SA';
      rate = softStyle ? 0.93 : 0.96;
    } else if (isUrduScript || (speechLang === 'urdu' && hasArabicChars)) {
      bestVoice = pickExplicitGender(voices.filter((v) => (v.lang.startsWith('ur') || /urdu|uzma/i.test(v.name)) && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('ur') || v.name.toLowerCase().includes('urdu'))) ||
                  pickExplicitGender(voices.filter((v) => (v.lang.startsWith('hi') || v.name.toLowerCase().includes('hindi')) && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('hi') || v.name.toLowerCase().includes('hindi'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('en')));
      utterance.lang = bestVoice ? bestVoice.lang : 'ur-PK';
      rate = softStyle ? 0.93 : 0.96;
    } else if (hasRomanUrdu) {
      bestVoice = pickExplicitGender(voices.filter((v) => (v.lang.includes('en-IN') || v.lang.includes('en-PK') || /india|neerja|prabhat/i.test(v.name)) && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.includes('en-IN') || v.lang.includes('en-PK') || /india|neerja|heera|veena/i.test(v.name))) ||
                  pickExplicitGender(voices.filter((v) => (v.lang.startsWith('hi') || v.name.toLowerCase().includes('hindi')) && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('hi') || v.name.toLowerCase().includes('hindi'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.includes('en-GB') && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('en'))) ||
                  voices[0];
      utterance.lang = bestVoice ? bestVoice.lang : 'en-IN';
      rate = softStyle ? 0.95 : 1.01;
    } else {
      bestVoice = pickExplicitGender(voices.filter((v) => v.lang.startsWith('en') && v.name.includes('Natural'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.includes('en-IN') || v.lang.includes('en-PK'))) ||
                  pickExplicitGender(voices.filter((v) => v.lang.startsWith('en'))) ||
                  voices[0];
      utterance.lang = bestVoice ? bestVoice.lang : 'en-US';
      rate = softStyle ? 0.96 : 1.03;
    }

    if (bestVoice) {
      utterance.voice = bestVoice;
      const cleanVoiceName = bestVoice.name
        .replace(/Online \(Natural\)/i, 'Natural')
        .replace(/Desktop/i, '')
        .replace(/Microsoft /i, '')
        .trim();
      setActiveVoiceName(cleanVoiceName);
    } else {
      setActiveVoiceName('Default Browser Voice');
    }

    utterance.rate = rate;
    utterance.pitch = pitch;

    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => {
      setIsSpeaking(false);
      setActiveVoiceName('');
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      setActiveVoiceName('');
    };

    window.speechSynthesis.speak(utterance);
  };

  const speakText = (text, emotionHint = 'warm', forcePlay = false) => {
    if (!forcePlay && !ttsEnabled) return;
    if (!text || !String(text).trim()) return;
    if (forcePlay) unlockSaasAudio();
    const lm = speechLang === 'en' ? 'en' : speechLang === 'roman_urdu' || speechLang === 'hi' ? 'roman_urdu' : speechLang === 'urdu' || speechLang === 'ur' ? 'urdu' : 'auto';
    void speakSaasNeuralVoice({
      product: 'shopigo',
      text,
      persona: agentPersona,
      emotion: emotionHint || voiceEmotion || aiMood || 'warm',
      voiceProfile,
      languageMode: lm,
      rate: 1.0,
      fallbackFn: () => speakBrowserFallback(text),
    });
  };

  const executeShopigoAddProduct = async (text) => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const addedItems = [];

    for (const rawLine of lines) {
      let cleaned = rawLine.replace(/^[\d+.)\-*•\s]+/, '').trim();
      if (!cleaned || cleaned.length < 2) continue;

      if (/^(add products|items list|here is the list|پروڈکٹ لسٹ|لسٹ)/i.test(cleaned)) continue;

      cleaned = cleaned.replace(/^(add product|add item|نیا پروڈکٹ|نیا آئٹم|شامل کرو|پروڈکٹ|item|bhai|ye product|product|dawai|item daal do|dalo|entry kardo|shamil kardo)\s*[:\-]?\s*/i, '').trim();

      // Extract Price (supports English, Urdu script, and Roman Urdu/Hinglish)
      let price = 0;
      const priceMatch = cleaned.match(/(?:price|rate|rs\.?|روپے|قیمت|ریٹ|keemat|qeemat|rupay|rupe|daam|bhav)[:=\s]+(\d+)/i) ||
                         cleaned.match(/(\d+)\s*(?:rs|روپے|کا|کی|rate|price|rupay|rupe)/i);
      if (priceMatch) {
        price = parseInt(priceMatch[1], 10);
      }

      // Extract Stock / Qty (supports English, Urdu script, and Roman Urdu/Hinglish)
      let stock = 20;
      const stockMatch = cleaned.match(/(?:stock|qty|تعداد|اسٹاک|مقدار|tadad|tedad|maal|quantity)[:=\s]+(\d+)/i) ||
                         cleaned.match(/(\d+)\s*(?:pcs|kg|تھیلے|عدد|دانَہ|packs|units|bottles|liters?|ltr|thelay|adad)/i);
      if (stockMatch) {
        stock = parseInt(stockMatch[1], 10);
      }

      // Extract Category
      let category = currentPack === 'grocery' ? 'Grocery' :
                     currentPack === 'chakki' ? 'Chakki' :
                     currentPack === 'cosmetics' ? 'Beauty' :
                     currentPack === 'garments' ? 'Garments' :
                     currentPack === 'pharmacy' ? 'Medicines' : 'General';
      const catMatch = cleaned.match(/(?:category|زمرہ|کیٹیگری)[:=\s]+([\w\u0600-\u06FF\s]+)/i);
      if (catMatch) {
        category = catMatch[1].trim();
      }

      // Clean Name
      let name = cleaned
        .replace(/(?:price|rate|rs\.?|روپے|قیمت|ریٹ|keemat|qeemat|rupay|rupe|daam|bhav)[:=\s]+\d+/gi, '')
        .replace(/(?:stock|qty|تعداد|اسٹاک|مقدار|tadad|tedad|maal|quantity)[:=\s]+\d+/gi, '')
        .replace(/\d+\s*(?:rs|روپے|rate|price|rupay|rupe|pcs|kg|تھیلے|عدد|دانَہ|packs|units|thelay|adad)/gi, '')
        .replace(/(?:category|زمرہ|کیٹیگری)[:=\s]+[\w\u0600-\u06FF\s]+/gi, '')
        .replace(/[-|,:]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (price === 0) {
        const trailing = name.match(/(\d+)\s*$/);
        if (trailing) {
          price = parseInt(trailing[1], 10);
          name = name.replace(/\d+\s*$/, '').trim();
        }
      }

      if (!name || name.length < 2) continue;
      if (price === 0) price = 100;

      const payload = {
        name,
        sale_rate: price,
        purchase_rate: Math.round(price * 0.8),
        stock_qty: stock,
        min_stock: 5,
        unit: 'pcs',
        category,
        pack: currentPack || 'retail',
      };

      try {
        const created = await productsApi.create(payload);
        const savedId = created?.id || `loc-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        const fullProd = { id: savedId, ...payload, ...created };
        await db.products.put(fullProd).catch(() => {});
        addedItems.push(fullProd);
      } catch (err) {
        // Fallback to IndexedDB local store
        const localId = `loc-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        const localProd = { id: localId, ...payload, created_at: new Date().toISOString() };
        await db.products.put(localProd).catch(() => {});
        addedItems.push(localProd);
      }
    }

    if (addedItems.length > 0) {
      window.dispatchEvent(new CustomEvent('shopigo_products_updated', { detail: addedItems }));
      return {
        success: true,
        count: addedItems.length,
        items: addedItems,
      };
    }
    return { success: false, count: 0, items: [] };
  };

  const executeShopigoUpdateProduct = async (text, qLang = 'en') => {
    let prods = [];
    try {
      prods = await db.products.toArray();
    } catch {}
    if (!prods.length) {
      try {
        const res = await productsApi.list();
        prods = Array.isArray(res) ? res : res?.data || [];
      } catch {}
    }

    if (!prods.length) {
      return {
        success: false,
        message: qLang === 'roman_urdu'
          ? 'System mein abhi koi product registered nahi hai.'
          : qLang === 'ur_script'
          ? 'سسٹم میں فی الحال کوئی پروڈکٹ موجود نہیں ہے۔'
          : 'No products currently registered in the database.',
      };
    }

    let newPrice = null;
    let newStock = null;

    const rateMatch = text.match(/(?:rate|price|قیمت|ریٹ|روپے|keemat|qeemat|rupay|rupe|daam|bhav)[:=\s]+(\d+)/i) ||
                      text.match(/(\d+)\s*(?:rs|روپے|کا|کی|کر|kardo|rupay|rupe)/i);
    if (rateMatch) newPrice = parseInt(rateMatch[1], 10);

    const stockMatch = text.match(/(?:stock|اسٹاک|qty|تعداد|tadad|tedad|maal|quantity)[:=\s]+(\d+)/i) ||
                       text.match(/(\d+)\s*(?:pcs|kg|تھیلے|عدد|دانَہ|packs|units|thelay|adad)/i);
    if (stockMatch) newStock = parseInt(stockMatch[1], 10);

    const cleanedText = text
      .toLowerCase()
      .replace(/(?:update|set|change|rate|price|stock|qty|kardo|kar do|kr do|kro|karo|ka|ki|ke|ko|bhai|badal do|rakh do|barha do|kam kardo|قیمت|ریٹ|اسٹاک|تبدیل|کرو|کر دو|نیا|keemat|qeemat|rupay|rupe|maal|tadad|tedad)/gi, '')
      .replace(/\d+/g, '')
      .replace(/[:=,\-.]/g, '')
      .trim();

    const matched = prods.find((p) => {
      const pName = (p.name || '').toLowerCase();
      return cleanedText && (pName.includes(cleanedText) || cleanedText.includes(pName));
    });

    if (!matched) {
      return {
        success: false,
        message: qLang === 'roman_urdu'
          ? `Product "${cleanedText}" nahi mil saka. Baraye mehrbani sahi naam likhein.`
          : qLang === 'ur_script'
          ? `معذرت، پروڈکٹ "${cleanedText}" تلاش نہیں ہو سکا۔ برائے مہربانی درست نام بتائیں۔`
          : `Could not find product matching "${cleanedText}". Please check the product name.`,
      };
    }

    const patch = {};
    if (newPrice !== null) patch.sale_rate = newPrice;
    if (newStock !== null) patch.stock_qty = newStock;

    if (newPrice === null && newStock === null) {
      return {
        success: false,
        message: qLang === 'roman_urdu'
          ? `Product **${matched.name}** mil gaya, lekin naya rate ya stock wazeh nahi hai.`
          : qLang === 'ur_script'
          ? `پروڈکٹ **${matched.name}** مل گیا، مگر نئی قیمت یا اسٹاک واضح نہیں ہے۔`
          : `Found **${matched.name}**, but no new price or stock was specified.`,
      };
    }

    try {
      await productsApi.update(matched.id, { ...matched, ...patch }).catch(() => {});
    } catch {}
    await db.products.put({ ...matched, ...patch }).catch(() => {});
    window.dispatchEvent(new CustomEvent('shopigo_products_updated', { detail: { ...matched, ...patch } }));

    return {
      success: true,
      product: matched,
      newPrice,
      newStock,
    };
  };

  const executeShopigoDeleteProduct = async (text, qLang = 'en') => {
    let prods = [];
    try {
      prods = await db.products.toArray();
    } catch {}
    if (!prods.length) {
      try {
        const res = await productsApi.list();
        prods = Array.isArray(res) ? res : res?.data || [];
      } catch {}
    }

    const cleanedText = text
      .toLowerCase()
      .replace(/(?:delete|remove|حذف|ڈلیٹ|ختم|کر دو|کرو|item|product|پروڈکٹ|bhai|ye|hata do|nikal do|khatam kardo|khatam karo|mita do|delete kardo|delete kar do)/gi, '')
      .trim();

    const matched = prods.find((p) => {
      const pName = (p.name || '').toLowerCase();
      return cleanedText && (pName.includes(cleanedText) || cleanedText.includes(pName));
    });

    if (!matched) {
      return {
        success: false,
        message: qLang === 'roman_urdu'
          ? `Delete karne ke liye product "${cleanedText}" nahi mil saka.`
          : qLang === 'ur_script'
          ? `معذرت، حذف کرنے کے لیے پروڈکٹ "${cleanedText}" نہیں مل سکا۔`
          : `Could not find product matching "${cleanedText}" to delete.`,
      };
    }

    try {
      await productsApi.remove(matched.id).catch(() => {});
    } catch {}
    await db.products.delete(matched.id).catch(() => {});
    window.dispatchEvent(new CustomEvent('shopigo_products_updated', { detail: { id: matched.id, deleted: true } }));

    return {
      success: true,
      product: matched,
    };
  };

  const executeShopigoAddExpense = async (text, qLang = 'en') => {
    let amount = 0;
    const amtMatch = text.match(/(?:amount|rs\.?|روپے|کلدارې|رقم|kharcha|مصرف|خرچہ)[:=\s]+(\d+)/i) ||
                     text.match(/(\d+)\s*(?:rs|روپے|کلدارې|rupay|rupe|pkr)/i) ||
                     text.match(/\b(\d{2,6})\b/);
    if (amtMatch) {
      amount = parseInt(amtMatch[1], 10);
    }
    if (!(amount > 0)) {
      return {
        success: false,
        message: qLang === 'pashto'
          ? 'د مصرف رقم (پيسې) ونه موندل شوې. مهرباني وکړئ رقم ولیکئ.'
          : qLang === 'roman_urdu' || qLang === 'roman_pashto'
          ? 'Kharcha ka amount wazeh nahi hai. Baraye mehrbani raqam likhein.'
          : qLang === 'ur_script'
          ? 'خرچے کی رقم واضح نہیں ہے۔ برائے مہربانی رقم درج کریں۔'
          : 'Could not detect expense amount. Please specify the amount.'
      };
    }

    let category = 'General';
    if (/chai|tea|chay|چائے|چای|samosa|biscuit|nashta|کھانا|روٹی/i.test(text)) category = 'Refreshment';
    else if (/petrol|diesel|fuel|تیل|ڈیزل|پیٹرول|سفر|travel/i.test(text)) category = 'Fuel & Travel';
    else if (/bijli|electric|bill|بجلی|بل/i.test(text)) category = 'Utilities';
    else if (/kiraya|rent|کرایہ|کرایه/i.test(text)) category = 'Rent';
    else if (/tankhwa|salary|تنخواہ|معاش/i.test(text)) category = 'Salary';
    else if (/packing|thela|lifafa|شاپر/i.test(text)) category = 'Packing';

    let note = text
      .replace(/(?:add|create|new|expense|kharcha|خرچہ|مصرف|ایڈ|شامل|اضافه کړه|درج|کرو|کر دو|کړو|kardo|dalo|daal|rupay|rupe|روپے|کلدارې|rs\.?)/gi, '')
      .replace(/\d+/g, '')
      .replace(/[:=,\-.]/g, ' ')
      .trim();
    if (!note || note.length < 2) note = `${category} Expense`;

    try {
      const res = await api('/api/ai/action', {
        method: 'POST',
        body: {
          type: 'create_expense',
          payload: {
            amount,
            note,
            category,
            payment_mode: 'cash'
          }
        }
      });

      if (res?.ok) {
        window.dispatchEvent(new CustomEvent('shopigo_expenses_updated'));
        return {
          success: true,
          voucher_no: res.voucher_no,
          amount,
          note,
          category
        };
      }
      return {
        success: false,
        message: res?.error || 'Expense could not be created.'
      };
    } catch (err) {
      return {
        success: false,
        message: err.message || 'Server error creating expense.'
      };
    }
  };

  const executeShopigoAddCustomer = async (text, qLang = 'en') => {
    let phone = '';
    const phoneMatch = text.match(/(?:phone|mobile|فون|موبائل|شمېره|نمبر)[:=\s]*((?:\+92|03)\d{9})/i) ||
                       text.match(/((?:\+92|03)\d{9})/);
    if (phoneMatch) {
      phone = phoneMatch[1].trim();
    }

    let cleaned = text
      .replace(/(?:add|create|new|customer|گاہک|پیرودونکی|نوی|نیا|ایڈ|شامل|اضافه کړه|درج|کرو|کر دو|banao|kardo|daal do)/gi, '')
      .replace(/(?:phone|mobile|فون|موبائل|شمېره|نمبر)[:=\s]*((?:\+92|03)\d{9})/gi, '')
      .replace(/((?:\+92|03)\d{9})/g, '')
      .replace(/[:=,\-.]/g, ' ')
      .trim();

    const name = cleaned || 'Valued Customer';

    try {
      const res = await api('/api/ai/action', {
        method: 'POST',
        body: {
          type: 'create_customer',
          payload: {
            name,
            phone,
            address: '',
            opening_balance: 0
          }
        }
      });

      if (res?.ok) {
        window.dispatchEvent(new CustomEvent('shopigo_customers_updated'));
        return {
          success: true,
          customer: res.customer || { name, phone }
        };
      }
      return {
        success: false,
        message: res?.error || 'Failed to create customer.'
      };
    } catch (err) {
      return {
        success: false,
        message: err.message || 'Server error creating customer.'
      };
    }
  };

  const executeShopigoStartVanTrip = async (text, qLang = 'en') => {
    let startKm = 1000;
    const kmMatch = text.match(/(?:km|meter|میٹر|reading|کیلومیٹر)[:=\s]+(\d+)/i) ||
                    text.match(/(\d{3,7})\s*(?:km|میٹر|meter)?/i);
    if (kmMatch) {
      startKm = parseInt(kmMatch[1], 10);
    }

    let vehicleNo = 'VAN-01';
    const vehMatch = text.match(/(?:vehicle|van|gadi|car|گاڑی|ګاډی|نمبر)[:=\s]+([A-Za-z0-9\-]+)/i);
    if (vehMatch) {
      vehicleNo = vehMatch[1].toUpperCase();
    }

    try {
      const res = await api('/api/ai/action', {
        method: 'POST',
        body: {
          type: 'start_van_trip',
          payload: {
            vehicle_no: vehicleNo,
            driver_name: 'Delivery Driver',
            start_km: startKm,
            assigned_route: 'City Distribution Route'
          }
        }
      });

      if (res?.ok) {
        window.dispatchEvent(new CustomEvent('shopigo_distribution_updated'));
        return {
          success: true,
          trip: res.trip || { trip_no: 'TRP-NEW', vehicle_no: vehicleNo, start_km: startKm }
        };
      }
      return {
        success: false,
        message: res?.error || 'Failed to start van trip.'
      };
    } catch (err) {
      return {
        success: false,
        message: err.message || 'Server error starting van trip.'
      };
    }
  };

  const executeShopigoNavigation = (text) => {
    const lower = text.toLowerCase();
    const isNavIntent =
      lower.includes('go to') || lower.includes('open') || lower.includes('kholo') ||
      lower.includes('khul') || lower.includes('khol') || lower.includes('dikhao') ||
      lower.includes('لے جاؤ') || lower.includes('کھولو') || lower.includes('دکھاؤ') ||
      lower.includes('خلاصه کړه') || lower.includes('ښکاره کړه') || lower.includes('لاړ شه') ||
      lower.includes('ورشه') || lower.includes('navigation') || lower.includes('screen');

    if (!isNavIntent) return null;

    if (lower.includes('pos') || lower.includes('billing') || lower.includes('counter') || lower.includes('پی او ایس') || lower.includes('بلنگ')) {
      return { route: '/pos', labelEn: 'Fast POS Counter', labelUr: '⚡ پی او ایس کاؤنٹر', labelPs: '⚡ د پلور کاونټر' };
    }
    if (lower.includes('distribution') || lower.includes('van') || lower.includes('ڈسٹری بیوشن') || lower.includes('ګاډی') || lower.includes('وین')) {
      return { route: '/distribution', labelEn: 'Distribution & Fleet Manager', labelUr: '🚚 ڈسٹری بیوشن و وین مینیجر', labelPs: '🚚 د توزیع مدیریت' };
    }
    if (lower.includes('booker') || lower.includes('order booker') || lower.includes('field') || lower.includes('بوکر')) {
      return { route: '/order-booker', labelEn: 'Field Order Booker DSR', labelUr: '📱 فیلڈ آرڈر بوکر', labelPs: '📱 د آرډر بوکر سیستم' };
    }
    if (lower.includes('product') || lower.includes('inventory') || lower.includes('stock') || lower.includes('اسٹاک') || lower.includes('پروڈکٹ') || lower.includes('ګودام')) {
      return { route: '/products', labelEn: 'Inventory & Products Catalog', labelUr: '📦 انوینٹری و مصنوعات', labelPs: '📦 د توکو ګودام' };
    }
    if (lower.includes('customer') || lower.includes('khata') || lower.includes('udhar') || lower.includes('گاہک') || lower.includes('کھاتہ') || lower.includes('پور')) {
      return { route: '/customers', labelEn: 'Customer Accounts & Ledgers', labelUr: '👥 کسٹمر اکاؤنٹس و کھاتہ', labelPs: '👥 د پیرودونکو پورونه' };
    }
    if (lower.includes('supplier') || lower.includes('purchase') || lower.includes('سپلائر') || lower.includes('خریداری')) {
      return { route: '/suppliers', labelEn: 'Suppliers & Purchase Ledger', labelUr: '🏭 سپلائرز کھاتہ', labelPs: '🏭 د عرضه کوونکو حساب' };
    }
    if (lower.includes('expense') || lower.includes('kharcha') || lower.includes('اخراجات') || lower.includes('مصارف')) {
      return { route: '/expenses', labelEn: 'Expense Vouchers & Day Log', labelUr: '💸 اخراجات و واؤچرز', labelPs: '💸 ورځني مصارف' };
    }
    if (lower.includes('report') || lower.includes('analytics') || lower.includes('رپورٹ') || lower.includes('رپوټ')) {
      return { route: '/reports', labelEn: 'Business Analytics & Reports', labelUr: '📊 بزنس رپورٹس', labelPs: '📊 سوداګریز راپورونه' };
    }
    if (lower.includes('kds') || lower.includes('kitchen') || lower.includes('کچن')) {
      return { route: '/kds', labelEn: 'Kitchen Display System (KDS)', labelUr: '🍳 کچن ڈسپلے KDS', labelPs: '🍳 د پخلنځي سکرین' };
    }
    if (lower.includes('table') || lower.includes('dining') || lower.includes('ٹیبل')) {
      return { route: '/tables', labelEn: 'Restaurant Tables & Dine-in', labelUr: '🍽️ ریسٹورنٹ ٹیبلز', labelPs: '🍽️ د میزونو حالت' };
    }
    if (lower.includes('day close') || lower.includes('dayclose') || lower.includes('z report') || lower.includes('ڈے کلوز')) {
      return { route: '/day-close', labelEn: 'POS Day Close & Register', labelUr: '🔒 ڈے کلوز رجسٹر', labelPs: '🔒 د ورځې حساب تړل' };
    }
    if (lower.includes('chakki') || lower.includes('mill') || lower.includes('atta') || lower.includes('چکی') || lower.includes('اوړه')) {
      return { route: '/chakki', labelEn: 'Chakki & Wheat Intake', labelUr: '🌾 آٹا چکی و پسائی', labelPs: '🌾 د غنمو ژرنده' };
    }
    if (lower.includes('hifz') || lower.includes('sabaq') || lower.includes('quran') || lower.includes('حفظ') || lower.includes('سبق')) {
      return { route: '/hifz-diary', labelEn: 'Hifz-e-Quran Sabaq Diary', labelUr: '📖 حفظ قرآن ڈائری', labelPs: '📖 د حفظ قرآن ډایري' };
    }
    if (lower.includes('student') || lower.includes('طالب علم') || lower.includes('شاګرد')) {
      return { route: '/students', labelEn: 'Student Directory', labelUr: '🎓 طالب علم رجسٹر', labelPs: '🎓 د زده کوونکو نوملړ' };
    }
    if (lower.includes('fee') || lower.includes('challan') || lower.includes('فیس')) {
      return { route: '/fees', labelEn: 'Fee Collection Challans', labelUr: '💰 فیس چالان وصولی', labelPs: '💰 د فیس راټولول' };
    }
    if (lower.includes('expiry') || lower.includes('fefo') || lower.includes('ایکسپائری')) {
      return { route: '/expiry', labelEn: 'Pharmigo FEFO Expiry Batches', labelUr: '⏰ ادویات ایکسپائری بیچز', labelPs: '⏰ د درملو د نیټې پای' };
    }
    if (lower.includes('rider') || lower.includes('delivery') || lower.includes('رائیڈر')) {
      return { route: '/rider', labelEn: 'Delivery Rider Mobile Console', labelUr: '🛵 ڈلیوری رائیڈر کنسول', labelPs: '🛵 د تحویلي ډرایور' };
    }

    return null;
  };

  const handleBulkPasteSubmit = async () => {
    if (!bulkPasteInput.trim()) return;
    const inputContent = bulkPasteInput.trim();
    setShowBulkPasteModal(false);
    setBulkPasteInput('');
    await handleSend(inputContent);
  };

  const handleChipClick = (chip) => {
    if (chip.action === 'open_bulk_modal') {
      setShowBulkPasteModal(true);
    } else if (chip.action === 'add_prompt') {
      setInput(speechLang === 'ps' ? 'نوی توکی اضافه کړه: سپر باسمتی وریجې نرخ 380 شتون 50' : isUrdu ? 'نیا پروڈکٹ ایڈ: سپر باسپتی چاول ریٹ 380 اسٹاک 50' : 'Add product Super Basmati Rice rate 380 stock 50');
    } else if (chip.action === 'rate_prompt') {
      setInput(speechLang === 'ps' ? 'د وریجو نرخ 400 کړه' : isUrdu ? 'چاول کا ریٹ 400 کر دو' : 'Update rate of Rice to 400');
    } else if (chip.action === 'expense_prompt') {
      setInput(speechLang === 'ps' ? '500 کلدارې مصرف د چایو اضافه کړه' : isUrdu ? '500 روپے خرچہ چائے ایڈ کرو' : 'Add expense 500 for tea');
    } else if (chip.action === 'van_prompt') {
      setInput(speechLang === 'ps' ? 'ګاډی روان کړه د پیل میټر 12500' : isUrdu ? 'گاڑی روانہ کرو میٹر ریڈنگ 12500' : 'Start van trip start meter 12500');
    } else if (chip.q) {
      handleSend(chip.q);
    }
  };

  const handleSend = async (customPrompt) => {
    const promptToSend = customPrompt || input;
    if (!promptToSend || !promptToSend.trim() || loading) return;

    unlockSaasAudio();
    setShowKeySettings(false);
    setShowBulkPasteModal(false);

    const trimmed = promptToSend.trim();
    const lower = trimmed.toLowerCase();
    const qLang = detectQueryLang(trimmed);

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    // Pre-login: help-only mode. Business data/actions need a signed-in session.
    if (!isAuthed) {
      const helpText = /trial|ٹرائل|free/.test(lower)
        ? (isUrdu ? 'مفت ٹرائل کے لیے Editions صفحے پر اپنا نام، کاروبار کا نام، واٹس ایپ نمبر اور پاس ورڈ لکھیں — آپ کا **30 دن کا مفت ٹرائل پورٹل** فوراً بن جائے گا۔' : 'To start a free trial, open the Editions page and enter your name, business name, WhatsApp number and a password — your **30-day free trial portal** is created instantly.')
        : /price|pricing|قیمت|plan|پلان|cost/.test(lower)
          ? (isUrdu ? 'ہر ایڈیشن کا **30 دن کا مفت ٹرائل** ہے، اس کے بعد **$5/ماہ** یا **$120 تاحیات لائسنس**۔ تفصیل Editions صفحے پر موجود ہے۔' : 'Every edition has a **30-day free trial**, then **$5/month** or a **$120 lifetime license**. See the Editions page for details.')
          : /login|لاگ|password|پاس ورڈ|pin/.test(lower)
            ? (isUrdu ? 'لاگ اِن کے لیے اپنا یوزر نام اور پاس ورڈ استعمال کریں، یا PIN ٹیب سے 4 ہندسوں کا پن درج کریں۔ پاس ورڈ بھول گئے ہیں تو "پاس ورڈ بھول گئے؟" سے ریکوری کی استعمال کریں۔' : 'Sign in with your username and password, or use the PIN tab with your 4-digit PIN. Forgot your password? Use the Recovery Key from the "Forgot password?" link.')
            : (isUrdu ? 'میں لاگ اِن سے پہلے صرف عمومی رہنمائی دے سکتا ہوں (ٹرائل، قیمتیں، لاگ اِن مدد)۔ کاروباری ڈیٹا اور ایکشنز کے لیے براہِ کرم لاگ اِن کریں۔' : 'Before login I can only help with general guidance (trial, pricing, login help). For business data and actions, please sign in first.');
      setMessages((prev) => [...prev, { id: `pub-${Date.now()}`, role: 'assistant', text: helpText, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }]);
      return;
    }

    setLoading(true);

    try {
      // 1. Check for Autonomous Navigation Intent across ERP screens
      const nav = executeShopigoNavigation(trimmed);
      if (nav) {
        navigate(nav.route);
        let navText = '';
        if (qLang === 'pashto') {
          navText = `🚀 ستاسو د امر سره سم سکرین خلاص شو: **${nav.labelPs || nav.labelEn}** پر لاره ولاړئ!`;
        } else if (qLang === 'roman_urdu' || qLang === 'roman_pashto') {
          navText = `🚀 Screen khol di gayi hai: **${nav.labelEn}** par navigate kar diya gaya hai.`;
        } else if (qLang === 'ur_script') {
          navText = `🚀 آپ کی ہدایت کے مطابق **${nav.labelUr}** اسکرین پر منتقل کر دیا گیا ہے۔`;
        } else {
          navText = `🚀 Navigated directly to **${nav.labelEn}**.`;
        }

        const aiMsg = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          isAgentAction: true,
          text: navText,
          actions: [{ label: nav.labelEn, labelUr: nav.labelUr, to: nav.route }],
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, aiMsg]);
        if (ttsEnabled) speakText(aiMsg.text);
        setLoading(false);
        return;
      }

      // 1B. Instant Live Clock / Date query
      if (/(?:what\s+time|current\s+time|time\s+kya|kya\s+time|kitna\s+baja|kitne\s+baje|aaj\s+kya\s+date|today'?s?\s+date|tarikh|تاریخ|وقت|کتنے بجے)/i.test(lower)) {
        const now = new Date();
        const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
        const dateStr = now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        const clockText = qLang === 'roman_urdu' || qLang === 'roman_pashto'
          ? `🕒 Abhi waqt **${timeStr}** hai aur aaj **${dateStr}** hai.`
          : qLang === 'ur_script' || qLang === 'pashto'
            ? `🕒 اس وقت **${timeStr}** بجے ہیں اور آج **${dateStr}** ہے۔`
            : `🕒 Current time is **${timeStr}** on **${dateStr}**.`;
        const aiMsg = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: clockText,
          speechText: qLang === 'roman_urdu' ? `Abhi ${timeStr} ho rahe hain.` : `Current time is ${timeStr}.`,
          time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, aiMsg]);
        if (ttsEnabled) speakText(aiMsg.speechText || aiMsg.text);
        setLoading(false);
        return;
      }

      // 2. Check for Autonomous Expense Creation
      const isExpense = (
        lower.includes('expense') || lower.includes('kharcha') || lower.includes('خرچہ') ||
        lower.includes('مصرف') || lower.includes('masraf') || lower.includes('اخراجات')
      ) && (
        lower.includes('add') || lower.includes('dalo') || lower.includes('daal') ||
        lower.includes('kardo') || lower.includes('ایڈ') || lower.includes('شامل') ||
        lower.includes('اضافه کړه') || lower.includes('درج') || /\d+/.test(trimmed)
      );

      if (isExpense && /\d+/.test(trimmed)) {
        const result = await executeShopigoAddExpense(trimmed, qLang);
        if (result.success) {
          let text = '';
          if (qLang === 'pashto') {
            text = `✅ **مصرف په بریالیتوب سره ثبت شو!**\n\n- د واؤچر شمېره: **${result.voucher_no}**\n- د مصرف اندازه: **Rs. ${result.amount}**\n- وېشنیزه (Category): **${result.category}**\n- جزئیات: **${result.note}**\n\nدا مصرف په لائیو لګښتونو او د ورځې حساب کې خوندي شو.`;
          } else if (qLang === 'roman_urdu' || qLang === 'roman_pashto') {
            text = `✅ **Kharcha Voucher Record Ho Gaya!**\n\n- Voucher No: **${result.voucher_no}**\n- Raqam: **Rs. ${result.amount}**\n- Category: **${result.category}**\n- Note: **${result.note}**\n\nYeh live expenses aur day close ledger mein foran darj ho chuka hai.`;
          } else if (qLang === 'ur_script') {
            text = `✅ **خرچہ واؤچر کامیابی سے درج ہو گیا!**\n\n- واؤچر نمبر: **${result.voucher_no}**\n- رقم: **Rs. ${result.amount}**\n- کیٹیگری: **${result.category}**\n- تفصیل / مد: **${result.note}**\n\nیہ خرچہ لائیو اخراجات رجسٹر اور ڈے کلوز میں خودکار شامل ہو گیا ہے۔`;
          } else {
            text = `✅ **Autonomous Expense Voucher Created!**\n\n- Voucher No: **${result.voucher_no}**\n- Amount: **Rs. ${result.amount}**\n- Category: **${result.category}**\n- Note: **${result.note}**\n\nPosted to expenses ledger and cashflow registers in real-time.`;
          }

          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            isAgentAction: true,
            text,
            actions: [
              { label: '💸 View in Expenses', labelUr: '💸 اخراجات میں دیکھیں', to: '/expenses' },
              { label: '🔒 Day Close Register', labelUr: '🔒 ڈے کلوز رجسٹر', to: '/day-close' }
            ],
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        } else if (result.message) {
          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: result.message,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        }
      }

      // 3. Check for Autonomous Customer Creation
      const isCustomerAdd = (
        lower.includes('customer') || lower.includes('گاہک') || lower.includes('پیرودونکی') ||
        lower.includes('client') || lower.includes('کھاتہ دار')
      ) && (
        lower.includes('add') || lower.includes('naya') || lower.includes('نوی') ||
        lower.includes('نیا') || lower.includes('ایڈ') || lower.includes('create') ||
        lower.includes('banao') || lower.includes('شامل') || lower.includes('اضافه کړه')
      );

      if (isCustomerAdd) {
        const result = await executeShopigoAddCustomer(trimmed, qLang);
        if (result.success) {
          let text = '';
          if (qLang === 'pashto') {
            text = `✅ **نوی پیرودونکی ثبت شو!**\n\n- نوم: **${result.customer.name}**\n- موبایل: **${result.customer.phone || 'نه دی ثبت'}**\n\nاوس تاسو کولی شئ د دې پیرودونکي په نوم پلور یا پور (کھاتہ) ثبت کړئ.`;
          } else if (qLang === 'roman_urdu' || qLang === 'roman_pashto') {
            text = `✅ **Naya Customer Create Ho Gaya!**\n\n- Naam: **${result.customer.name}**\n- Mobile: **${result.customer.phone || 'N/A'}**\n\nAb aap is customer ke naam par POS sale ya udhar khata chala saktay hain.`;
          } else if (qLang === 'ur_script') {
            text = `✅ **نیا گاہک رجسٹر ہو گیا!**\n\n- گاہک کا نام: **${result.customer.name}**\n- موبائل نمبر: **${result.customer.phone || 'درج نہیں'}**\n\nاب آپ اس گاہک کے کھاتے میں بل یا ادھار رجسٹر کر سکتے ہیں۔`;
          } else {
            text = `✅ **Customer Account Created!**\n\n- Name: **${result.customer.name}**\n- Phone: **${result.customer.phone || 'N/A'}**\n\nAvailable immediately across POS billing and customer ledger.`;
          }

          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            isAgentAction: true,
            text,
            actions: [
              { label: '👥 Customer Ledgers', labelUr: '👥 کسٹمر کھاتہ دیکھیں', to: '/customers' },
              { label: '⚡ Fast POS Counter', labelUr: '⚡ فوری پی او ایس کاؤنٹر', to: '/pos' }
            ],
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        } else if (result.message) {
          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: result.message,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        }
      }

      // 4. Check for Autonomous Van Trip Dispatch
      const isVanTrip = (
        lower.includes('van trip') || lower.includes('start trip') || lower.includes('gadi rawana') ||
        lower.includes('گاڑی روانہ') || lower.includes('ګاډی روان کړه') || lower.includes('وین ٹرپ') ||
        lower.includes('van rawana')
      );

      if (isVanTrip) {
        const result = await executeShopigoStartVanTrip(trimmed, qLang);
        if (result.success) {
          let text = '';
          if (qLang === 'pashto') {
            text = `🚚 **د ګاډي نوی سفر پیل شو!**\n\n- د سفر شمېره: **${result.trip.trip_no}**\n- ګاډی: **${result.trip.vehicle_no}**\n- د پیل کیلومیټر: **${result.trip.start_km} KM**\n\nډرایور او د سپارلو چالان په لائیو سیسټم کې ثبت شول.`;
          } else if (qLang === 'roman_urdu' || qLang === 'roman_pashto') {
            text = `🚚 **Delivery Van Trip Shuru Ho Gaya!**\n\n- Trip No: **${result.trip.trip_no}**\n- Gadi: **${result.trip.vehicle_no}**\n- Start Meter: **${result.trip.start_km} KM**\n\nDelivery challans aur driver dispatch active ho chuka hai.`;
          } else if (qLang === 'ur_script') {
            text = `🚚 **ڈلیوری وین ٹرپ روانہ ہو گیا!**\n\n- ٹرپ نمبر: **${result.trip.trip_no}**\n- گاڑی نمبر: **${result.trip.vehicle_no}**\n- روانگی میٹر ریڈنگ: **${result.trip.start_km} KM**\n\nڈلیوری چالان اور ڈرائیور ہینڈ اوور مانیٹرنگ فعال ہو چکی ہے۔`;
          } else {
            text = `🚚 **Van Delivery Trip Dispatched!**\n\n- Trip ID: **${result.trip.trip_no}**\n- Vehicle: **${result.trip.vehicle_no}**\n- Departure Meter: **${result.trip.start_km} KM**\n\nLive tracking and delivery challans logged.`;
          }

          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            isAgentAction: true,
            text,
            actions: [
              { label: '🚚 Distribution Trips', labelUr: '🚚 وین ٹرپ مانیٹرنگ', to: '/distribution' }
            ],
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        } else if (result.message) {
          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: result.message,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        }
      }

      // 5. Check for Add / Bulk Ingestion command
      const isAdd =
        trimmed.includes('\n') ||
        lower.includes('add product') ||
        lower.includes('add item') ||
        lower.includes('نیا پروڈکٹ') ||
        lower.includes('نیا آئٹم') ||
        lower.includes('شامل کرو') ||
        lower.includes('ایڈ کرو') ||
        lower.includes('پروڈکٹ بناؤ') ||
        lower.includes('create product') ||
        lower.includes('add kardo') ||
        lower.includes('daal do') ||
        lower.includes('dalo') ||
        lower.includes('shamil kardo') ||
        lower.includes('entry kardo') ||
        lower.includes('نوی توکی') ||
        lower.includes('اضافه کړه') ||
        lower.includes('new product');

      if (isAdd && /\d+/.test(trimmed)) {
        const result = await executeShopigoAddProduct(trimmed);
        if (result.success) {
          let text = '';
          if (qLang === 'pashto') {
            text = `✅ **ځانګړی عمل بشپړ شو!**\n\nAI کوپائلټ په بریالیتوب سره **${result.count} توکي** په مستقیم ډول ستاسو په ګودام او POS کې اضافه کړل:\n` +
              result.items
                .map((it, i) => `${i + 1}. **${it.name}** - بيه: Rs. ${it.sale_rate} | شتون: ${it.stock_qty} ${it.unit || 'pcs'}`)
                .join('\n') +
              `\n\nتاسو کولی شئ سمدلاسه یې په کاونټر وپلورئ!`;
          } else if (qLang === 'roman_urdu') {
            text = `✅ **Action Mukammal!**\n\nAI Copilot ne **${result.count} product(s)** live inventory aur POS system mein add kar diye hain:\n` +
              result.items
                .map((it, i) => `${i + 1}. **${it.name}** - Rate: Rs. ${it.sale_rate} | Stock: ${it.stock_qty} ${it.unit || 'pcs'}`)
                .join('\n') +
              `\n\nAb ye foran POS billing aur catalogue par live hain!`;
          } else if (qLang === 'ur_script') {
            text = `✅ **خودکار ایکشن مکمل!**\n\nAI اسسٹنٹ نے کامیابی سے **${result.count} پروڈکٹ(س)** لائیو انوینٹری اور POS سسٹم میں ایڈ کر دیے ہیں:\n` +
              result.items
                .map((it, i) => `${i + 1}. **${it.name}** - ریٹ: Rs. ${it.sale_rate} | اسٹاک: ${it.stock_qty} ${it.unit || 'pcs'}`)
                .join('\n') +
              `\n\nآپ انہیں ابھی فوری سیل یا POS کاؤنٹر پر بل کر سکتے ہیں!`;
          } else {
            text = `✅ **Autonomous Action Completed!**\n\nSuccessfully ingested **${result.count} product(s)** directly into your live inventory & POS database:\n` +
              result.items
                .map((it, i) => `${i + 1}. **${it.name}** - Rate: Rs. ${it.sale_rate} | Stock: ${it.stock_qty} ${it.unit || 'pcs'}`)
                .join('\n') +
              `\n\nAvailable immediately across POS counters, product catalogues, and reports.`;
          }

          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            isAgentAction: true,
            text,
            actions: [
              { label: '📦 Products Catalog', labelUr: '📦 تمام پروڈکٹس', to: '/products' },
              { label: '⚡ Fast POS Counter', labelUr: '⚡ فوری پی او ایس کاؤنٹر', to: '/pos' },
            ],
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };

          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        }
      }

      // 6. Check for Update Rate / Stock command
      const hasRateOrStock =
        lower.includes('rate') || lower.includes('price') || lower.includes('stock') ||
        lower.includes('ریٹ') || lower.includes('قیمت') || lower.includes('اسٹاک') ||
        lower.includes('نرخ') || lower.includes('شتون') ||
        lower.includes('keemat') || lower.includes('qeemat') || lower.includes('rupay') ||
        lower.includes('rupe') || lower.includes('tadad') || lower.includes('tedad') ||
        lower.includes('maal') || lower.includes('bhav') || lower.includes('daam');

      const hasActionVerb =
        lower.includes('kardo') || lower.includes('kar do') || lower.includes('kr do') ||
        lower.includes('kro') || lower.includes('karo') || lower.includes('update') ||
        lower.includes('change') || lower.includes('تبدیل') || lower.includes('کر دو') ||
        lower.includes('کړه') || lower.includes('بدل کړه') ||
        lower.includes('set') || lower.includes('badal do') || lower.includes('rakh do') ||
        lower.includes('barha do') || lower.includes('kam kardo');

      const isUpdate = hasRateOrStock && hasActionVerb;

      if (isUpdate && /\d+/.test(trimmed)) {
        const result = await executeShopigoUpdateProduct(trimmed, qLang);
        if (result.success) {
          let text = '';
          if (qLang === 'pashto') {
            text = `⚡ **د نرخ یا سټاک بدلون وشو!**\n\n- د توکي نوم: **${result.product.name}**\n` +
              (result.newPrice !== null ? `- نوی نرخ: **Rs. ${result.newPrice}**\n` : '') +
              (result.newStock !== null ? `- نوی شتون (سټاک): **${result.newStock}**\n` : '') +
              `دا بدلون په لائیو POS او انوینټري کې پلی شو.`;
          } else if (qLang === 'roman_urdu') {
            text = `⚡ **Rate / Stock Update Ho Gaya!**\n\n- Product: **${result.product.name}**\n` +
              (result.newPrice !== null ? `- Naya Rate: **Rs. ${result.newPrice}**\n` : '') +
              (result.newStock !== null ? `- Naya Stock: **${result.newStock}**\n` : '') +
              `Ye tabdeeli live POS counter aur inventory par lagoo ho chuki hai.`;
          } else if (qLang === 'ur_script') {
            text = `⚡ **پروڈکٹ ریٹ / اسٹاک اپ ڈیٹ ہو گیا!**\n\n- پروڈکٹ کا نام: **${result.product.name}**\n` +
              (result.newPrice !== null ? `- نیا ریٹ: **Rs. ${result.newPrice}**\n` : '') +
              (result.newStock !== null ? `- نیا اسٹاک: **${result.newStock}**\n` : '') +
              `یہ تبدیلی لائیو POS کاؤنٹر اور انوینٹری پر فوری لاگو ہو چکی ہے۔`;
          } else {
            text = `⚡ **Product Rate / Stock Updated!**\n\n- Product: **${result.product.name}**\n` +
              (result.newPrice !== null ? `- New Rate: **Rs. ${result.newPrice}**\n` : '') +
              (result.newStock !== null ? `- New Stock: **${result.newStock}**\n` : '') +
              `Updated immediately across live POS and database.`;
          }

          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            isAgentAction: true,
            text,
            actions: [
              { label: '📦 View in Products', labelUr: '📦 پروڈکٹس میں دیکھیں', to: '/products' },
              { label: '⚡ Fast POS Counter', labelUr: '⚡ پی او ایس کاؤنٹر', to: '/pos' },
            ],
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };

          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        } else if (result.message) {
          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: result.message,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        }
      }

      // 7. Check for Delete command
      const isDelete =
        lower.includes('delete product') ||
        lower.includes('remove product') ||
        lower.includes('delete item') ||
        lower.includes('ډلیٹ کرو') ||
        lower.includes('حذف کرو') ||
        lower.includes('ختم کرو') ||
        lower.includes('لیرې کړه') ||
        lower.includes('حذف کړه') ||
        lower.includes('delete kardo') ||
        lower.includes('hata do') ||
        lower.includes('nikal do') ||
        lower.includes('khatam kardo') ||
        lower.includes('mita do') ||
        lower.includes('remove kardo');

      if (isDelete) {
        const result = await executeShopigoDeleteProduct(trimmed, qLang);
        if (result.success) {
          let text = '';
          if (qLang === 'pashto') {
            text = `🗑️ **توکی لیرې شو!**\n\nتوکی **"${result.product.name}"** په بریالیتوب سره له سیسټم او ګودام څخه لرې شو.`;
          } else if (qLang === 'roman_urdu') {
            text = `🗑️ **Product Kamyabi Se Delete Ho Gaya!**\n\n**"${result.product.name}"** ko system aur inventory se hata diya gaya hai.`;
          } else if (qLang === 'ur_script') {
            text = `🗑️ **پروڈکٹ کامیابی سے حذف کر دیا گیا!**\n\nپروڈکٹ **"${result.product.name}"** کو سسٹم اور کیٹلاگ سے ہٹا دیا گیا ہے۔`;
          } else {
            text = `🗑️ **Product Removed!**\n\nProduct **"${result.product.name}"** has been permanently removed from inventory and POS.`;
          }

          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            isAgentAction: true,
            text,
            actions: [
              { label: '📦 Products Catalog', labelUr: '📦 تمام پروڈکٹس', to: '/products' },
            ],
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };

          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        } else if (result.message) {
          const aiMsg = {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: result.message,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          };
          setMessages((prev) => [...prev, aiMsg]);
          if (ttsEnabled) speakText(aiMsg.text);
          setLoading(false);
          return;
        }
      }

      // 4. Default: Query AI Backend (+ Cloud Copilot upgrade for Live News / missing backend / Cloud Keys)
      const history = messages.slice(-6).map((m) => ({ role: m.role, text: m.text }));
      const lm = speechLang === 'en' ? 'en' : speechLang === 'roman_urdu' || speechLang === 'hi' ? 'roman_urdu' : speechLang === 'urdu' || speechLang === 'ur' ? 'urdu' : 'auto';
      let res = null;
      if (!isNewsOrResearchPrompt(trimmed)) {
        try {
          res = await api('/api/ai/chat', {
            method: 'POST',
            body: { prompt: trimmed, history, languageMode: lm, voiceEmotion }
          });
        } catch {
          res = null;
        }
      }

      if (!res || res.mode === 'native_business_engine' || isNewsOrResearchPrompt(trimmed)) {
        const cloudRes = await askSaasCloudCopilot({
          product: 'shopigo',
          prompt: trimmed,
          history,
          agentPersona,
          languageMode: lm,
          voiceEmotion,
          voiceProfile,
          liveContext: {
            pack: currentPack,
            salesToday: brief?.sales_today || 0,
            salesCount: brief?.sales_count || 0,
            expensesToday: brief?.expenses_today || 0,
            netProfit: brief?.net_profit || 0,
            lowStockCount: brief?.low_stock_count || 0,
            activeOrders: brief?.active_orders || 0,
          },
        });
        if (cloudRes && cloudRes.reply && (cloudRes.mode === 'cloud_llm' || cloudRes.mode === 'news_direct' || !res)) {
          if (cloudRes.mood) setAiMood(cloudRes.mood);
          let replyText = cloudRes.reply;
          let cloudActions = cloudRes.action?.route ? [{ label: `Open ${cloudRes.action.route}`, labelUr: 'اسکرین کھولیں', to: cloudRes.action.route }] : (res?.actions || []);
          const cAct = cloudRes.action;
          if (cAct && typeof cAct === 'object') {
            if (cAct.type === 'navigate' && cAct.route) {
              navigate(cAct.route);
            } else if (cAct.type === 'add_product' && cAct.name) {
              const pPrice = Number(String(cAct.price || '100').replace(/[^0-9.]/g, '')) || 100;
              const pStock = Number(String(cAct.stock || '20').replace(/[^0-9.]/g, '')) || 20;
              const prodPayload = {
                name: String(cAct.name).trim(),
                sale_rate: pPrice,
                purchase_rate: Math.round(pPrice * 0.8),
                stock_qty: pStock,
                min_stock: 5,
                unit: 'pcs',
                category: 'General',
                pack: currentPack || 'retail',
              };
              try {
                const created = await productsApi.create(prodPayload);
                await db.products.put({ id: created?.id || `loc-${Date.now()}`, ...prodPayload, ...created }).catch(() => {});
              } catch {
                await db.products.put({ id: `loc-${Date.now()}`, ...prodPayload }).catch(() => {});
              }
              window.dispatchEvent(new CustomEvent('shopigo_products_updated', { detail: prodPayload }));
              replyText = `${replyText}\n\n✅ **Product Added:** **${prodPayload.name}** @ Rs. ${pPrice} (${pStock} pcs)`;
              cloudActions = [{ label: '📦 Open Products', labelUr: 'پروڈکٹس دیکھیں', to: '/products' }];
            } else if (cAct.type === 'update_price' && cAct.name && cAct.price) {
              const newRate = Number(String(cAct.price).replace(/[^0-9.]/g, '')) || 0;
              const list = await db.products.toArray().catch(() => []);
              const target = list.find((p) => (p.name || '').toLowerCase().includes(String(cAct.name).toLowerCase().trim()));
              if (target && newRate > 0) {
                await productsApi.update(target.id, { ...target, sale_rate: newRate }).catch(() => {});
                await db.products.put({ ...target, sale_rate: newRate }).catch(() => {});
                window.dispatchEvent(new CustomEvent('shopigo_products_updated', { detail: target }));
                replyText = `${replyText}\n\n✅ **Price Updated:** **${target.name}** set to Rs. ${newRate}`;
                cloudActions = [{ label: '📦 Open Products', labelUr: 'پروڈکٹس دیکھیں', to: '/products' }];
              }
            } else if (cAct.type === 'create_expense' && cAct.amount) {
              const amt = Number(String(cAct.amount).replace(/[^0-9.]/g, '')) || 0;
              if (amt > 0) {
                await api('/api/ai/action', {
                  method: 'POST',
                  body: { type: 'create_expense', payload: { amount: amt, note: String(cAct.note || 'Expense').trim(), category: 'General', payment_mode: 'cash' } },
                }).catch(() => null);
                window.dispatchEvent(new CustomEvent('shopigo_expenses_updated'));
                replyText = `${replyText}\n\n✅ **Expense Saved:** Rs. ${amt}`;
                cloudActions = [{ label: '💸 View Expenses', labelUr: 'اخراجات دیکھیں', to: '/expenses' }];
              }
            } else if (cAct.type === 'create_customer' && cAct.name) {
              await api('/api/ai/action', {
                method: 'POST',
                body: { type: 'create_customer', payload: { name: String(cAct.name).trim(), phone: String(cAct.phone || ''), address: '', opening_balance: 0 } },
              }).catch(() => null);
              window.dispatchEvent(new CustomEvent('shopigo_customers_updated'));
              replyText = `${replyText}\n\n✅ **Customer Added:** **${String(cAct.name).trim()}**`;
              cloudActions = [{ label: '👥 View Customers', labelUr: 'گاہک دیکھیں', to: '/customers' }];
            }
          }
          res = {
            answer: replyText,
            speechText: cloudRes.speechText,
            emotionHint: cloudRes.emotionHint,
            mode: cloudRes.mode,
            metrics: res?.metrics || [],
            actions: cloudActions,
          };
        }
      }

      const aiMsg = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res?.answer || (isUrdu ? 'کوئی جواب موصول نہیں ہوا' : 'No response generated'),
        speechText: res?.speechText,
        emotionHint: res?.emotionHint,
        mode: res?.mode,
        metrics: res?.metrics || [],
        actions: res?.actions || [],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };

      setMessages((prev) => [...prev, aiMsg]);

      if (ttsEnabled) {
        speakText(aiMsg.speechText || aiMsg.text, aiMsg.emotionHint);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: isUrdu
            ? `⚠️ معذرت، رابطہ میں مسئلہ پیش آیا: ${err.message}`
            : `⚠️ Error processing request: ${err.message}`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleActionClick = (action) => {
    if (action.to) {
      navigate(action.to);
      setIsOpen(false);
    }
  };

  // Draggable floating robot button
  const [dragPos, setDragPos] = useState(() => {
    try {
      const s = localStorage.getItem('shopigo_ai_drag_pos');
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  });
  const curPosRef = useRef(dragPos || { x: 0, y: 0 });
  const dragStartRef = useRef({ startX: 0, startY: 0, left: 0, top: 0, hasMoved: false });

  const onDragStart = (e) => {
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    const rect = e.currentTarget.getBoundingClientRect();
    dragStartRef.current = {
      startX: cx,
      startY: cy,
      left: rect.left,
      top: rect.top,
      hasMoved: false,
    };

    const onMove = (me) => {
      const mx = me.touches ? me.touches[0].clientX : me.clientX;
      const my = me.touches ? me.touches[0].clientY : me.clientY;
      const dx = mx - dragStartRef.current.startX;
      const dy = my - dragStartRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragStartRef.current.hasMoved = true;
        const newX = Math.max(12, Math.min(window.innerWidth - 64, dragStartRef.current.left + dx));
        const newY = Math.max(12, Math.min(window.innerHeight - 64, dragStartRef.current.top + dy));
        curPosRef.current = { x: newX, y: newY };
        setDragPos({ x: newX, y: newY });
      }
    };

    const onEnd = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      if (dragStartRef.current.hasMoved) {
        try {
          localStorage.setItem('shopigo_ai_drag_pos', JSON.stringify(curPosRef.current));
        } catch {}
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove);
    window.addEventListener('touchend', onEnd);
  };

  return (
    <>
      {/* Universal Floating Draggable Robot AI Launcher */}
      <div
        style={dragPos ? { position: 'fixed', left: `${dragPos.x}px`, top: `${dragPos.y}px`, zIndex: 60 } : undefined}
        className={cx(
          'z-50 select-none touch-none',
          !dragPos
            ? (isPosPage ? 'fixed bottom-24 md:bottom-24 start-4 md:start-[236px] lg:start-[268px]' : 'fixed bottom-20 md:bottom-4 end-4')
            : ''
        )}
      >
        <button
          type="button"
          onMouseDown={onDragStart}
          onTouchStart={onDragStart}
          onClick={(e) => {
            if (dragStartRef.current.hasMoved) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            setIsOpen((prev) => !prev);
          }}
          className={cx(
            'relative w-12 h-12 rounded-full text-white shadow-2xl border-2 transition-transform duration-200 hover:scale-110 active:scale-95 cursor-grab active:cursor-grabbing flex items-center justify-center backdrop-blur-md',
            isOpen
              ? 'bg-amber-500 border-amber-300 ring-4 ring-amber-400/40 shadow-amber-500/50'
              : 'bg-gradient-to-tr from-violet-600 via-indigo-600 to-amber-500 border-white/40 shadow-violet-500/40'
          )}
          title={isUrdu ? 'اسمارٹ بزنس AI روبوٹ (ڈریگ کر کے کہیں بھی لے جائیں / کلک کریں)' : 'Smart AI Copilot (Drag to reposition / Click to open)'}
          aria-label="AI Assistant"
        >
          <span className="text-2xl leading-none select-none">🤖</span>
          <span className="flex h-2.5 w-2.5 absolute top-0 end-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-white"></span>
          </span>
        </button>
      </div>

      {/* AI Assistant Popup Window or Drawer */}
      {isOpen && (
        <>
          {/* Backdrop on Mobile or Drawer Mode */}
          <div
            onClick={() => setIsOpen(false)}
            className={cx(
              'fixed inset-0 z-50 bg-black/50 backdrop-blur-xs transition-opacity duration-200',
              displayMode === 'corner_popup' ? 'md:bg-transparent md:pointer-events-none' : 'pointer-events-auto'
            )}
          />

          {/* Container */}
          <div
            className={cx(
              'fixed z-50 bg-neutral-900/98 border text-white flex flex-col shadow-2xl transition-all duration-300 pointer-events-auto',
              displayMode === 'corner_popup'
                ? 'bottom-24 md:bottom-20 end-3 sm:end-6 w-[430px] max-w-[calc(100vw-1.5rem)] h-[620px] max-h-[calc(100vh-7rem)] rounded-3xl border-white/20 shadow-2xl backdrop-blur-xl animate-in zoom-in-95 duration-200'
                : 'inset-y-0 end-0 w-full max-w-lg sm:max-w-xl border-s border-neutral-800 animate-in slide-in-from-right duration-200'
            )}
          >
            {/* Header */}
            <header className="px-4 py-3.5 border-b border-neutral-800 bg-neutral-950/90 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-amber-500 text-white flex items-center justify-center text-lg shadow-md shadow-violet-500/20 shrink-0">
                  {packInfo.icon}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-sm font-black tracking-tight leading-tight break-words">
                      {isUrdu ? packInfo.titleUr : packInfo.titleEn}
                    </h3>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase font-mono bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                      Cloud AI · {aiMood}
                    </span>
                  </div>
                  <span className="text-[10px] text-neutral-400 font-mono block leading-tight break-words">
                    {brief?.has_gemini_key ? 'Gemini 2.0 Flash' : 'Native Business Engine'} • {packInfo.badge}
                  </span>
                </div>
              </div>

              {/* Header Controls */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const nextP = agentPersona === 'female' ? 'male' : 'female';
                    setAgentPersona(nextP);
                    saveAgentPersonaLocal('shopigo', nextP);
                    void saveSaasAiSettings('shopigo', { preferences: { agentPersona: nextP } });
                  }}
                  className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-amber-300 border border-neutral-700 text-[10px] font-bold transition cursor-pointer"
                  title="Switch Agent Voice Persona: MIRA (Female) / APEX (Male)"
                >
                  {agentPersona === 'male' ? '👨 APEX' : '👩 MIRA'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowKeySettings(!showKeySettings)}
                  className={cx(
                    'p-1.5 rounded-lg border text-xs transition cursor-pointer',
                    showKeySettings
                      ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white border-neutral-700'
                  )}
                  title="AI API Keys & Cloud Brain Settings"
                >
                  🔑
                </button>
                {/* Mode toggle: Corner Popup vs Full Drawer */}
                <button
                  onClick={() => setDisplayMode(displayMode === 'corner_popup' ? 'drawer' : 'corner_popup')}
                  className="hidden md:inline-flex p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white border border-neutral-700 text-xs transition cursor-pointer"
                  title={displayMode === 'corner_popup' ? 'Expand to Side Drawer' : 'Dock to Corner Popup'}
                >
                  {displayMode === 'corner_popup' ? '🗖' : '🗗'}
                </button>
                <button
                  onClick={cycleSpeechLang}
                  className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[10px] font-mono font-bold border border-neutral-700 transition cursor-pointer text-amber-300"
                  title="Language Mode (Auto / Roman Urdu / English / Urdu / Pashto / Arabic)"
                >
                  🎙️ {speechLangLabel}
                </button>
                <button
                  onClick={cycleLang}
                  className="px-2 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[11px] font-bold border border-neutral-700 transition cursor-pointer"
                  title="Language: English / Roman Urdu / اردو"
                >
                  {lang === 'en' ? 'EN' : lang === 'ur-roman' ? 'Roman' : 'اردو'}
                </button>
                <button
                  onClick={() => {
                    const nextS = !ttsEnabled;
                    setTtsEnabled(nextS);
                    if (nextS) {
                      speakText(
                        agentPersona === 'male'
                          ? '[warm, confident] Shopigo voice active hai! Main APEX hoon.'
                          : '[warm, delighted] Shopigo voice active hai! Main MIRA hoon.',
                        'delighted',
                        true
                      );
                    } else {
                      stopSaasNeuralVoice();
                    }
                  }}
                  className={cx(
                    'p-1.5 rounded-lg border transition text-xs cursor-pointer',
                    ttsEnabled
                      ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                      : 'bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-white'
                  )}
                  title={ttsEnabled ? 'Voice Reading On' : 'Voice Reading Muted'}
                >
                  {ttsEnabled ? '🔊' : '🔇'}
                </button>
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white border border-neutral-700 text-xs transition cursor-pointer"
                  title="Close (Esc)"
                >
                  ✕
                </button>
              </div>
            </header>

            {/* Cloud AI API Keys Panel */}
            {showKeySettings && (
              <CloudAiKeyPanel
                product="shopigo"
                isUrdu={isUrdu}
                onClose={() => setShowKeySettings(false)}
                onSaved={(saved) => {
                  if (saved.preferences?.agentPersona) setAgentPersona(saved.preferences.agentPersona);
                  if (saved.preferences?.languageMode) setSpeechLang(saved.preferences.languageMode);
                  if (saved.preferences?.voiceEmotion) setVoiceEmotion(saved.preferences.voiceEmotion);
                  if (saved.preferences?.voiceProfile !== undefined) setVoiceProfile(saved.preferences.voiceProfile || '');
                }}
              />
            )}

            {/* Quick Live Snapshot Cards (Hidden when Settings open so chat is never squished) */}
            {!showKeySettings && isAuthed && brief && (
              <div className="grid grid-cols-3 gap-2 p-2.5 bg-neutral-950/50 border-b border-neutral-800/80 text-xs shrink-0">
                <div className="bg-neutral-900/90 p-2 rounded-xl border border-neutral-800/80 text-center">
                  <span className="text-[10px] text-neutral-400 block font-bold uppercase truncate">
                    {isUrdu ? 'آج کی سیل' : 'Today Sales'}
                  </span>
                  <span className="text-sm font-black font-mono text-emerald-400 truncate block">
                    Rs. {Number(brief.sales_today || 0).toLocaleString()}
                  </span>
                </div>
                <div className="bg-neutral-900/90 p-2 rounded-xl border border-neutral-800/80 text-center">
                  <span className="text-[10px] text-neutral-400 block font-bold uppercase truncate">
                    {isUrdu ? 'کم اسٹاک' : 'Low Stock'}
                  </span>
                  <span className={cx(
                    'text-sm font-black font-mono truncate block',
                    brief.low_stock_count > 0 ? 'text-amber-400' : 'text-emerald-400'
                  )}>
                    {Number(brief.low_stock_count || 0)} {isUrdu ? 'آئٹمز' : 'items'}
                  </span>
                </div>
                <div className="bg-neutral-900/90 p-2 rounded-xl border border-neutral-800/80 text-center">
                  <span className="text-[10px] text-neutral-400 block font-bold uppercase truncate">
                    {isUrdu ? 'خالص منافع' : 'Net Profit'}
                  </span>
                  <span className="text-sm font-black font-mono text-violet-400 truncate block">
                    Rs. {Number(brief.net_profit || 0).toLocaleString()}
                  </span>
                </div>
              </div>
            )}

            {/* Bulk Paste Modal / Drawer */}
            {showBulkPasteModal && (
              <div className="p-3 bg-neutral-950/95 border-b border-neutral-800 space-y-2.5 animate-in slide-in-from-top-2 shrink-0">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-400 flex items-center gap-1.5">
                    <IconClipboard className="w-3.5 h-3.5" />
                    {isUrdu ? 'بلک پروڈکٹ / آئٹم لسٹ پیسٹ کریں' : 'Bulk Product List Ingestion'}
                  </span>
                  <button
                    onClick={() => setShowBulkPasteModal(false)}
                    className="text-neutral-400 hover:text-white p-1 rounded hover:bg-neutral-800 cursor-pointer"
                  >
                    <IconX className="w-3.5 h-3.5" />
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={bulkPasteInput}
                  onChange={(e) => setBulkPasteInput(e.target.value)}
                  placeholder={
                    isUrdu
                      ? 'پروڈکٹ انوینٹری لسٹ یہاں پیسٹ کریں:\n1. سپر باسپتی چاول 1 کلو - ریٹ 380 - اسٹاک 50\n2. چینی 5 کلو - ریٹ 750 - اسٹاک 30\n3. کوکنگ آئل 1 لیٹر - ریٹ 520 - اسٹاک 40\n4. دال چنا 1 کلو - ریٹ 260 - اسٹاک 25'
                      : 'Paste product inventory list here:\n1. Super Basmati Rice 1kg - Rate 380 - Stock 50\n2. Sugar 5kg - Rate 750 - Stock 30\n3. Cooking Oil 1L - Rate 520 - Stock 40\n4. Dal Chana 1kg - Rate 260 - Stock 25'
                  }
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-xl p-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400 resize-none font-mono"
                />
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-neutral-400 text-[10px]">
                    {isUrdu ? 'نام، ریٹ اور اسٹاک خودکار محفوظ ہو جائیں گے' : 'Auto detects Name, Rate, and Stock'}
                  </span>
                  <button
                    type="button"
                    disabled={!bulkPasteInput.trim()}
                    onClick={handleBulkPasteSubmit}
                    className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black font-black text-xs transition cursor-pointer disabled:opacity-40"
                  >
                    {isUrdu ? '🚀 سسٹم میں شامل کریں' : '🚀 Auto Ingest Products'}
                  </button>
                </div>
              </div>
            )}

            {/* Suggested Prompt Chips (Pack Aware) */}
            {!showKeySettings && (
              <div className="flex flex-wrap items-center gap-1.5 p-2 border-b border-neutral-800 bg-neutral-900/60 shrink-0">
                {(isAuthed ? packInfo.chips : PUBLIC_HELP_CHIPS).map((chip, idx) => (
                  <button
                    key={idx}
                    onClick={() => { if (!isAuthed && chip.action) { setMessages((prev) => [...prev, { id: `pub-${Date.now()}`, role: 'assistant', text: isUrdu ? 'یہ سہولت لاگ اِن کے بعد دستیاب ہے۔ براہِ کرم پہلے لاگ اِن کریں یا مفت ٹرائل شروع کریں۔' : 'This is available after login. Please sign in first, or start a free trial from the Editions page.', time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }]); return; } handleChipClick(chip); }}
                    disabled={loading}
                    className="px-2.5 py-1 rounded-full bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border border-neutral-700 text-[11px] font-bold whitespace-normal text-left transition cursor-pointer"
                  >
                    {isUrdu ? chip.labelUr : chip.labelEn}
                  </button>
                ))}
              </div>
            )}

            {/* Messages Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
              {messages.map((m) => {
                const isUser = m.role === 'user';
                return (
                  <div
                    key={m.id}
                    className={cx('flex gap-2.5', isUser ? 'justify-end' : 'justify-start')}
                  >
                    {!isUser && (
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-amber-500 text-white flex items-center justify-center text-sm shrink-0 shadow">
                        {packInfo.icon}
                      </div>
                    )}

                    <div
                      className={cx(
                        'max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed space-y-2 shadow-sm',
                        isUser
                          ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white rounded-br-xs'
                          : 'bg-neutral-800/90 text-neutral-200 border border-neutral-700/80 rounded-bl-xs'
                      )}
                    >
                      {m.isAgentAction && (
                        <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-black text-emerald-400 w-fit">
                          <span>⚡</span>
                          <span>{isUrdu ? 'خودکار ایکشن مکمل' : 'Autonomous Action Executed'}</span>
                        </div>
                      )}

                      <div className="whitespace-pre-wrap selection:bg-amber-500 selection:text-black">
                        {renderRichText(m.text)}
                      </div>

                      {/* Render Interactive Action Chips if provided by AI */}
                      {Array.isArray(m.actions) && m.actions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-white/10">
                          {m.actions.map((act, idx) => (
                            <button
                              key={idx}
                              onClick={() => handleActionClick(act)}
                              className="px-2.5 py-1 rounded-lg bg-neutral-700 hover:bg-neutral-600 text-[11px] font-bold text-amber-300 border border-amber-500/30 transition flex items-center gap-1 cursor-pointer"
                            >
                              <span>{isUrdu && act.labelUr ? act.labelUr : act.label}</span>
                              <span>→</span>
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[10px] text-neutral-400 pt-1">
                        <span>{m.time}</span>
                        {!isUser && (
                          <button
                            onClick={() => {
                              if (isSpeaking) {
                                stopSpeaking();
                              } else {
                                speakText(m.text);
                              }
                            }}
                            className="hover:text-white p-0.5 rounded cursor-pointer transition"
                            title={isSpeaking ? 'Stop Voice' : 'Read Aloud'}
                          >
                            {isSpeaking ? '⏹️' : '🔊'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {loading && (
                <div className="flex gap-2.5 items-center text-xs text-neutral-400 animate-pulse">
                  <div className="w-8 h-8 rounded-xl bg-violet-600/30 flex items-center justify-center text-sm">
                    ✨
                  </div>
                  <span>{isUrdu ? 'AI بزنس کوپائلٹ لائیو ڈیٹا چیک کر رہا ہے...' : 'AI Copilot is analyzing live data...'}</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Input Bar with Voice Typing */}
            <footer className="p-3 border-t border-neutral-800 bg-neutral-950/95 space-y-2 shrink-0">
              {isSpeaking && (
                <div className="flex items-center justify-between bg-violet-950/70 border border-violet-500/40 rounded-xl px-3 py-1.5 text-xs text-violet-300 font-bold animate-pulse">
                  <div className="flex items-center gap-2">
                    <span className="flex space-x-1 items-end h-3">
                      <span className="w-1 bg-violet-400 animate-bounce h-full rounded-full"></span>
                      <span className="w-1 bg-violet-400 animate-pulse h-2 rounded-full"></span>
                      <span className="w-1 bg-violet-400 animate-bounce h-3 rounded-full"></span>
                    </span>
                    <span className="flex items-center gap-1.5 flex-wrap">
                      <span>
                        {speechLang === 'ps'
                          ? 'AI غږیږي...'
                          : isUrdu
                          ? 'AI روانی سے بول رہا ہے...'
                          : 'AI Speaking fluently...'}
                      </span>
                      {activeVoiceName && (
                        <span className="text-[10px] font-mono font-normal opacity-80 px-1.5 py-0.5 rounded bg-violet-900/60 border border-violet-500/30">
                          {activeVoiceName}
                        </span>
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 text-[10px] font-bold transition cursor-pointer"
                    title="Stop Audio"
                  >
                    ⏹️ {isUrdu ? 'آواز بند کریں' : 'Stop Audio'}
                  </button>
                </div>
              )}

              {isListening && (
                <div className="flex items-center justify-between bg-rose-500/20 border border-rose-500/40 rounded-xl px-3 py-1.5 text-xs text-rose-300 font-bold animate-pulse">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                    <span>{speechLang === 'ps' ? 'اورم... خبرې وکړئ' : isUrdu ? 'سن رہا ہوں... بولیں' : 'Listening... Speak now'}</span>
                  </div>
                  <button onClick={toggleVoiceInput} className="text-xs text-rose-400 hover:text-white cursor-pointer">
                    ✕
                  </button>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="flex items-center gap-2"
              >
                {/* Voice Typing Microphone Button */}
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={cx(
                    'w-10 h-10 rounded-xl flex items-center justify-center text-base border transition shrink-0 cursor-pointer',
                    isListening
                      ? 'bg-rose-600 text-white border-rose-400 shadow-lg shadow-rose-500/30 animate-pulse'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white border-neutral-700'
                  )}
                  title={isUrdu ? 'مائیکروفون پر بولیں' : 'Voice Input (Speak)'}
                >
                  🎙️
                </button>

                {/* Bulk Paste Quick Button */}
                <button
                  type="button"
                  onClick={() => setShowBulkPasteModal(true)}
                  className="w-10 h-10 rounded-xl flex items-center justify-center bg-neutral-800 hover:bg-amber-500/20 text-neutral-300 hover:text-amber-400 border border-neutral-700 transition shrink-0 cursor-pointer"
                  title={isUrdu ? 'پروڈکٹ لسٹ پیسٹ کریں (بلک انٹری)' : 'Paste Product List (Bulk Add)'}
                >
                  <IconClipboard className="w-4 h-4" />
                </button>

                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    isUrdu
                      ? `${packInfo.titleUr} سے پوچھیں: آج کی سیل، کم اسٹاک، یا رہنمائی...`
                      : `Ask ${packInfo.titleEn}: sales, inventory, ledgers...`
                  }
                  className="flex-1 bg-neutral-800 border border-neutral-700 focus:border-violet-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none transition"
                />

                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-amber-500 hover:from-violet-500 hover:to-amber-400 disabled:opacity-40 text-white font-black text-xs transition shadow-md shadow-violet-500/20 shrink-0 cursor-pointer"
                >
                  {isUrdu ? 'ارسال' : 'Send'}
                </button>
              </form>
            </footer>
          </div>
        </>
      )}
    </>
  );
}
