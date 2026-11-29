import { getAI, getGenerativeModel, GoogleAIBackend } from 'firebase/ai';
import {
  AiDiagnosisResult,
  ChatMessage,
  ChatRoleKey,
  Dynamic3DSceneSpec,
  DynamicLabScenario,
  EducationLevel,
  LabMode,
  LearningPaceMode,
  MisconceptionGapDoc,
  OptionDiagnostic,
  QuestionCard,
  SinaptikQuestion,
  StudyProgramItem,
  UserSubject
} from '../types/kokiz';
import { DEFAULT_3D_SCENE } from '../data/seedData';
import { getFirebaseApp } from './firebase';
import { anonymizeForAi, AnonymousMemberTokens } from './security';

const AI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.8-pro',
  'gemini-2.5-pro',
  'gemini-2.0-flash'
] as const;
const AI_REQUEST_TIMEOUT_MS = 25000;
const SESSION_API_KEY_STORAGE = 'kokiz_session_gemini_api_key';
let inMemorySessionApiKey = '';

export type AiRuntimeMode = 'session' | 'env' | 'firebase' | 'demo';

export interface AiRuntimeStatus {
  mode: AiRuntimeMode;
  hasLiveAi: boolean;
  label: string;
}

export function getSessionGeminiApiKey(): string {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem(SESSION_API_KEY_STORAGE);
      if (stored && stored.trim()) {
        return stored.trim();
      }
    } catch {
      // Fallback to in-memory key when sessionStorage is blocked
    }
  }
  return inMemorySessionApiKey;
}

export function getEnvGeminiApiKey(): string {
  const raw = import.meta.env.VITE_GEMINI_API_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function getEffectiveGeminiApiKey(): { key: string; source: 'session' | 'env' | null } {
  const sessionKey = getSessionGeminiApiKey();
  if (sessionKey) return { key: sessionKey, source: 'session' };
  const envKey = getEnvGeminiApiKey();
  if (envKey) return { key: envKey, source: 'env' };
  return { key: '', source: null };
}

export function setSessionGeminiApiKey(rawKey: string): boolean {
  const cleaned = rawKey.trim();
  if (!cleaned) {
    clearSessionGeminiApiKey();
    return false;
  }
  inMemorySessionApiKey = cleaned;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(SESSION_API_KEY_STORAGE, cleaned);
    } catch {
      // In-memory key remains active for this session
    }
  }
  return true;
}

export function clearSessionGeminiApiKey(): void {
  inMemorySessionApiKey = '';
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(SESSION_API_KEY_STORAGE);
    } catch {
      // Ignore storage errors
    }
  }
}

export function hasSessionGeminiApiKey(): boolean {
  return getSessionGeminiApiKey().length > 0;
}

export function getMaskedSessionGeminiApiKey(): string {
  const key = getSessionGeminiApiKey();
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function getAiRuntimeStatus(): AiRuntimeStatus {
  const { source } = getEffectiveGeminiApiKey();
  if (source === 'session') {
    return { mode: 'session', hasLiveAi: true, label: 'Oturum Anahtarı Aktif' };
  }
  if (source === 'env') {
    return { mode: 'env', hasLiveAi: true, label: 'Ortam Anahtarı Aktif' };
  }
  if (getFirebaseApp()) {
    return { mode: 'firebase', hasLiveAi: true, label: 'Firebase AI Aktif' };
  }
  return { mode: 'demo', hasLiveAi: false, label: 'Demo Modu' };
}

function getAiModel(modelName: string, systemInstruction?: string) {
  const app = getFirebaseApp();
  if (!app) return null;
  try {
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    return getGenerativeModel(ai, {
      model: modelName,
      ...(systemInstruction ? { systemInstruction } : {})
    });
  } catch {
    return null;
  }
}

interface GeminiTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export class GeminiApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
  }
}

function formatGeminiHttpError(status: number, apiMessage?: string, modelName?: string): string {
  const trimmed = apiMessage?.trim();
  const detail = trimmed ? ` — ${trimmed.slice(0, 140)}` : '';
  const modelLabel = modelName || AI_MODELS[0];
  if (status === 400) {
    return `HTTP 400: Geçersiz istek veya model parametresi${detail}`;
  }
  if (status === 401 || status === 403) {
    return `HTTP ${status}: API anahtarı geçersiz veya yetkisiz${detail}`;
  }
  if (status === 404) {
    return `HTTP 404: Model (${modelLabel}) bulunamadı veya erişilemiyor${detail}`;
  }
  if (status === 429) {
    return `HTTP 429: Kota veya hız sınırı aşıldı (${modelLabel})${detail}`;
  }
  return `HTTP ${status}: Gemini API isteği başarısız oldu${detail}`;
}

