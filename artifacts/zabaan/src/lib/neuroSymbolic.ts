import type { DealTerms, Language, MaterialOwner, Trade } from '@/types/deal';
import { inferredBalance, mergePayments } from './paymentDraft';
import {
  parseDeadlineTemporal,
  resolveDeadline,
  type DeadlineTemporal,
} from '@/lib/deadlineResolver';

export type ExtractedLanguageCode = 'te-IN' | 'hi-IN' | 'en-IN';
export type ExtractedTrade =
  | 'painting'
  | 'plumbing'
  | 'electrical'
  | 'carpentry'
  | 'ac_repair'
  | 'civil'
  | 'auto_cab'
  | 'domestic_help'
  | 'tailoring'
  | 'catering'
  | 'events_services'
  | 'delivery'
  | 'other';

export type UtteranceIntent =
  | 'new_deal'
  | 'correction'
  | 'lock_command'
  | 'mic_check'
  | 'non_deal_noise';

export interface ExtractedDeal {
  utteranceIntent?: UtteranceIntent;
  detectedLanguage: ExtractedLanguageCode;
  trade: ExtractedTrade;
  workScope: string;
  contractorName: string | null;
  ownerPhone: string | null;
  total: number | null;
  advance: number | null;
  midWork: number | null;
  completion: number | null;
  completionIsRelativeRemainder?: boolean;
  materialsOwnership: 'homeowner' | 'contractor' | null;
  materialsNotApplicable?: boolean;
  voiceLockRequested?: boolean;
  deadline: string | null;
  deadlineTemporal?: DeadlineTemporal | null;
}

export interface PreviousDealPayload {
  detectedLanguage: ExtractedLanguageCode;
  trade: ExtractedTrade;
  workScope: string;
  contractorName: string | null;
  ownerPhone: string | null;
  total: number | null;
  advance: number | null;
  midWork: number | null;
  completion: number | null;
  completionIsRelativeRemainder?: boolean;
  materialsOwnership: 'homeowner' | 'contractor' | null;
  materialsNotApplicable?: boolean;
  deadline: string | null;
  deadlineTemporal?: DeadlineTemporal | null;
}

const TRADE_MAP: Record<ExtractedTrade, Trade> = {
  painting: 'Painting',
  plumbing: 'Plumbing',
  electrical: 'Electrical',
  carpentry: 'Carpentry',
  ac_repair: 'AC Repair',
  civil: 'Civil Work',
  auto_cab: 'Auto / Cab',
  domestic_help: 'Domestic Help',
  tailoring: 'Tailoring',
  catering: 'Catering',
  delivery: 'Delivery',
  events_services: 'Events & Services',
  other: 'Other',
};

const REVERSE_TRADE_MAP: Record<Trade, ExtractedTrade> = {
  Painting: 'painting',
  Plumbing: 'plumbing',
  Electrical: 'electrical',
  Carpentry: 'carpentry',
  'AC Repair': 'ac_repair',
  'Civil Work': 'civil',
  'Auto / Cab': 'auto_cab',
  'Domestic Help': 'domestic_help',
  Tailoring: 'tailoring',
  Catering: 'catering',
  Delivery: 'delivery',
  'Events & Services': 'events_services',
  Other: 'other',
};

const SERVICE_ONLY_TRADES = new Set<Trade>(['Auto / Cab', 'Delivery', 'Domestic Help']);

export function languageFromDetectedCode(code: string | undefined): Language | undefined {
  if (code === 'hi-IN') return 'hinglish';
  if (code === 'te-IN') return 'tenglish';
  return undefined;
}

