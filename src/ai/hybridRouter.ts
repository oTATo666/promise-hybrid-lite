import {
  getGenerativeModel,
  InferenceMode,
  type GenerateContentResult,
  type HybridParams,
} from 'firebase/ai';
import {
  CLOUD_MODEL_DISPLAY_LABEL,
  CLOUD_MODEL_NAME,
  getFirebaseAI,
  isFirebaseConfigured,
} from './firebase';
import {
  buildJinyanLocalGuardPrompt,
  buildJinyanQAPrompt,
  buildModePrompt,
  buildReworkPrompt,
  buildXingluoReviewPrompt,
  parseR2ProposalsFromText,
  runLocalDeterministicSanitize,
} from './sanitizer';
import type { Locale } from '../i18n';
import type {
  CloudReviewResult,
  ModeTaskResult,
  NormalizedInferenceSource,
  OnDeviceStatus,
  RiskLevel,
  SanitizeResult,
  WorkMode,
} from '../types';

interface PromptApiGlobal {
  LanguageModel?: {
    availability?: () => Promise<string>;
  };
  ai?: {
    languageModel?: {
      capabilities?: () => Promise<{ available?: string }>;
    };
  };
}

export async function checkChromeOnDeviceStatus(): Promise<OnDeviceStatus> {
  const g = globalThis as unknown as PromptApiGlobal;

  try {
    if (typeof g.LanguageModel?.availability === 'function') {
      const raw = (await g.LanguageModel.availability()).toLowerCase();
      if (raw === 'available' || raw === 'readily') return 'available';
      if (raw === 'downloading') return 'downloading';
      if (raw === 'downloadable' || raw === 'after-download') {
        return 'downloadable';
      }
      if (raw === 'unavailable' || raw === 'no') return 'unavailable';
    }

    if (typeof g.ai?.languageModel?.capabilities === 'function') {
      const cap = await g.ai.languageModel.capabilities();
      const raw = (cap?.available ?? '').toLowerCase();
      if (raw === 'readily' || raw === 'available') return 'available';
      if (raw === 'after-download') return 'downloadable';
      if (raw === 'no') return 'unavailable';
    }
  } catch {
    return 'unknown';
  }

  return 'unavailable';
}

function normalizeInferenceSource(
  result: GenerateContentResult,
  fallback: NormalizedInferenceSource,
): NormalizedInferenceSource {
  const fromResponse = (
    result.response as unknown as { inferenceSource?: string }
  )?.inferenceSource;
  const fromResult = (result as unknown as { inferenceSource?: string })
    ?.inferenceSource;
  const raw = (fromResponse ?? fromResult ?? '').toString().toUpperCase();

  if (raw.includes('ON_DEVICE')) return 'ON_DEVICE';
  if (raw.includes('IN_CLOUD')) return 'IN_CLOUD';
  return fallback;
}

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(new DOMException('Request aborted by Emergency Stop', 'AbortError'));
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException('Request aborted by Emergency Stop', 'AbortError'));
    };

    signal.addEventListener('abort', onAbort, { once: true });

    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

export interface OnDeviceQAResult {
  text: string;
  inferenceSource: NormalizedInferenceSource;
  latencyMs: number;
  modelLabel: string;
}

export async function runJinyanOnDeviceQA(
  input: string,
  options: { strictOnDevice: boolean; signal: AbortSignal; locale?: Locale },
): Promise<OnDeviceQAResult> {
  const ai = getFirebaseAI();
  const locale = options.locale ?? 'en';

  if (!options.strictOnDevice && !isFirebaseConfigured()) {
    // Allow local execution even if cloud config is missing; only cloud fallback requires real keys.
  }

  const hybridParams: HybridParams = options.strictOnDevice
    ? {
        mode: InferenceMode.ONLY_ON_DEVICE,
      }
    : {
        mode: InferenceMode.PREFER_ON_DEVICE,
        inCloudParams: {
          model: CLOUD_MODEL_NAME,
        },
      };

  const model = getGenerativeModel(ai, hybridParams);
  const start = performance.now();
  const result = await withAbort(
    model.generateContent(buildJinyanQAPrompt(input, locale)),
    options.signal,
  );
  const latencyMs = Math.round(performance.now() - start);
  const inferenceSource = normalizeInferenceSource(
    result,
    options.strictOnDevice ? 'ON_DEVICE' : 'IN_CLOUD',
  );

  return {
    text: result.response.text().trim(),
    inferenceSource,
    latencyMs,
    modelLabel:
      inferenceSource === 'ON_DEVICE'
        ? 'Gemini Nano (Chrome Built-in)'
        : `${CLOUD_MODEL_DISPLAY_LABEL} (Cloud Fallback)`,
  };
}