function isRetryableModelStatus(status?: number): boolean {
  return status === 404 || status === 429;
}

function extractFirebaseErrorStatus(err: unknown): number | undefined {
  if (err && typeof err === 'object') {
    const maybeStatus = (err as { status?: unknown; httpStatus?: unknown }).status ??
      (err as { httpStatus?: unknown }).httpStatus;
    if (typeof maybeStatus === 'number' && Number.isFinite(maybeStatus)) {
      return maybeStatus;
    }
  }
  if (err instanceof Error) {
    const match = err.message.match(/\b(400|401|403|404|429|500|502|503)\b/);
    if (match) return Number(match[1]);
    const lower = err.message.toLowerCase();
    if (lower.includes('not found') || lower.includes('not_found')) return 404;
    if (lower.includes('quota') || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
      return 429;
    }
  }
  return undefined;
}

function isVertexExpressKey(apiKey: string): boolean {
  return apiKey.trim().startsWith('AQ.');
}

async function fetchModelEndpoint(
  endpointUrl: string,
  headers: Record<string, string>,
  modelName: string,
  systemInstruction: string,
  contents: GeminiTurn[],
  options?: { jsonMode?: boolean; temperature?: number }
): Promise<string> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? globalThis.setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS)
    : null;

  try {
    const generationConfig: Record<string, unknown> = {
      temperature: options?.temperature ?? 0.45,
      maxOutputTokens: 2048
    };
    if (options?.jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }

    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers,
      signal: controller?.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig
      })
    });

    if (!response.ok) {
      let apiMessage = '';
      try {
        const errJson = (await response.json()) as { error?: { message?: string } };
        apiMessage = errJson?.error?.message || '';
      } catch {
        // Ignore non-JSON error body
      }
      throw new GeminiApiError(
        formatGeminiHttpError(response.status, apiMessage, modelName),
        response.status
      );
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        finishReason?: string;
      }>;
      promptFeedback?: { blockReason?: string };
    };
    const text = data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || '')
      .join('')
      .trim();
    if (!text) {
      const reason = data.promptFeedback?.blockReason || data.candidates?.[0]?.finishReason;
      throw new GeminiApiError(
        reason ? `Gemini API yanıt üretemedi (${reason}).` : 'Gemini API boş yanıt döndürdü.'
      );
    }
    return text;
  } catch (err) {
    if (err instanceof GeminiApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GeminiApiError('Zaman aşımı: Gemini API isteği 25 saniye içinde yanıt vermedi.');
    }
    const rawMsg = err instanceof Error ? err.message : 'Bilinmeyen ağ hatası';
    throw new GeminiApiError(`Ağ veya CORS hatası: ${rawMsg}`);
  } finally {
    if (timeoutId !== null) {
      globalThis.clearTimeout(timeoutId);
    }
  }
}

