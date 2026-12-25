export type Language = "en" | "hi" | "hinglish" | "ta";

export function openingMessage(
  reasonCode: string,
  language: Language,
): string {
  const templates: Record<Language, Record<string, string>> = {
    en: {
      CUSTOMER_NOT_REACHABLE:
        "Hello! Our courier could not reach you for your delivery. Would another delivery time work better? You can share a day and a morning, afternoon, or evening slot.",
      ADDRESS_ISSUE:
        "Hello! Our courier could not complete your delivery because the address needs checking. Please share the correct house or flat details, a nearby landmark, and your 6-digit PIN code.",
      FUTURE_DELIVERY_REQUESTED:
        "Hello! We saw that a later delivery was requested. Which day and time slot would work for you: morning, afternoon, or evening?",
      CUSTOMER_REFUSED:
        "Hello! The courier marked this delivery as refused. Would you like to arrange another attempt, or should we record that you do not want the shipment?",
      COD_NOT_READY:
        "Hello! Cash on delivery was not ready during the attempt. Would you prefer to switch this order to prepaid? We cannot offer discounts or refunds.",
    },
    hinglish: {
      CUSTOMER_NOT_REACHABLE:
        "Namaste! Courier aapse contact nahi kar paaya. Kya delivery ke liye koi aur din aur time sahi rahega? Morning, afternoon ya evening bata dijiye.",
      ADDRESS_ISSUE:
        "Namaste! Address confirm nahi ho paaya. Please house/flat details, nearby landmark aur 6-digit pincode bhej dijiye.",
      FUTURE_DELIVERY_REQUESTED:
        "Namaste! Aapne later delivery request ki thi. Kaunsa din aur slot sahi rahega — morning, afternoon ya evening?",
      CUSTOMER_REFUSED:
        "Namaste! Courier ne delivery refused mark ki hai. Kya aap ek aur delivery attempt chahte hain, ya shipment return confirm karna hai?",
      COD_NOT_READY:
        "Namaste! COD payment ready nahi tha. Kya aap prepaid payment link chahenge? Hum discount ya refund promise nahi kar sakte.",
    },
    hi: {
      CUSTOMER_NOT_REACHABLE:
        "नमस्ते! डिलीवरी के समय कूरियर आपसे संपर्क नहीं कर पाया। कौन-सा दिन और समय ठीक रहेगा — सुबह, दोपहर या शाम?",
      ADDRESS_ISSUE:
        "नमस्ते! दिए गए पते पर डिलीवरी पूरी नहीं हो सकी। कृपया सही घर/फ्लैट का विवरण, पास का लैंडमार्क और 6 अंकों का पिनकोड भेजें।",
      FUTURE_DELIVERY_REQUESTED:
        "नमस्ते! आपने डिलीवरी बाद में करने को कहा था। कौन-सा दिन और समय ठीक रहेगा — सुबह, दोपहर या शाम?",
      CUSTOMER_REFUSED:
        "नमस्ते! कूरियर ने डिलीवरी लेने से मना किए जाने की जानकारी दी है। क्या आप दोबारा डिलीवरी चाहते हैं या रिटर्न की पुष्टि करना चाहते हैं?",
      COD_NOT_READY:
        "नमस्ते! डिलीवरी के समय COD भुगतान तैयार नहीं था। क्या आप प्रीपेड भुगतान लिंक चाहते हैं? हम छूट या रिफंड का वादा नहीं कर सकते।",
    },
    ta: {
      CUSTOMER_NOT_REACHABLE:
        "வணக்கம்! டெலிவரி நேரத்தில் உங்களை தொடர்பு கொள்ள முடியவில்லை. எந்த நாள், எந்த நேரம் வசதியாக இருக்கும் — காலை, மதியம் அல்லது மாலை?",
      ADDRESS_ISSUE:
        "வணக்கம்! முகவரியில் சிக்கல் இருப்பதால் டெலிவரி முடியவில்லை. சரியான வீட்டு விவரம், அருகிலுள்ள அடையாளம் மற்றும் 6 இலக்க அஞ்சல் குறியீட்டை அனுப்புங்கள்.",
      FUTURE_DELIVERY_REQUESTED:
        "வணக்கம்! பின்னர் டெலிவரி செய்யுமாறு கேட்டுள்ளீர்கள். எந்த நாள், எந்த நேரம் வசதியாக இருக்கும் — காலை, மதியம் அல்லது மாலை?",
      CUSTOMER_REFUSED:
        "வணக்கம்! டெலிவரி மறுக்கப்பட்டதாக குறிக்கப்பட்டுள்ளது. மீண்டும் டெலிவரி வேண்டுமா அல்லது திருப்பி அனுப்புவதை உறுதிப்படுத்தவா?",
      COD_NOT_READY:
        "வணக்கம்! COD பணம் தயாராக இல்லாததால் டெலிவரி முடியவில்லை. முன்பணம் செலுத்தும் இணைப்பு வேண்டுமா? தள்ளுபடி அல்லது பணத் திருப்பித் தருவதாக உறுதி அளிக்க முடியாது.",
    },
  };

  return templates[language][reasonCode] ??
    templates[language].CUSTOMER_NOT_REACHABLE;
}