export async function runJinyanLocalGuard(
  input: string,
  signal: AbortSignal,
  locale: Locale = 'en',
): Promise<SanitizeResult> {
  const start = performance.now();
  const deterministic = runLocalDeterministicSanitize(input, locale);

  // Strict privacy invariant: Step 1 local guard NEVER sends unredacted data to cloud.
  // We attempt ONLY_ON_DEVICE Gemini Nano for semantic summary; if Nano is unavailable,
  // we remain 100% local (LOCAL_RULE_ONLY) with zero network traffic.
  try {
    const ai = getFirebaseAI();
    const localModel = getGenerativeModel(ai, {
      mode: InferenceMode.ONLY_ON_DEVICE,
    });

    const result = await withAbort(
      localModel.generateContent(
        buildJinyanLocalGuardPrompt(
          deterministic.sanitizedText,
          deterministic.riskLevel,
          locale,
        ),
      ),
      signal,
    );

    const latencyMs = Math.round(performance.now() - start);
    const inferenceSource = normalizeInferenceSource(result, 'ON_DEVICE');

    return {
      originalText: input,
      sanitizedText: deterministic.sanitizedText,
      redactions: deterministic.redactions,
      riskLevel: deterministic.riskLevel,
      riskReasons: deterministic.riskReasons,
      onDeviceAnalysis: result.response.text().trim(),
      inferenceSource,
      latencyMs,
      modelLabel: 'Gemini Nano (ONLY_ON_DEVICE)',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }

    const latencyMs = Math.round(performance.now() - start);
    return {
      originalText: input,
      sanitizedText: deterministic.sanitizedText,
      redactions: deterministic.redactions,
      riskLevel: deterministic.riskLevel,
      riskReasons: deterministic.riskReasons,
      onDeviceAnalysis:
        locale === 'zh'
          ? '本机 Gemini Nano 目前未就绪，已由瑾妍「零联网本机规则引擎」完成严格脱敏与风险分级（原始密钥 100% 不离机）。'
          : 'On-device Gemini Nano is not ready yet. Jinyan completed strict local redaction and risk tiering via the zero-network rule engine (0 raw secrets uploaded).',
      inferenceSource: 'LOCAL_RULE_ONLY',
      latencyMs,
      modelLabel: 'Local Rule Guard (0 Network)',
    };
  }
}

export async function runXingluoCloudReview(
  sanitizedText: string,
  riskLevel: RiskLevel,
  signal: AbortSignal,
  locale: Locale = 'en',
): Promise<CloudReviewResult> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      locale === 'zh'
        ? '尚未填入真实 Firebase Config：请编辑 E:\\promise-hybrid-lite\\.env.local 后重启 npm run dev，即可启用星落云端（IN_CLOUD）审查。'
        : 'Firebase Web Config not set: edit .env.local and restart npm run dev to enable Xingluo IN_CLOUD review.',
    );
  }

  const ai = getFirebaseAI();
  const cloudModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_MODEL_NAME,
    },
  });

  const start = performance.now();
  const result = await withAbort(
    cloudModel.generateContent(
      buildXingluoReviewPrompt(sanitizedText, riskLevel, locale),
    ),
    signal,
  );
  const latencyMs = Math.round(performance.now() - start);
  const reviewText = result.response.text().trim();
  const inferenceSource = normalizeInferenceSource(result, 'IN_CLOUD');

  const proposals =
    riskLevel === 'R2'
      ? parseR2ProposalsFromText(reviewText, sanitizedText, locale)
      : [];

  return {
    sentPayload: sanitizedText,
    reviewText,
    proposals,
    inferenceSource,
    latencyMs,
    modelLabel: CLOUD_MODEL_DISPLAY_LABEL,
  };
}

export async function runXingluoModeTask(
  mode: Exclude<WorkMode, 'REVIEW'>,
  sanitizedText: string,
  riskLevel: RiskLevel,
  signal: AbortSignal,
  locale: Locale = 'en',
  sanitizedCustomInstruction?: string,
): Promise<ModeTaskResult> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      locale === 'zh'
        ? '尚未填入真实 Firebase Config：请编辑 E:\\promise-hybrid-lite\\.env.local 后重启 npm run dev，即可启用星落云端模式。'
        : 'Firebase Web Config not set: edit .env.local and restart npm run dev to run cloud mode tasks.',
    );
  }

  const ai = getFirebaseAI();
  const cloudModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_MODEL_NAME,
    },
  });

  const prompt = buildModePrompt(
    mode,
    sanitizedText,
    riskLevel,
    locale,
    sanitizedCustomInstruction,
  );

  const start = performance.now();
  const result = await withAbort(cloudModel.generateContent(prompt), signal);
  const latencyMs = Math.round(performance.now() - start);

  return {
    reviewText: result.response.text().trim(),
    latencyMs,
    modelLabel: CLOUD_MODEL_DISPLAY_LABEL,
  };
}

export async function runXingluoRework(
  sanitizedContext: string,
  currentOutput: string,
  sanitizedFeedback: string,
  signal: AbortSignal,
  locale: Locale = 'en',
  sanitizedCustomInstruction?: string,
): Promise<ModeTaskResult> {
  if (!isFirebaseConfigured()) {
    throw new Error(
      locale === 'zh'
        ? '尚未填入真实 Firebase Config：请编辑 E:\\promise-hybrid-lite\\.env.local 后重启 npm run dev，即可使用星落返工。'
        : 'Firebase Web Config not set: edit .env.local and restart npm run dev to run cloud rework.',
    );
  }

  const ai = getFirebaseAI();
  const cloudModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: CLOUD_MODEL_NAME,
    },
  });

  const prompt = buildReworkPrompt(
    sanitizedContext,
    currentOutput,
    sanitizedFeedback,
    locale,
    sanitizedCustomInstruction,
  );

  const start = performance.now();
  const result = await withAbort(cloudModel.generateContent(prompt), signal);
  const latencyMs = Math.round(performance.now() - start);

  return {
    reviewText: result.response.text().trim(),
    latencyMs,
    modelLabel: CLOUD_MODEL_DISPLAY_LABEL,
  };
}