async function fetchGeminiForModel(
  apiKey: string,
  modelName: string,
  systemInstruction: string,
  contents: GeminiTurn[],
  options?: { jsonMode?: boolean; temperature?: number }
): Promise<string> {
  if (isVertexExpressKey(apiKey)) {
    const encodedKey = encodeURIComponent(apiKey);
    const jsonHeaders = { 'Content-Type': 'application/json' };
    try {
      return await fetchModelEndpoint(
        `https://aiplatform.googleapis.com/v1beta1/publishers/google/models/${modelName}:generateContent?key=${encodedKey}`,
        jsonHeaders,
        modelName,
        systemInstruction,
        contents,
        options
      );
    } catch (err) {
      if (err instanceof GeminiApiError && err.status === 404) {
        return await fetchModelEndpoint(
          `https://aiplatform.googleapis.com/v1/publishers/google/models/${modelName}:generateContent?key=${encodedKey}`,
          jsonHeaders,
          modelName,
          systemInstruction,
          contents,
          options
        );
      }
      throw err;
    }
  }

  return await fetchModelEndpoint(
    `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
    {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    modelName,
    systemInstruction,
    contents,
    options
  );
}

async function fetchGeminiWithKey(
  apiKey: string,
  systemInstruction: string,
  contents: GeminiTurn[],
  options?: { jsonMode?: boolean; temperature?: number }
): Promise<string> {
  const cleanedKey = apiKey.trim();
  if (!cleanedKey) {
    throw new GeminiApiError(
      'API anahtarı boş: VITE_GEMINI_API_KEY tanımlı değil veya Ayarlar üzerinden oturum anahtarı girilmedi.'
    );
  }
  if (typeof fetch !== 'function') {
    throw new GeminiApiError('Bu tarayıcı ortamında fetch API kullanılamıyor.');
  }

  let lastError: GeminiApiError | null = null;
  for (let i = 0; i < AI_MODELS.length; i++) {
    const modelName = AI_MODELS[i];
    try {
      return await fetchGeminiForModel(
        cleanedKey,
        modelName,
        systemInstruction,
        contents,
        options
      );
    } catch (err) {
      if (err instanceof GeminiApiError) {
        lastError = err;
        const hasMoreModels = i < AI_MODELS.length - 1;
        if (isRetryableModelStatus(err.status) && hasMoreModels) {
          continue;
        }
        throw err;
      }
      throw err;
    }
  }

  throw lastError ?? new GeminiApiError('Gemini API isteği tüm modellerde başarısız oldu.');
}

async function generateWithHybridAi(
  systemInstruction: string,
  prompt: string,
  options?: { jsonMode?: boolean; temperature?: number }
): Promise<string> {
  const contents: GeminiTurn[] = [{ role: 'user', parts: [{ text: prompt }] }];

  const { key } = getEffectiveGeminiApiKey();
  if (key) {
    return await fetchGeminiWithKey(key, systemInstruction, contents, options);
  }

  if (getFirebaseApp()) {
    let lastError: GeminiApiError | null = null;
    for (let i = 0; i < AI_MODELS.length; i++) {
      const modelName = AI_MODELS[i];
      const model = getAiModel(modelName, systemInstruction);
      if (!model) continue;
      try {
        const res = await model.generateContent(prompt);
        const text = res.response.text().trim();
        if (text) return text;
        throw new GeminiApiError('Firebase AI boş yanıt döndürdü.');
      } catch (err) {
        const status = err instanceof GeminiApiError ? err.status : extractFirebaseErrorStatus(err);
        const message =
          err instanceof GeminiApiError
            ? err.message
            : status
              ? formatGeminiHttpError(status, err instanceof Error ? err.message : undefined, modelName)
              : `Firebase AI hatası: ${err instanceof Error ? err.message : 'İstek başarısız oldu.'}`;
        const wrapped = new GeminiApiError(message, status);
        lastError = wrapped;
        const hasMoreModels = i < AI_MODELS.length - 1;
        if (isRetryableModelStatus(status) && hasMoreModels) {
          continue;
        }
        throw wrapped;
      }
    }
    if (lastError) throw lastError;
  }

  throw new GeminiApiError(
    'API anahtarı boş: VITE_GEMINI_API_KEY tanımlı değil veya Ayarlar üzerinden oturum anahtarı girilmedi.'
  );
}

async function generateMultiTurnChatWithHybridAi(
  systemInstruction: string,
  turns: GeminiTurn[]
): Promise<string> {
  if (turns.length === 0) {
    throw new GeminiApiError('Gönderilecek sohbet iletisi boş.');
  }

  const { key } = getEffectiveGeminiApiKey();
  if (key) {
    return await fetchGeminiWithKey(key, systemInstruction, turns, {
      jsonMode: false,
      temperature: 0.55
    });
  }

  if (getFirebaseApp()) {
    let lastError: GeminiApiError | null = null;
    for (let i = 0; i < AI_MODELS.length; i++) {
      const modelName = AI_MODELS[i];
      const model = getAiModel(modelName, systemInstruction);
      if (!model) continue;
      try {
        if (turns.length > 1) {
          const chat = model.startChat({ history: turns.slice(0, -1) });
          const latest = turns[turns.length - 1]?.parts?.[0]?.text || '';
          const res = await chat.sendMessage(latest);
          const text = res.response.text().trim();
          if (text) return text;
        } else {
          const res = await model.generateContent(turns[0]?.parts?.[0]?.text || '');
          const text = res.response.text().trim();
          if (text) return text;
        }
        throw new GeminiApiError('Firebase AI sohbet yanıtı boş.');
      } catch (err) {
        const status = err instanceof GeminiApiError ? err.status : extractFirebaseErrorStatus(err);
        const message =
          err instanceof GeminiApiError
            ? err.message
            : status
              ? formatGeminiHttpError(status, err instanceof Error ? err.message : undefined, modelName)
              : `Firebase AI hatası: ${err instanceof Error ? err.message : 'Sohbet isteği başarısız oldu.'}`;
        const wrapped = new GeminiApiError(message, status);
        lastError = wrapped;
        const hasMoreModels = i < AI_MODELS.length - 1;
        if (isRetryableModelStatus(status) && hasMoreModels) {
          continue;
        }
        throw wrapped;
      }
    }
    if (lastError) throw lastError;
  }

  throw new GeminiApiError(
    'API anahtarı boş: VITE_GEMINI_API_KEY tanımlı değil veya Ayarlar üzerinden oturum anahtarı girilmedi.'
  );
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function diagnoseFlowAnswerAi(
  question: QuestionCard,
  selectedOptionIndex: number,
  rawReasoning: string,
  member?: AnonymousMemberTokens | null
): Promise<AiDiagnosisResult> {
  const cleanReasoning = anonymizeForAi(rawReasoning, member);
  const chosenText = question.options[selectedOptionIndex] || 'Belirtilmedi';
  const systemInstruction =
    "Sen 'kökiz' bilişsel teşhis motorusun. Öğrencinin yanlış cevabını adlandır, bilişsel tetikleyicisini bul, karşı örnek ver ve 3 adımlı onarım planı üret. Yanıtı yalnızca geçerli JSON olarak ver; emoji kullanma, kişisel veri isteme.";
  const prompt = [
    `Konu: ${question.topic} (${question.subject})`,
    `Soru: ${question.question}`,
    `Seçilen yanlış şık: ${chosenText}`,
    `Doğru şık: ${question.options[question.answer] ?? ''}`,
    `Öğrenci açıklaması: ${cleanReasoning || 'Belirtilmedi'}`,
    `JSON şeması: {"misconceptionName": string, "cognitiveTrigger": string, "counterExample": string, "repairSteps": [string, string, string], "confidenceNote": string}`
  ].join('\n');

  const rawText = await generateWithHybridAi(systemInstruction, prompt, { jsonMode: true });
  const parsed = extractJsonObject(rawText);
  if (parsed && typeof parsed.misconceptionName === 'string') {
    const steps = Array.isArray(parsed.repairSteps)
      ? parsed.repairSteps.map((s) => String(s)).filter(Boolean).slice(0, 3)
      : [];
    return {
      misconceptionName: parsed.misconceptionName,
      cognitiveTrigger: String(parsed.cognitiveTrigger || question.rootHint),
      counterExample: String(parsed.counterExample || question.learningOutcome),
      repairSteps:
        steps.length > 0
          ? steps
          : [
              'Kavramın geçerlilik koşulunu baştan yaz.',
              'Seçtiğin şıktaki gizli varsayımı kontrol et.',
              'Karşı örnekle doğrulama yap.'
            ],
      confidenceNote: String(parsed.confidenceNote || 'Yapay zekâ hata yapabilir; çözümü adımlarla doğrula.'),
      isLocalFallback: false
    };
  }
  throw new GeminiApiError('Gemini API teşhis yanıtı beklenen JSON biçiminde değil.');
}

export async function analyzeLabModeAi(
  mode: LabMode,
  scenario: DynamicLabScenario,
  selectedStepIndex: number,
  rawReasoning: string,
  member?: AnonymousMemberTokens | null
): Promise<AiDiagnosisResult> {
  const cleanReasoning = anonymizeForAi(rawReasoning, member);
  const selectedStepText = scenario.solutionSteps[selectedStepIndex] || scenario.solutionSteps[0] || '';

  const modeDirective =
    mode === 'ikna'
      ? "Mod: 'Beni İkna Et'. Öğrencinin kendi savunmasındaki mantıksal boşluğu ve gizli varsayımı yakala; ezber söylemeden somut bir karşı örnekle çürüt."
      : mode === 'kopma'
        ? `Mod: 'Nerede Koptun?'. Öğrencinin işaretlediği kırılma adımı (${selectedStepIndex + 1}. adım: "${selectedStepText}") üzerinde düşünme zincirinin neden koptuğunu açıkla ve sonraki adıma köprü kur.`
        : "Mod: 'Düşünce Otopsisi'. Öğrencinin yaptığı çözümü adım adım otopsi yaparak ilk hatalı geçişi ve kök kavram yanılgısını adlandır.";

  const systemInstruction =
    "Sen 'kökiz Lab' derin bilişsel analiz uzmanısın. Türkçe, net, yapılandırılmış ve pedagojik olarak güçlü yanıt ver. Yalnızca geçerli JSON döndür, emoji kullanma, kişisel veri isteme.";

  const prompt = [
    modeDirective,
    `Ders / Konu: ${scenario.subject} / ${scenario.topic}`,
    `Senaryo / Soru: ${scenario.question}`,
    scenario.solutionSteps.length > 0 ? `Çözüm Adımları:\n- ${scenario.solutionSteps.join('\n- ')}` : '',
    `Öğrenci Girdisi: ${cleanReasoning || 'Öğrenci ek açıklama yazmadı; seçili adım ve senaryo üzerinden temel yanılgıyı incele.'}`,
    `JSON şeması: {"misconceptionName": string, "cognitiveTrigger": string, "counterExample": string, "repairSteps": [string, string, string], "confidenceNote": string}`
  ]
    .filter(Boolean)
    .join('\n');

  const rawText = await generateWithHybridAi(systemInstruction, prompt, { jsonMode: true });
  const parsed = extractJsonObject(rawText);
  if (parsed && typeof parsed.misconceptionName === 'string') {
    const steps = Array.isArray(parsed.repairSteps)
      ? parsed.repairSteps.map((s) => String(s)).filter(Boolean).slice(0, 3)
      : [];
    return {
      misconceptionName: parsed.misconceptionName,
      cognitiveTrigger: String(parsed.cognitiveTrigger || scenario.rootHint),
      counterExample: String(parsed.counterExample || scenario.learningOutcome),
      repairSteps:
        steps.length > 0
          ? steps
          : [
              'Senaryodaki temel varsayımı açıkça yaz.',
              'Seçili adımın geçerlilik sınırını test et.',
              'Kök ipucunu kullanarak yeni bir örnekle doğrula.'
            ],
      confidenceNote: String(parsed.confidenceNote || 'Yapay zekâ hata yapabilir; adımları ders notlarınla karşılaştır.'),
      isLocalFallback: false
    };
  }
  throw new GeminiApiError('Gemini API laboratuvar analizi beklenen JSON biçiminde değil.');
}

export async function generateLabScenarioAi(
  mode: LabMode,
  rawTopic: string,
  educationLevel: EducationLevel,
  member?: AnonymousMemberTokens | null
): Promise<DynamicLabScenario> {
  const cleanTopic = anonymizeForAi(rawTopic, member) || 'Türev ve Mutlak Maksimum/Minimum';
  const systemInstruction =
    "Sen 'kökiz Lab' senaryo üreticisisin. Sadece Türkçe ve geçerli JSON döndür, emoji kullanma.";
  const prompt = [
    `Mod: ${mode} | Kademe: ${educationLevel}`,
    `Konu: "${cleanTopic}"`,
    `JSON şeması: {"subject": string, "topic": string, "question": string, "solutionSteps": [string, string, string, string], "rootHint": string, "learningOutcome": string}`
  ].join('\n');

  const rawText = await generateWithHybridAi(systemInstruction, prompt, { jsonMode: true });
  const parsed = extractJsonObject(rawText);
  if (parsed && typeof parsed.question === 'string') {
    const steps = Array.isArray(parsed.solutionSteps)
      ? parsed.solutionSteps.map((s) => String(s)).filter(Boolean)
      : [];
    return {
      id: `lab_${crypto.randomUUID().slice(0, 8)}`,
      subject: String(parsed.subject || inferSubject(cleanTopic)),
      topic: String(parsed.topic || cleanTopic),
      question: parsed.question,
      solutionSteps:
        steps.length > 0
          ? steps
          : [
              `1. ${cleanTopic} temel varsayımını belirle.`,
              '2. Sınır veya kırılma adımını incele.',
              '3. Karşı örnekle doğruluğu test et.'
            ],
      rootHint: String(parsed.rootHint || `${cleanTopic} için ön koşulları baştan denetle.`),
      learningOutcome: String(parsed.learningOutcome || `${cleanTopic} akıl yürütmesini doğru kurar.`),
      isAiGenerated: true
    };
  }
  throw new GeminiApiError('Gemini API senaryo yanıtı beklenen JSON biçiminde değil.');
}

export async function generateAkisQuestionBatchAi(
  rawScope: string,
  educationLevel: EducationLevel,
  count: number,
  batchIndex: number,
  member?: AnonymousMemberTokens | null
): Promise<{ questions: QuestionCard[]; isFallback: boolean }> {
  const cleanScope = anonymizeForAi(rawScope, member) || 'Matematik ve Fizik';
  const systemInstruction =
    "Sen 'kökiz' soru yazarısın. Kavram yanılgılarını ölçen çoktan seçmeli Türkçe sorular üret. Her yanlış şık için neden o şıkkın seçilebileceğini adlandıran optionDiagnostics ver. Sadece geçerli JSON döndür, emoji kullanma.";
  const prompt = [
    `Kapsam: "${cleanScope}" | Kademe: ${educationLevel} | Adet: ${count} | Tur: ${batchIndex}`,
    `JSON şeması: {"questions": [{"topic": string, "subject": string, "difficulty": string, "question": string, "options": [string, string, string, string], "answer": number, "rootHint": string, "learningOutcome": string, "solutionSteps": [string, string, string], "optionDiagnostics": {"0"?: {"misconceptionName": string, "briefExplanation": string}, "1"?: {"misconceptionName": string, "briefExplanation": string}, "2"?: {"misconceptionName": string, "briefExplanation": string}, "3"?: {"misconceptionName": string, "briefExplanation": string}}}]}`
  ].join('\n');

  const rawText = await generateWithHybridAi(systemInstruction, prompt, { jsonMode: true, temperature: 0.6 });
  const parsed = extractJsonObject(rawText);
  if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
    const mapped: QuestionCard[] = parsed.questions.slice(0, count).map((item, idx) => {
      const obj = item as Record<string, unknown>;
      const options = Array.isArray(obj.options) ? obj.options.map((o) => String(o)).slice(0, 4) : [];
      const answer = Math.min(3, Math.max(0, Number(obj.answer) || 0));
      const rawDiag =
        obj.optionDiagnostics && typeof obj.optionDiagnostics === 'object'
          ? (obj.optionDiagnostics as Record<string, unknown>)
          : {};
      const optionDiagnostics: Record<number, OptionDiagnostic> = {};
      for (let optIdx = 0; optIdx < 4; optIdx++) {
        if (optIdx === answer) continue;
        const entry = rawDiag[String(optIdx)] as Record<string, unknown> | undefined;
        if (entry && typeof entry === 'object') {
          optionDiagnostics[optIdx] = {
            optionIndex: optIdx,
            misconceptionName: String(
              entry.misconceptionName || `${String(obj.topic || cleanScope)} Kavram Yanılgısı`
            ),
            briefExplanation: String(
              entry.briefExplanation || obj.rootHint || 'Bu seçenek gizli varsayım veya sınır koşulu hatası içerir.'
            )
          };
        }
      }
      const solutionSteps = Array.isArray(obj.solutionSteps)
        ? obj.solutionSteps.map((s) => String(s)).filter(Boolean).slice(0, 5)
        : [];

      return {
        id: `ai_q_${batchIndex}_${idx}_${crypto.randomUUID().slice(0, 6)}`,
        topic: String(obj.topic || cleanScope),
        subject: String(obj.subject || inferSubject(cleanScope)),
        difficulty: String(obj.difficulty || (educationLevel === 'lise' ? 'Lise' : 'Üniversite')),
        question: String(obj.question || ''),
        options: options.length === 4 ? options : ['Seçenek A', 'Seçenek B', 'Seçenek C', 'Seçenek D'],
        answer,
        rootHint: String(obj.rootHint || 'Temel tanım ve sınır koşullarını kontrol et.'),
        learningOutcome: String(obj.learningOutcome || `${cleanScope} kavramını doğru uygular.`),
        optionDiagnostics,
        solutionSteps
      };
    });
    const valid = mapped.filter((q) => q.question.length > 8);
    if (valid.length > 0) return { questions: valid, isFallback: false };
  }
  throw new GeminiApiError('Gemini API soru üretimi beklenen JSON biçiminde değil.');
}

export async function generateSinaptikQuestionAi(
  area: string,
  level: EducationLevel,
  department: string,
  questionNumber: number,
  member?: AnonymousMemberTokens | null
): Promise<SinaptikQuestion> {
  const cleanArea = anonymizeForAi(area, member) || 'Genel Kültür';
  const cleanDept = anonymizeForAi(department, member);
  const systemInstruction =
    "Sen 'kökiz Sinaptik' soru motorusun. Hızlı yanıtlanabilir, kavram yanılgısı içeren 1 Türkçe çoktan seçmeli soru üret. Yalnızca JSON döndür, emoji kullanma.";
  const prompt = [
    `Alan: ${cleanArea} | Kademe: ${level} | Bölüm: ${cleanDept || 'Genel'} | Soru #${questionNumber}`,
    `JSON: {"question": string, "options": [string, string, string, string], "correctIndex": number, "misconceptionName": string, "rootHint": string, "learningOutcome": string}`
  ].join('\n');

  const rawText = await generateWithHybridAi(systemInstruction, prompt, { jsonMode: true, temperature: 0.6 });
  const parsed = extractJsonObject(rawText);
  if (parsed && typeof parsed.question === 'string' && Array.isArray(parsed.options)) {
    return {
      id: `syn_${questionNumber}_${crypto.randomUUID().slice(0, 6)}`,
      area: cleanArea,
      educationLevel: level,
      question: parsed.question,
      options: parsed.options.map((o) => String(o)).slice(0, 4),
      correctIndex: Math.min(3, Math.max(0, Number(parsed.correctIndex) || 0)),
      misconceptionName: String(parsed.misconceptionName || `${cleanArea} Kavram Yanılgısı`),
      rootHint: String(parsed.rootHint || 'Temel ilkeyi doğrudan uygula.'),
      learningOutcome: String(parsed.learningOutcome || `${cleanArea} kazanımını pekiştirir.`),
      isAiGenerated: true
    };
  }
  throw new GeminiApiError('Gemini API Sinaptik soru yanıtı beklenen JSON biçiminde değil.');
}