export function reminderMessage(language: Language): string {
  const messages: Record<Language, string> = {
    en: "Just checking once about your delivery. Reply with a suitable slot or updated address. We will not send repeated reminders.",
    hinglish:
      "Delivery ke baare mein ek baar follow-up kar rahe hain. Suitable slot ya updated address bhej dijiye. Hum baar-baar reminder nahi bhejenge.",
    hi: "आपकी डिलीवरी के बारे में एक बार फिर पूछ रहे हैं। कृपया सही समय या अपडेट किया हुआ पता भेजें। हम बार-बार रिमाइंडर नहीं भेजेंगे।",
    ta: "உங்கள் டெலிவரி குறித்து ஒருமுறை நினைவூட்டுகிறோம். வசதியான நேரம் அல்லது புதுப்பிக்கப்பட்ட முகவரியை அனுப்புங்கள். மீண்டும் மீண்டும் நினைவூட்டமாட்டோம்.",
  };
  return messages[language];
}

export function stopConfirmation(language: Language): string {
  const messages: Record<Language, string> = {
    en: "You are opted out. We will not send further delivery messages. Thank you.",
    hinglish: "Aap opt out ho gaye hain. Ab delivery ke aur messages nahi bheje jayenge. Dhanyavaad.",
    hi: "आपको संदेशों से बाहर कर दिया गया है। अब डिलीवरी के और संदेश नहीं भेजे जाएंगे। धन्यवाद।",
    ta: "நீங்கள் விலகியுள்ளீர்கள். இனி டெலிவரி தொடர்பான செய்திகள் அனுப்பப்படமாட்டாது. நன்றி.",
  };
  return messages[language];
}

export function politeClose(language: Language): string {
  const messages: Record<Language, string> = {
    en: "Understood. We will close this conversation and will not continue messaging about this delivery. Thank you.",
    hinglish: "Samajh gaye. Hum is conversation ko yahin close kar rahe hain. Dhanyavaad.",
    hi: "समझ गए। हम इस बातचीत को यहीं समाप्त कर रहे हैं। धन्यवाद।",
    ta: "புரிந்துகொண்டோம். இந்த உரையாடலை இத்துடன் முடிக்கிறோம். நன்றி.",
  };
  return messages[language];
}

export function clarificationMessage(language: Language): string {
  const messages: Record<Language, string> = {
    en: "I can help with a new delivery slot, address correction, prepaid payment, or return confirmation. Please tell me which one you need.",
    hinglish: "Main new delivery slot, address correction, prepaid payment ya return confirm karne mein help kar sakta hoon. Aap kya chahenge?",
    hi: "मैं नया डिलीवरी समय, पता सुधार, प्रीपेड भुगतान या रिटर्न की पुष्टि में मदद कर सकता हूँ। कृपया बताएं आपको क्या चाहिए।",
    ta: "புதிய டெலிவரி நேரம், முகவரி திருத்தம், முன்பணம் அல்லது திருப்பி அனுப்புவதை உறுதிப்படுத்த உதவ முடியும். உங்களுக்கு எது வேண்டும்?",
  };
  return messages[language];
}

