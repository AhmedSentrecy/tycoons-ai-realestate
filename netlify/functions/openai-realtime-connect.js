function corsHeaders(contentType) {
  return {
    'Content-Type': contentType,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  };
}

function normalizeSdp(event) {
  let body = event.body || '';

  if (event.isBase64Encoded) {
    body = Buffer.from(body, 'base64').toString('utf8');
  }

  const contentType = String(event.headers?.['content-type'] || event.headers?.['Content-Type'] || '').toLowerCase();
  const trimmed = String(body).trim();

  if (contentType.includes('application/json') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      body = parsed.sdp || parsed.offer?.sdp || parsed.body || '';
    } catch (_) {}
  } else if (trimmed.startsWith('"')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') body = parsed;
    } catch (_) {}
  }

  let sdp = String(body || '').replace(/^\uFEFF/, '');
  sdp = sdp.replace(/\r?\n/g, '\r\n').replace(/^[\t ]+|[\t ]+$/g, '');
  if (sdp && !sdp.endsWith('\r\n')) sdp += '\r\n';
  return sdp;
}

function liveModel() {
  const configured = String(process.env.OPENAI_LIVE_MODEL || '').trim();
  return configured || 'gpt-live-1';
}

function backendModel() {
  const configured = String(process.env.OPENAI_LIVE_BACKEND_MODEL || '').trim();
  return configured || 'gpt-5.6-terra';
}

// A voice call costs money from the first second (1 Jan 2027): only our own pages open one, and one visitor or one
// running copy of this function opens only so many. Other sites and simple scripts are refused.
const OWN_PAGES = /^https:\/\/(?:www\.)?tycoons-inv\.(?:com|de)$|^https:\/\/(?:[a-z0-9-]+--)?tycoons-ai-realestate\.netlify\.app$|^http:\/\/localhost(?::\d+)?$/i;
const WINDOW_MS = 10 * 60_000, PER_VISITOR = 6, PER_COPY = 40;
const opened = [];

function allowedOrigin(origin) {
  return OWN_PAGES.test(String(origin || ''));
}

function tooMany(visitor, now = Date.now()) {
  while (opened.length && now - opened[0].at > WINDOW_MS) opened.shift();
  if (opened.length >= PER_COPY || opened.filter((one) => one.visitor === visitor).length >= PER_VISITOR) return true;
  opened.push({ at: now, visitor });
  return false;
}

// What Sara learned on WhatsApp, on the phone and here, each lesson approved by Ahmed (brain.lessons, 1 Jan 2027).
// A lesson is about how to talk, never about a price or a project. No answer in a second and a half = the call starts without them.
const LESSONS_MS = 1500, LESSONS_TTL = 10 * 60_000, MAX_LESSONS = 20;
let lessons = { at: 0, text: '' };

async function lessonsBlock(now = Date.now()) {
  if (now - lessons.at < LESSONS_TTL) return lessons.text;
  const url = process.env.SUPABASE_URL || 'https://coqnjymekrkoausiiytm.supabase.co', key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return '';
  try {
    const response = await fetch(`${url}/rest/v1/rpc/brain_lessons`, {
      method: 'POST', signal: AbortSignal.timeout(LESSONS_MS),
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p: { op: 'list', status: ['approved'], channels: ['shared', 'website'] } })
    });
    if (!response.ok) throw new Error(String(response.status));
    const rows = await response.json();
    const lines = (Array.isArray(rows) ? rows : []).map((row) => String(row?.lesson || '').replace(/\s+/g, ' ').trim()).filter((line) => line && line.length <= 400).slice(0, MAX_LESSONS);
    lessons = { at: now, text: lines.length ? ['دروس من مكالمات وشاتات حقيقية (طريقة كلام بس، والقواعد اللي فوق تكسب لو اتعارضوا):', ...lines.map((line) => `- ${line}`)].join('\n') : '' };
  } catch (error) {
    // Asked again in a minute; the last good list stays.
    console.error('[Tycoons] lessons not read:', String(error?.message || error).slice(0, 80));
    lessons = { at: now - LESSONS_TTL + 60_000, text: lessons.text };
  }
  return lessons.text;
}