export async function generate3DSceneAi(
  rawPrompt: string,
  member?: AnonymousMemberTokens | null
): Promise<Dynamic3DSceneSpec> {
  const cleanPrompt = anonymizeForAi(rawPrompt, member) || 'Serbest cisim diyagramı';
  const systemInstruction =
    "Sen 'kökiz 3D Lab' sahne tasarımcısısın. Kullanıcının yazdığı konuyu 3 boyutlu nesneler ve vektörlerle tanımla. Sadece geçerli JSON döndür, emoji kullanma.";
  const prompt = [
    `İstenen 3D sahne: "${cleanPrompt}"`,
    `JSON şeması: {"title": string, "subtitle": string, "principleFormula": string, "misconceptionNote": string, "archetype": "rigid_forces"|"fluid_wind_flow"|"tank_volume"|"surface_plot"|"geometric_solids"|"orbital_field", "objects": [{"shape":"box"|"sphere"|"cylinder"|"cone"|"ramp"|"ring","x":number,"y":number,"z":number,"w":number,"h":number,"d":number,"colorRole":"violet"|"cyan"|"amber"|"success"|"danger"|"neutral","label":string}], "vectors": [{"startX":number,"startY":number,"startZ":number,"dirX":number,"dirY":number,"dirZ":number,"magnitude":number,"colorRole":"violet"|"cyan"|"amber"|"success"|"danger"|"neutral","label":string}], "flowEnabled": boolean, "sliderLabel": string, "sliderUnit": string, "sliderMin": number, "sliderMax": number, "sliderDefault": number}`
  ].join('\n');

  const rawText = await generateWithHybridAi(systemInstruction, prompt, { jsonMode: true });
  const parsed = extractJsonObject(rawText);
  if (parsed && typeof parsed.title === 'string' && Array.isArray(parsed.objects)) {
    return {
      ...DEFAULT_3D_SCENE,
      id: `3d_${crypto.randomUUID().slice(0, 8)}`,
      promptUsed: cleanPrompt,
      title: parsed.title,
      subtitle: String(parsed.subtitle || cleanPrompt),
      principleFormula: String(parsed.principleFormula || ''),
      misconceptionNote: String(parsed.misconceptionNote || DEFAULT_3D_SCENE.misconceptionNote),
      archetype: (parsed.archetype as Dynamic3DSceneSpec['archetype']) || 'rigid_forces',
      objects: (parsed.objects as Dynamic3DSceneSpec['objects']).slice(0, 8),
      vectors: Array.isArray(parsed.vectors)
        ? (parsed.vectors as Dynamic3DSceneSpec['vectors']).slice(0, 8)
        : DEFAULT_3D_SCENE.vectors,
      flowEnabled: Boolean(parsed.flowEnabled),
      sliderLabel: String(parsed.sliderLabel || 'Parametre'),
      sliderUnit: String(parsed.sliderUnit || ''),
      sliderMin: Number(parsed.sliderMin ?? 0),
      sliderMax: Number(parsed.sliderMax ?? 10),
      sliderDefault: Number(parsed.sliderDefault ?? 5),
      isAiGenerated: true
    };
  }
  throw new GeminiApiError('Gemini API 3D sahne yanıtı beklenen JSON biçiminde değil.');
}