export function confirmationMessage(
  outcome: import("./outcomes").AgentOutcome,
  language: Language,
): string {
  if (outcome.action === "new_slot") {
    const slots: Record<Language, Record<"morning" | "afternoon" | "evening", string>> = {
      en: { morning: "morning", afternoon: "afternoon", evening: "evening" },
      hinglish: { morning: "morning", afternoon: "afternoon", evening: "evening" },
      hi: { morning: "सुबह", afternoon: "दोपहर", evening: "शाम" },
      ta: { morning: "காலை", afternoon: "மதியம்", evening: "மாலை" },
    };
    const forms: Record<Language, (date: string, slot: string) => string> = {
      en: (date, slot) => "Your re-attempt is scheduled for " + date + " in the " + slot + " slot.",
      hinglish: (date, slot) => "Aapki re-attempt " + date + " ke " + slot + " slot ke liye schedule kar di gayi hai.",
      hi: (date, slot) => "आपकी दोबारा डिलीवरी " + date + " को " + slot + " के लिए तय कर दी गई है।",
      ta: (date, slot) => "மீண்டும் டெலிவரி " + date + " அன்று " + slot + " நேரத்திற்கு திட்டமிடப்பட்டுள்ளது.",
    };
    return forms[language](outcome.date, slots[language][outcome.slot]);
  }

  const forms: Record<"corrected_address" | "switch_to_prepaid" | "rto_confirmed", Record<Language, string>> = {
    corrected_address: {
      en: "Your updated delivery address and PIN code have been saved with the courier.",
      hinglish: "Aapka updated address aur pincode courier system mein save ho gaya hai.",
      hi: "आपका अपडेट किया हुआ पता और पिनकोड कूरियर सिस्टम में सेव कर दिया गया है।",
      ta: "புதுப்பிக்கப்பட்ட முகவரியும் அஞ்சல் குறியீடும் கூரியர் அமைப்பில் சேமிக்கப்பட்டது.",
    },
    switch_to_prepaid: {
      en: "Your request to switch to prepaid has been recorded. The TMS will provide the payment link.",
      hinglish: "Prepaid par switch karne ki request record ho gayi hai. TMS payment link provide karega.",
      hi: "प्रीपेड में बदलने का अनुरोध दर्ज कर लिया गया है। TMS भुगतान लिंक उपलब्ध कराएगा।",
      ta: "முன்பணம் செலுத்தும் முறைக்கு மாற்றும் கோரிக்கை பதிவு செய்யப்பட்டது. TMS கட்டண இணைப்பை வழங்கும்.",
    },
    rto_confirmed: {
      en: "Your request to return this shipment has been recorded.",
      hinglish: "Shipment return karne ki aapki request record ho gayi hai.",
      hi: "शिपमेंट वापस भेजने का आपका अनुरोध दर्ज कर लिया गया है।",
      ta: "இந்த பார்சலை திருப்பி அனுப்பும் உங்கள் கோரிக்கை பதிவு செய்யப்பட்டது.",
    },
  };
  if (outcome.action in forms) {
    return forms[outcome.action as keyof typeof forms][language];
  }
  return clarificationMessage(language);
}

export function noPromiseMessage(language: Language): string {
  const messages: Record<Language, string> = {
    en: "I can help with delivery options, but I cannot offer or promise a refund, discount, coupon, or free delivery.",
    hinglish: "Main delivery options mein help kar sakta hoon, lekin refund, discount, coupon ya free delivery promise nahi kar sakta.",
    hi: "मैं डिलीवरी के विकल्पों में मदद कर सकता हूँ, लेकिन रिफंड, छूट, कूपन या मुफ्त डिलीवरी का वादा नहीं कर सकता।",
    ta: "டெலிவரி விருப்பங்களில் உதவ முடியும்; ஆனால் பணத் திருப்பி, தள்ளுபடி, கூப்பன் அல்லது இலவச டெலிவரி உறுதி அளிக்க முடியாது.",
  };
  return messages[language];
}

export function pincodeUnavailableMessage(language: Language): string {
  const messages: Record<Language, string> = {
    en: "I could not verify delivery serviceability for that PIN code. Please check the six digits or ask our operations team to help.",
    hinglish: "Is pincode par delivery verify nahi ho paayi. Please 6 digits check karein ya operations team se help lein.",
    hi: "इस पिनकोड पर डिलीवरी की उपलब्धता सत्यापित नहीं हो सकी। कृपया छह अंक जाँचें या हमारी ऑपरेशंस टीम से मदद लें।",
    ta: "இந்த அஞ்சல் குறியீட்டிற்கான டெலிவரி சேவையை சரிபார்க்க முடியவில்லை. ஆறு இலக்கங்களை சரிபார்க்கவும் அல்லது செயல்பாட்டு குழுவிடம் உதவி கேட்கவும்.",
  };
  return messages[language];
}