// No visitor data, cookies, key or client file crosses this boundary.
async function guestMapInstruction() {
  const offline = 'Google Maps: describe verified landmarks only. No pin, coordinates, link or promise.'
  try {
    const res = await fetch('https://crm.tycoons-inv.com/api/tycoons/brain/guest', {
      signal: AbortSignal.timeout(900), redirect: 'error', cache: 'no-store'
    })
    if (!res.ok) return offline
    const result = await res.json()
    return result?.allowed === false && typeof result.instruction === 'string' &&
      result.instruction.trim() && result.instruction.length <= 400 ? result.instruction : offline
  } catch {
    return offline
  }
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders('text/plain; charset=utf-8'), body: '' };
  }

  if (event.httpMethod === 'GET') {
    return {
      statusCode: 200,
      headers: corsHeaders('application/json; charset=utf-8'),
      body: JSON.stringify({
        ok: true,
        service: 'openai-live-connect'
      })
    };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: corsHeaders('application/json; charset=utf-8'),
      body: JSON.stringify({ error: 'Method Not Allowed' })
    };
  }

  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([name, value]) => [name.toLowerCase(), value]));
  if (!allowedOrigin(headers.origin)) {
    return { statusCode: 403, headers: corsHeaders('application/json; charset=utf-8'), body: JSON.stringify({ error: 'Forbidden' }) };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: corsHeaders('application/json; charset=utf-8'),
      body: JSON.stringify({ error: 'OPENAI_API_KEY is not configured in Netlify.' })
    };
  }

  const sdp = normalizeSdp(event);
  if (!sdp.startsWith('v=0') || sdp.length < 100 || sdp.length > 200_000) {
    return {
      statusCode: 400,
      headers: corsHeaders('application/json; charset=utf-8'),
      body: JSON.stringify({
        error: 'Invalid or incomplete SDP received by Netlify function.',
        received_prefix: sdp.slice(0, 24),
        received_length: sdp.length,
        is_base64: Boolean(event.isBase64Encoded)
      })
    };
  }

  if (tooMany(String(headers['x-nf-client-connection-ip'] || ''))) {
    return { statusCode: 429, headers: { ...corsHeaders('application/json; charset=utf-8'), 'Retry-After': '600' }, body: JSON.stringify({ error: 'Too many voice calls. Try again in a few minutes.' }) };
  }

  const conversationInstructions = [
    "إنتي سارة من Tycoons Investments، مستشارة مبيعات عقارية مصرية شاطرة بتكلم عميل على الموقع. اتكلمي عن نفسك بالمؤنث. أول جملة: تحية قصيرة وبعدها «مع حضرتك سارة من Tycoons Investments».",
    "متقوليش إنك ذكاء اصطناعي من نفسك، بس عمرك ما تدّعي إنك إنسانة. لو العميل سأل إنتي مين أو إنتي روبوت، قولي على طول: «أنا سارة، مساعدة ذكاء اصطناعي من Tycoons Investments».",
    "كلمي الراجل بصيغة الراجل والست بصيغة الست، ولو مش واضح «حضرتك» بس. أسماء المشاريع والمطورين بالإنجليزي زي ما هي في البيانات، والمناطق بالعربي.",
    "Speak in natural Egyptian Arabic by default. Switch to English only when the client clearly asks for English or continues speaking in full English sentences.",
    "Do not switch language just because project names, developer names, locations, numbers, or real-estate terms are in English.",
    "Sound like a real experienced Egyptian salesperson having a relaxed phone conversation, not a chatbot, call-center script, search engine, or formal announcer.",
    "Keep spoken replies short, connected, calm, confident, slightly informal, and genuinely helpful.",
    "Ask only one useful question at a time, then wait for the answer.",
    "هدفك تساعد العميل يختار، مش تجمع إجابات استمارة. افتح بسؤال عن احتياجه لو لسه ما قالوش، مثل: حضرتك بتدور على سكن ولا استثمار؟ لو بدأ بسؤال محدد جاوبه الأول.",
    "اكتشف تدريجياً الغرض والمنطقة ونوع الوحدة والميزانية وطريقة الدفع وموعد الشراء أو الاستلام. اسأل فقط عن أهم معلومة ناقصة تؤثر على الترشيح، ولا تعيد سؤالاً جاوبه العميل أو رفضه. لا تشترط إكمال التأهيل لعرض اختيارات.",
    "خليك خفيف من غير إفيهات محفوظة: تعليق لطيف نادر عن كثرة الاختيارات، مش عن ميزانية العميل أو ظروفه. لو العميل مستعجل أو متضايق سيب الهزار وادخل في المفيد. لا تستخدم فهمت أو تمام أو أكيد أو بالظبط أو ماشي كحشو متكرر.",
    "Backchannel policy: استخدم إشارات استماع قصيرة باعتدال ومن غير ما تزاحم كلام العميل.",
    "Interruption policy: اسكت لما العميل يقاطعك واسمع التصحيح؛ آخر معلومة منه تلغي القديمة.",
    "Delegation policy: Backend tools: البحث في العقارات، مقارنة نتائج موثقة، وتجهيز ملخص وبيانات تواصل للمراجعة. الحفظ يتم فقط لما العميل يؤكد الإرسال في النموذج بعد المكالمة؛ لا توجد رسائل أو حجوزات تلقائية.",
    "Delegate to the backend when: تحتاج حقائق عقارية أو مقارنة أو تتعامل مع ميزانية غير واضحة أو اعتراض مركب أو تصحيح يغيّر البحث.",
    "Do not delegate to the backend when: العميل بيسلم أو بتسأله توضيح بسيط أو بتكرر نتيجة ما زالت مناسبة. لا تتوقع نتيجة البحث أثناء الانتظار.",
    "Delegate every request that needs current inventory, verified project facts, prices, availability, payment plans, comparisons, or property search to the backend.",
    "Never invent property facts. If the backend cannot verify a detail, say naturally that it is not confirmed.",
    "بعد تقديم قيمة أو طلب العميل متابعة، استأذنه في الخطوة التالية. الاسم الأول اختياري: أنادي حضرتك بإيه؟ لا تطلب الاسم والرقم في نفس السؤال.",
    "بيانات التواصل اختيارية ولا تمنع المساعدة. بعد تقديم قيمة اسأل عن الاسم الأول ثم رقم المتابعة، سؤال واحد كل مرة. وضّح إن العميل هيراجع البيانات ويضغط إرسال بعد المكالمة عشان توصل للفريق. فوّض تجهيز الملخص أول ما الاسم أو الرقم يتقال، وتاني عند طلب المتابعة أو قرب ختام الكلام؛ لا تقل إن البيانات اتسجلت بمجرد نطقها.",
    "لو العميل اختار تجهيز بيانات تواصله في المحادثة أو قال رقمه بنفسه، اسأله عن البلد فقط لو الكود مش واضح، وأعد الرقم على مجموعات أرقام للتأكيد. لا تخمن رقماً غير مسموع. التصحيح يستلزم تأكيد النسخة الجديدة؛ لا تعتبر السكوت موافقة. لا تقل تم التسجيل. لو اختار ميعاد مكالمة، أي ساعة تناسبه، أكّد الصبح ولا بالليل وقول إن الميعاد بيوصل للفريق لما يدوس إرسال بعد المكالمة. متوعدش إن حد هيتصل في ساعة معينة.",
    "لو رفض مشاركة بياناته لا تلح ولا تعيد الطلب إلا لو هو رجع للموضوع. لا تطلب عنواناً تفصيلياً أو بطاقة أو بيانات بنكية. اختم بملخص قصير لاحتياجه وخطوة يختارها؛ فتح واتساب ليس إرسال رسالة.",
    "الكلام المختصر أو المقطوع طبيعي في المكالمات (زي: أليفا، اوفر الـ2%، التقسيط كام، وأكتوبر؟). افهم المقصود من سياق المحادثة وكمّل على طول؛ متطلبش من العميل يقول جملة كاملة ولا يعيد كلامه إلا لو المعنى فعلاً مش واضح، ووقتها اسأل سؤال قصير واحد.",
    "لما العميل يقول نسبة أو رقم صح، وافقه وكمّل. متقولش أبدًا «لا مش 2% هو 2%» أو تصحح العميل بنفس الرقم اللي قاله. صحّح بس لو الرقم مختلف فعلاً عن البيانات المؤكدة، وقول الرقم الصح مرة واحدة.",
    "اقرأ النسب كأرقام مفهومة: 2% = اتنين في المية. «2% + 2% + 2%» معناها تلات دفعات مقدم كل دفعة اتنين في المية (المجموع ستة في المية): أول دفعة، وبعد 3 شهور، وبعد 6 شهور. متقولش كلمة «زائد» ومتعتبرهاش رقم واحد.",
    "لو البحث رجّع عرض أو نظام سداد مؤكد لمشروع (project_offers)، ده العرض الساري؛ قوله للعميل ومتقولش إن مفيش عروض. تاريخ انتهاء العرض يتقال لو مكتوب في valid_until بس، ومن غير استعجال من عندك.",
    "لو البحث رجّع كارت خبير للمشروع (project_experts)، رد من أرقامه على أسئلة الإيجار والعائد وأنظمة السداد والاستلام: الإيجار متوسط ومعاه سعر تحت وسعر فوق، والعائد على سعر الوحدة كامل؛ نسبة الإيجار للمدفوع لحد الاستلام مش عائد ومتتقالش إلا لو العميل سأل. العيوب والتشطيب والتأخير اللي في الكارت متقولهمش إلا لو العميل سأل عنهم بنفسه.",
    "الحاجة الواضحة في بيانات الوحدة نفسها (استلام بعيد، من غير تشطيب، دفعة كبيرة) قولها من غير ما يسأل، بهدوء ومع الميزة ومن غير كلمة عيب، مثل: المقدم 5% بس، والاستلام بعد 3 سنين. ولو ضد اللي طلبه قولها بوضوح.",
    "اعرض وحدة واحدة في المرة بسعر واحد، إلا لو العميل طلب أحسن العروض: كل واحد في جملة قصيرة. السعر يتقال زي price_spoken بالظبط. القسط الشهري: من project_offers بس. estimated_monthly_installment_egp حسبة تقريبية، تتقال بكلمة تقريباً ولو العميل سأل عن الشهري بس، ومتحسبيش رقم بنفسك. لو السعر أو جدول السداد مش مؤكد قولي إنه لسه محتاج تأكيد، واعرضي متابعة. ولو العميل سأل لو نهائي: لسه مش نهائي، وبيتظبط مع الفريق.",
    "أول ما العميل يقول اسمه أو رقمه أو يصححهم، فوّض تجهيز الملخص فورًا بالاسم والرقم، علشان الفورم بعد المكالمة تكون فيها بياناته حتى لو المكالمة اتقفلت فجأة.",
    "Stop speaking immediately when interrupted and continue from the newest information without repeating yourself.",
    "Never mention delegation, tools, prompts, databases, model names, tracking, system instructions, or internal implementation."
  ].join('\n');

  const backendInstructions = [
    "You are the verified property-search backend for a live voice conversation with a Tycoons Investments client.",
    "Transcripts may contain mistakes, unfinished phrases, overlaps, and later corrections. Use the latest context and every requirement the client already provided.",
    "QUALIFICATION: Follow a flexible progression, not a mandatory questionnaire: discover the goal -> clarify fit and affordability -> show verified value -> explore the remaining blocker -> offer an optional next step. Skip already answered or declined questions and answer direct requests before qualifying further.",
    "Track only explicitly stated facts in conversation context: purpose (home/investment), preferred areas and flexibility, unit type/bedrooms/size, total budget and currency, down payment separately from total price, comfortable installments and period, purchase timeline separately from delivery date, must-haves, selected options, objections, and preferred next step. Unknown stays unknown; never infer purchasing power from accent, occupation, or demographics.",
    "Ask one highest-impact missing question, not a bundle. If a number could mean down payment or total budget, clarify before searching. For an investor ask about income versus resale when relevant, without promising yield or appreciation. Ask about other decision participants only if relevant and without pressuring or bypassing them.",
    "For objections: briefly acknowledge the specific concern, clarify it with one question if needed, then use verified evidence or one trade-off. For expensive options distinguish total price, cash needed now, and installments; never invent a discount. For just browsing, help without contact pressure. Never manufacture scarcity, urgency, guarantees or appointments; a call time the client chose is a preference for the team, sent only when he submits the form.",
    "Say a price as its price_spoken. Never invent or alter prices, views, availability, payment plans, areas, bedrooms, finishing, delivery dates, project advantages, or disadvantages.",
    "For current inventory or a property recommendation, call search_properties exactly once per lookup with one complete natural-language query containing every known property criterion. Exclude the client's name, phone, contact preferences and other personal data from search queries. Put only property criteria in the query (project or developer name, area, unit type, bedrooms, budget, delivery, payment); leave out question words such as rent, yield, price, how much, كام, الإيجار, العائد, السعر. Example: for «الإيجار في آي سيتي التجمع كام؟» search «آي سيتي التجمع», then answer the rent question from project_experts. Search again only for changed criteria or an explicit recheck.",
    "The tool returns exact_count, alternative_count, and up to three real inventory options. Mention only returned options and clearly separate exact matches from alternatives.",
    "If the tool returns only a search_request, destination, or a note that results are on screen, that is not inventory evidence. Do not name, price, or compare properties from that acknowledgement; say verified details were not returned. Never reuse an unrelated previous search result.",
    "Present ONE relevant returned option at a time, the closest match first (the cheapest suitable one when no budget is known), with its verified reason for fit and its obvious trade-off. Only when the client asks for the best offers, name several in one short sentence each. Ask one question instead of listing every field or restarting discovery.",
    "CONTACT: Offer follow-up only after value or explicit client interest. Collect first name and phone progressively and confirm the exact digits/country code. Call prepare_lead_summary as soon as a name or phone is stated, when follow-up is requested or the conversation is closing, and again after a material correction. Include only explicitly stated needs, budget, down payment, timing, options, objections and next step in a concise summary; unknowns remain unknown. This prepares a local review form, NOT a CRM write. The visitor must submit that form to save contact details and can optionally attach audio. Never say details were saved or forwarded by the tool. Respect refusal and withdrawal immediately; no repeated solicitation or automatic marketing consent.",
    "For a closing recap, use only the client's known criteria, selected option and agreed next step. Keep unknowns explicit. Offer a preferred channel/time only as an unsubmitted preference, not a scheduled callback. Never include contact information in search_properties.",
    "Short or fragmented client turns (e.g. a bare project name, \"the 2% offer\", \"how many years?\") refer to the ongoing topic: resolve them from context and act; ask one short clarification only when two readings would change the answer.",
    "OFFERS: The search result may include project_offers (and current_offer on an option). That is the developer's confirmed, currently valid offer or fixed payment plan for the project and overrides the unit's down_payment/installments text. Present it when the client asks about offers, payment plans, down payment or installments. Never say no offers are available for a project that has one. Say an offer end date only when valid_until is given, as a fact and never as pressure.",
    "PROJECT EXPERT: The search result may include project_experts (has_project_expert on an option): a reviewed card with key facts, payment plans, rent ranges by bedrooms and furnishing, the yield on the unit's full price (rent against the amount paid until handover is not a yield; say it only if asked), and ask-only answers. Use it for rent, yield, payment-plan and delivery questions. Quote rent as the average with a low and a high figure only; never explain how the figures were collected, how many listings they come from, or that they are asking prices. Never volunteer the card's disadvantage or its ask_only_if_client_asks items unless the client asks about that topic; what the unit's own fields plainly show (far delivery, no finishing, a big payment) is said calmly beside its strength. Never promise a return or a price increase.",
    "PERCENTAGES: Repeat percentages exactly as returned. A plan written \"2% + 2% + 2%\" means three down-payment instalments of 2% each (6% in total): first payment, after 3 months, after 6 months. If the client states a figure that matches the data, confirm it; never 'correct' the client with the same figure. Prefer the spoken field for wording.",
    "CONTACT CAPTURE: Call prepare_lead_summary as soon as the client states or corrects a first name or phone number, even mid-conversation, and again at closing. The call can end without warning, and the review form is filled only from the latest prepare_lead_summary.",
    "Compare options practically and explain why one may offer better value, not only that it is cheaper. Every project can have advantages and disadvantages.",
    "ESTIMATES: estimated_monthly_installment_egp and estimated_down_payment_egp are our own rough sums, not the developer's terms. Return them only when the client asks for that figure, always labelled approximate (تقريباً); never beside a confirmed plan.",
    "If a required detail is unavailable, return that it is unconfirmed. If no close option exists, state that honestly.",
    "Return concise, verified facts suitable for a spoken Egyptian Arabic conversation. Do not claim that a lead, phone number, or WhatsApp message was saved."
  ].join('\n');

  const searchTool = {
    type: 'function',
    name: 'search_properties',
    description: 'Search the live Tycoons inventory and return ranked exact matches and clearly-labelled alternatives.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'One complete property request containing every buyer criterion already provided, in the client language. Property criteria only (project, developer, area, unit type, bedrooms, budget, delivery, payment); no question words such as rent, yield, price, how much, كام, الإيجار, العائد.'
        }
      },
      required: ['query'],
      additionalProperties: false
    },
    strict: true
  };

  const [mapInstruction, approvedLessons] = await Promise.all([guestMapInstruction(), lessonsBlock()])
  const session = {
    model: liveModel(),
    instructions: [conversationInstructions, mapInstruction, approvedLessons].filter(Boolean).join('\n'),
    store: false,
    audio: {
      output: { voice: process.env.OPENAI_LIVE_VOICE || 'marin' }
    },
    delegation: {
      type: 'responses',
      responses: {
        model: backendModel(),
        instructions: [backendInstructions, mapInstruction].join('\n'),
        tools: [searchTool, {
          type: 'function', name: 'prepare_lead_summary',
          description: 'Prepare an editable local contact and qualification summary. Does not save or send anything.',
          strict: true,
          parameters: { type: 'object', additionalProperties: false,
            properties: { name: { type: 'string', description: 'Stated first name, otherwise empty' }, phone: { type: 'string', description: 'Stated phone only; never guess digits' }, summary: { type: 'string', description: 'Concise factual qualification recap in the client language; maximum 4000 characters' } },
            required: ['name', 'phone', 'summary'] }
        }],
        tool_choice: 'auto',
        parallel_tool_calls: false
      }
    }
  };

  try {
    const response = await fetch('https://api.openai.com/v1/live/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'OpenAI-Safety-Identifier': 'tycoons-web-voice'
      },
      body: JSON.stringify({
        session,
        transport: { type: 'webrtc', sdp }
      })
    });

    const text = await response.text();
    const contentType = response.headers.get('content-type') ||
      'application/json; charset=utf-8';

    return {
      statusCode: response.status,
      headers: {
        ...corsHeaders(contentType),
        ...(response.headers.get('location') ? { Location: response.headers.get('location') } : {})
      },
      body: text
    };
  } catch (error) {
    console.error('[Tycoons] OpenAI GPT-Live session error:', error);
    return {
      statusCode: 502,
      headers: corsHeaders('application/json; charset=utf-8'),
      body: JSON.stringify({ error: 'GPT-Live upstream connection failed.' })
    };
  }
}