export async function generateChatReplyAi(
  role: ChatRoleKey,
  rawPrompt: string,
  history: Pick<ChatMessage, 'isFromUser' | 'text'>[] = [],
  member?: AnonymousMemberTokens | null
): Promise<string> {
  const cleanPrompt = anonymizeForAi(rawPrompt, member);
  const roleInstruction =
    role === 'socratic'
      ? "Sen 'kökiz' uygulamasının Sokratik bilişsel koçusun. Öğrenci konu anlatımı isterse temel sezgiyi kısa ve net açıkla, ardından 1-2 yönlendirici soru ve somut karşı örnekle öğrenciyi düşündür. Sadece Türkçe yaz, emoji kullanma."
      : role === 'fast'
        ? "Sen 'kökiz' hızlı kavram kontrol asistanısın. En fazla 4-5 kısa, vurucu cümleyle sık yapılan yanılgıyı ve doğru kuralı açıkla. Sadece Türkçe yaz, emoji kullanma."
        : "Sen 'kökiz' Türev, Matematik ve Fizik uzmanısın. Konu anlatımı veya soru çözümünde adımları net sırala, olası kavram yanılgısını ve geçerlilik koşulunu özellikle vurgula. Sadece Türkçe yaz, emoji kullanma.";

  const recentTurns: GeminiTurn[] = history
    .filter((m) => m.text.trim().length > 0 && !m.text.startsWith('Bağlantı gecikmesi'))
    .slice(-8)
    .map((m) => ({
      role: m.isFromUser ? 'user' : 'model',
      parts: [{ text: anonymizeForAi(m.text, member) }]
    }));

  const lastTurn = recentTurns[recentTurns.length - 1];
  if (!lastTurn || lastTurn.role !== 'user' || lastTurn.parts[0]?.text !== cleanPrompt) {
    recentTurns.push({ role: 'user', parts: [{ text: cleanPrompt }] });
  }

  return await generateMultiTurnChatWithHybridAi(roleInstruction, recentTurns);
}

