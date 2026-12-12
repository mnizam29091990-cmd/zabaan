import type { DealTerms, Language, MaterialOwner, Milestone, Trade } from '@/types/deal';
import { markCalculatedRemainder } from '@/lib/rulesEngine';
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
  const materialsNotApplicable =
    materialOwner === null &&
    (SERVICE_ONLY_TRADES.has(mappedTrade)
      ? extracted.materialsNotApplicable !== false
      : extracted.materialsNotApplicable === true && SERVICE_ONLY_TRADES.has(mappedTrade)) ||
    (materialOwner === null && Boolean(previous?.materialsNotApplicable) && SERVICE_ONLY_TRADES.has(mappedTrade));
  const rawDeadline = extracted.deadline?.trim() ?? '';
  const sanitizedDeadline = /^on\s+completion$/iu.test(rawDeadline) ? '' : rawDeadline;
  const deadline = sanitizedDeadline || previous?.deadline || '';

  const hasExtractedMilestones =
    extracted.advance !== null ||
    extracted.midWork !== null ||
    extracted.completion !== null ||
    extracted.completionIsRelativeRemainder === true;

  let milestones: Milestone[];
  let remainderNote: { total: number; deducted: number; completion: number } | undefined;

  if (hasExtractedMilestones) {
    const prevAdvance = previous?.milestones.find(m => m.id === 'advance')?.amount ?? null;
    const prevMidWork = previous?.milestones.find(m => m.id !== 'advance' && m.id !== 'on-completion')?.amount ?? null;
    const prevCompletion = previous?.milestones.find(m => m.id === 'on-completion')?.amount ?? null;

    const effectiveAdvance = extracted.advance ?? (previous ? prevAdvance : null);
    const effectiveMidWork = extracted.midWork ?? (previous ? prevMidWork : null);
    const effectiveCompletion = extracted.completionIsRelativeRemainder
      ? null
      : (extracted.completion ?? (previous ? prevCompletion : null));

    milestones = [];
    if (effectiveAdvance !== null && effectiveAdvance > 0) {
      milestones.push({ id: 'advance', label: 'Advance', amount: effectiveAdvance, status: 'Pending' });
    }
    if (effectiveMidWork !== null && effectiveMidWork > 0) {
      milestones.push({ id: 'mid-work', label: 'Mid-work', amount: effectiveMidWork, status: 'Pending' });
    }
    if (effectiveCompletion !== null && effectiveCompletion > 0) {
      milestones.push({ id: 'on-completion', label: 'On completion', amount: effectiveCompletion, status: 'Pending' });
    } else if (
      effectiveCompletion === null &&
      extracted.completionIsRelativeRemainder === true &&
      totalAmount > 0 &&
      effectiveAdvance !== null &&
      effectiveAdvance >= 0 &&
      effectiveAdvance < totalAmount
    ) {
      const deducted = Math.round((effectiveAdvance + (effectiveMidWork ?? 0)) * 100) / 100;
      if (deducted < totalAmount) {
        const computedCompletion = Math.round((totalAmount - deducted) * 100) / 100;
        milestones.push({
          id: 'on-completion',
          label: 'On completion',
          amount: computedCompletion,
          status: 'Pending',
        });
        remainderNote = { total: totalAmount, deducted, completion: computedCompletion };
      }
    }
  } else if (totalAmount > 0 && !previous) {
    // Deterministic single-payment deal (zero advance, no mid-work, no explicit conflicting split)
    milestones = [{ id: 'on-completion', label: 'On completion', amount: totalAmount, status: 'Pending' }];
  } else if (previous) {
    if (
      extracted.total !== null &&
      extracted.total !== previous.totalAmount &&
      previous.milestones.length === 1 &&
      previous.milestones[0]?.id === 'on-completion'
    ) {
      milestones = [{ ...previous.milestones[0], amount: totalAmount }];
    } else {
      milestones = previous.milestones.map(m => ({ ...m }));
    }
  } else {
    milestones = [];
  }

  const terms: DealTerms = {
    homeownerName: previous?.homeownerName ?? 'Homeowner',
    contractorName,
    trade: mappedTrade,
    scope,
    totalAmount,
    materialOwner,
    detectedLanguage: extracted.detectedLanguage,
    deadline,
    milestones,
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

  if (remainderNote) markCalculatedRemainder(terms, remainderNote);
  return terms;
}
