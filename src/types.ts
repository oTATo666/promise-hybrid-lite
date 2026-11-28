export type RiskLevel = 'R0' | 'R1' | 'R2';

export type WorkMode = 'REVIEW' | 'PLAN' | 'POLISH' | 'INSTRUCT';

export interface ModeTaskResult {
  reviewText: string;
  latencyMs: number;
  modelLabel: string;
}

export interface ReworkContext {
  mode: WorkMode;
  sanitizedText: string;
  riskLevel: RiskLevel;
  customInstruction?: string;
  output: string;
}

export type NormalizedInferenceSource =
  | 'ON_DEVICE'
  | 'IN_CLOUD'
  | 'LOCAL_RULE_ONLY'
  | 'IDLE';

export type OnDeviceStatus =
  | 'available'
  | 'downloading'
  | 'downloadable'
  | 'unavailable'
  | 'unknown';

export type SystemState =
  | 'READY'
  | 'RUNNING'
  | 'AWAITING_R2_APPROVAL'
  | 'HALTED';

export type AgentStagePhase =
  | 'IDLE'
  | 'JINYAN_WORKING'
  | 'XINGLUO_WORKING'
  | 'R2_LOCKED'
  | 'HALTED';

export type InputSourceKind =
  | 'PRESET'
  | 'LOCAL_FS'
  | 'LOCAL_UPLOAD'
  | 'GITHUB';

export interface RedactionDiffSample {
  raw: string;
  masked: string;
}

export interface RedactionItem {
  id: string;
  category: string;
  placeholder: string;
  count: number;
  samples: RedactionDiffSample[];
}

export interface SanitizeResult {
  originalText: string;
  sanitizedText: string;
  redactions: RedactionItem[];
  riskLevel: RiskLevel;
  riskReasons: string[];
  onDeviceAnalysis?: string;
  inferenceSource: NormalizedInferenceSource;
  latencyMs: number;
  modelLabel: string;
}

export type R2ProposalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'HALTED';

export interface R2ProposalItem {
  id: string;
  title: string;
  targetFile: string;
  severity: 'HIGH' | 'CRITICAL';
  riskReason: string;
  diffBefore: string;
  diffAfter: string;
  targetSnippet?: string;
  replacementSnippet?: string;
  status: R2ProposalStatus;
  decidedAt?: string;
}

export interface CloudReviewResult {
  sentPayload: string;
  reviewText: string;
  proposals: R2ProposalItem[];
  inferenceSource: NormalizedInferenceSource;
  latencyMs: number;
  modelLabel: string;
}

export interface StepTelemetry {
  step: 'IDLE' | 'R0_ON_DEVICE_QA' | 'STEP1_LOCAL_GUARD' | 'STEP2_CLOUD_REVIEW';
  actor: string;
  inferenceSource: NormalizedInferenceSource;
  riskLevel: RiskLevel | null;
  redactionCount: number;
  latencyMs: number;
  dataLeftDevice: boolean;
  modelLabel: string;
  note?: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'CRITICAL';
  message: string;
}

export interface DemoCase {
  id: string;
  code: 'CASE_1_R0' | 'CASE_2_R1' | 'CASE_3_R2';
  label: string;
  fileName: string;
  expectedRisk: RiskLevel;
  summary: string;
  input: string;
}