export async function generateAiStudyProgramAi(
  gaps: MisconceptionGapDoc[],
  subjects: UserSubject[],
  learningPace: LearningPaceMode,
  reminderTime: string,
  member?: AnonymousMemberTokens | null
): Promise<StudyProgramItem[]> {
  const activeGaps = gaps.filter((g) => g.status !== 'repaired');
  const paceLabel =
    learningPace === 'intensive' ? 'Yoğun' : learningPace === 'steady' ? 'Sakin' : 'Dengeli';

  const sanitizedGaps = activeGaps.slice(0, 4).map((g) => ({
    subject: anonymizeForAi(g.subjectHint || 'Genel', member),
    topic: anonymizeForAi(g.topic, member),
    misconception: anonymizeForAi(g.misconceptionName, member)
  }));

  const sanitizedSubjects = subjects.slice(0, 6).map((s) => ({
    name: anonymizeForAi(s.name, member),
    hours: s.studyHours,
    target: s.targetHours
  }));

  const systemInstruction =
    "Sen 'kökiz' kişisel çalışma programı planlayıcısısın. Öğrencinin yalnızca anonim eksik konu ve ders bilgilerine göre 2 ya da 3 uygulanabilir çalışma bloğu üret. Yalnızca JSON döndür, emoji kullanma.";

  const prompt = [
    `Tempo: ${paceLabel} | Tercih edilen saat: ${reminderTime}`,
    `Aktif eksikler: ${JSON.stringify(sanitizedGaps)}`,
    `Ders saatleri: ${JSON.stringify(sanitizedSubjects)}`,
    `JSON şeması: {"items": [{"dayLabel": string, "timeSlot": string, "subject": string, "topic": string, "goalNote": string}]}`
  ].join('\n');

  const rawText = await generateWithHybridAi(systemInstruction, prompt, { jsonMode: true });
  const parsed = extractJsonObject(rawText);
  if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
    const mapped = parsed.items
      .slice(0, 3)
      .map((it) => {
        const obj = it as Record<string, unknown>;
        return {
          id: `prog_ai_${crypto.randomUUID().slice(0, 6)}`,
          dayLabel: String(obj.dayLabel || 'Bugün'),
          timeSlot: String(obj.timeSlot || `${reminderTime} - 20:45`),
          subject: String(obj.subject || subjects[0]?.name || 'Matematik'),
          topic: String(obj.topic || 'Kavram Onarım Bloğu'),
          goalNote: String(obj.goalNote || `${paceLabel} plan kapsamında kök yanılgı tekrarı yap.`),
          isCompleted: false,
          source: 'ai' as const
        };
      })
      .filter((it) => it.topic.trim().length > 0);
    if (mapped.length > 0) return mapped;
  }
  throw new GeminiApiError('Gemini API çalışma programı yanıtı beklenen JSON biçiminde değil.');
}

function inferSubject(topic: string): string {
  const lower = topic.toLowerCase();
  if (lower.includes('türev') || lower.includes('limit') || lower.includes('integral') || lower.includes('mat')) {
    return 'Matematik';
  }
  if (lower.includes('newton') || lower.includes('kuvvet') || lower.includes('fizik') || lower.includes('akım')) {
    return 'Fizik';
  }
  if (lower.includes('kimya') || lower.includes('denge') || lower.includes('asit')) {
    return 'Kimya';
  }
  if (lower.includes('ingilizce') || lower.includes('english')) {
    return 'İngilizce';
  }
  return 'Genel';
}