export function dealTermsToPreviousPayload(terms: DealTerms, language: Language): PreviousDealPayload {
  const advance = terms.milestones.find(m => m.id === 'advance')?.amount ?? null;
  const completion = terms.milestones.find(m => m.id === 'on-completion')?.amount ?? null;
  const midWork = terms.milestones.find(m => m.id !== 'advance' && m.id !== 'on-completion')?.amount ?? null;

  return {
    detectedLanguage: language === 'hinglish' ? 'hi-IN' : 'te-IN',
    trade: REVERSE_TRADE_MAP[terms.trade],
    workScope: terms.scope,
    contractorName: terms.contractorName === 'Local Contractor' ? null : terms.contractorName,
    ownerPhone: terms.ownerPhone ?? null,
    total: terms.totalAmount > 0 ? terms.totalAmount : null,
    advance,
    midWork,
    completion,
    ...(inferredBalance(terms) ? { completionIsRelativeRemainder: true } : {}),
    ...(terms.materialsNotApplicable ? { materialsNotApplicable: true } : {}),
    materialsOwnership:
      terms.materialOwner === 'Homeowner'
        ? 'homeowner'
        : terms.materialOwner === 'Contractor'
          ? 'contractor'
          : null,
    deadline: terms.deadline.trim() || null,
  };
}

function mapMaterialOwner(
  extracted: ExtractedDeal['materialsOwnership'],
  previous?: DealTerms,
): MaterialOwner | null {
  if (extracted === 'homeowner') return 'Homeowner';
  if (extracted === 'contractor') return 'Contractor';
  return previous?.materialOwner ?? null;
}

export function applyExtractedDeal(
  extracted: ExtractedDeal,
  fallbackTrade: Trade,
  previous?: DealTerms,
): DealTerms {
  const mappedTrade: Trade =
    extracted.trade !== 'other'
      ? TRADE_MAP[extracted.trade]
      : (previous?.trade ?? (extracted.workScope.trim() ? 'Other' : fallbackTrade));

  const hasAnyTerms =
    extracted.total !== null ||
    extracted.advance !== null ||
    extracted.midWork !== null ||
    extracted.completion !== null ||
    extracted.materialsOwnership !== null ||
    extracted.materialsNotApplicable === true ||
    Boolean(extracted.deadline?.trim()) ||
    Boolean(extracted.contractorName?.trim());

  const scope =
    extracted.workScope.trim() ||
    previous?.scope ||
    (hasAnyTerms ? `${mappedTrade} Work` : '');
  const contractorName = extracted.contractorName?.trim() || previous?.contractorName || 'Local Contractor';
  const ownerPhone = extracted.ownerPhone ?? previous?.ownerPhone;
  const totalAmount = extracted.total ?? previous?.totalAmount ?? 0;
  const materialOwner = mapMaterialOwner(extracted.materialsOwnership, previous);
  const materialsNotApplicable = materialOwner === null && (
    SERVICE_ONLY_TRADES.has(mappedTrade) || (mappedTrade === 'Events & Services' &&
      (extracted.materialsNotApplicable === true || (extracted.trade === 'other' && previous?.materialsNotApplicable)))
  );
  const rawDeadline = extracted.deadline?.trim() ?? '';
  const sanitizedDeadline = /^on\s+completion$/iu.test(rawDeadline) ? '' : rawDeadline;
  const deadline = sanitizedDeadline || previous?.deadline || '';

  const terms: DealTerms = {
    homeownerName: previous?.homeownerName ?? 'Homeowner',
    contractorName,
    trade: mappedTrade,
    scope,
    totalAmount,
    materialOwner,
    detectedLanguage: extracted.detectedLanguage,
    deadline,
    milestones: [],
  };
  if (materialsNotApplicable) terms.materialsNotApplicable = true;
  if (ownerPhone) terms.ownerPhone = ownerPhone;

  const deadlineChanged = Boolean(extracted.deadline?.trim() && extracted.deadline.trim() !== previous?.deadline);
  const temporal =
    extracted.deadlineTemporal ??
    (deadline ? parseDeadlineTemporal(deadline) : null);
  const resolved = temporal ? resolveDeadline(temporal) : null;
  if (resolved) {
    if (!terms.deadline.trim()) terms.deadline = resolved.display;
    terms.resolvedDeadline = resolved.display;
    terms.resolvedDeadlineIso = resolved.isoDate;
  } else if (!deadlineChanged && previous?.resolvedDeadline) {
    terms.resolvedDeadline = previous.resolvedDeadline;
    if (previous.resolvedDeadlineIso) terms.resolvedDeadlineIso = previous.resolvedDeadlineIso;
  }

  mergePayments(terms, previous, extracted);
  return terms;
}