export function writebackFailureMessage(language: Language): string {
  const messages: Record<Language, string> = {
    en: "I have saved your request for our operations team to review. I cannot confirm the courier update yet.",
    hinglish: "Aapki request operations team ko bhej di hai. Courier update abhi confirm nahi hua hai.",
    hi: "आपका अनुरोध ऑपरेशंस टीम को भेज दिया गया है। कूरियर अपडेट की अभी पुष्टि नहीं हुई है।",
    ta: "உங்கள் கோரிக்கை செயல்பாட்டு குழுவிற்கு அனுப்பப்பட்டுள்ளது. கூரியர் புதுப்பிப்பு இன்னும் உறுதிப்படுத்தப்படவில்லை.",
  };
  return messages[language];
}

export function landmarkCapturedMessage(language: Language): string {
  const messages: Record<Language, string> = {
    en: "Thank you. I have noted the landmark. Please also share the house or flat details and the 6-digit PIN code so I can verify the full address.",
    hinglish: "Thank you, landmark note kar liya hai. Please house/flat details aur 6-digit pincode bhi bhej dijiye, taaki full address verify kar sakun.",
    hi: "धन्यवाद। लैंडमार्क नोट कर लिया है। कृपया घर या फ्लैट का विवरण और 6 अंकों का पिनकोड भी भेजें, ताकि पूरा पता सत्यापित किया जा सके।",
    ta: "நன்றி. அடையாளத்தை பதிவு செய்துள்ளேன். முழு முகவரியை சரிபார்க்க வீட்டின் விவரமும் 6 இலக்க அஞ்சல் குறியீடும் அனுப்புங்கள்.",
  };
  return messages[language];
}

export function missingPartMessage(part: "slot" | "day", language: Language): string {
  const messages: Record<"slot" | "day", Record<Language, string>> = {
    slot: {
      en: "Sure. Which time suits you: morning, afternoon or evening?",
      hinglish: "Theek hai. Kaunsa time sahi rahega: morning, afternoon ya evening?",
      hi: "ठीक है। कौन-सा समय सही रहेगा: सुबह, दोपहर या शाम?",
      ta: "சரி. எந்த நேரம் வசதியானது: காலை, மதியம் அல்லது மாலை?",
    },
    day: {
      en: "Sure. Which day suits you: today, tomorrow or the day after?",
      hinglish: "Theek hai. Kis din bhejein: aaj, kal ya parso?",
      hi: "ठीक है। किस दिन भेजें: आज, कल या परसों?",
      ta: "சரி. எந்த நாள் வசதியானது: இன்று, நாளை அல்லது நாளை மறுநாள்?",
    },
  };
  return messages[part][language];
}

export function invalidPincodeMessage(language: Language): string {
  const messages: Record<Language, string> = {
    en: "That PIN code looks incomplete. Please send the 6-digit PIN code.",
    hinglish: "Pincode adhoora lag raha hai. Please 6 digit ka pincode bhej dijiye.",
    hi: "पिनकोड अधूरा लग रहा है। कृपया 6 अंकों का पिनकोड भेजें।",
    ta: "அஞ்சல் குறியீடு முழுமையாக இல்லை. 6 இலக்க குறியீட்டை அனுப்புங்கள்.",
  };
  return messages[language];
}

export function alreadyRecordedMessage(language: Language): string {
  const messages: Record<Language, string> = {
    en: "Thank you, your response is already recorded. Reply STOP to stop these messages.",
    hinglish: "Dhanyavaad, aapka jawab record ho chuka hai. Messages band karne ke liye STOP likhein.",
    hi: "धन्यवाद, आपका जवाब दर्ज हो चुका है। संदेश बंद करने के लिए STOP लिखें।",
    ta: "நன்றி, உங்கள் பதில் பதிவு செய்யப்பட்டுள்ளது. செய்திகளை நிறுத்த STOP என அனுப்புங்கள்.",
  };
  return messages[language];
}
