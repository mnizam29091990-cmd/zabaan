export type Language = 'tenglish' | 'hinglish';
export type Trade =
  | 'Painting'
  | 'Plumbing'
  | 'Electrical'
  | 'Carpentry'
  | 'AC Repair'
  | 'Civil Work'
  | 'Auto / Cab'
  | 'Domestic Help'
  | 'Tailoring'
  | 'Catering'
  | 'Delivery'
  | 'Events & Services'
  | 'Other';
export type MaterialOwner = 'Homeowner' | 'Contractor' | 'Split';
export type PaymentStatus = 'Pending' | 'Paid' | 'Completed';
export interface Milestone { id: string; label: string; amount: number; status: PaymentStatus }
export interface DealTerms { homeownerName: string; contractorName: string; ownerPhone?: string; trade: Trade; scope: string; totalAmount: number; materialOwner: MaterialOwner | null; materialsNotApplicable?: boolean; detectedLanguage?: string; deadline: string; resolvedDeadline?: string; resolvedDeadlineIso?: string; milestones: Milestone[] }
export interface SavedDeal { tradeInferred?: boolean; id: string; terms: DealTerms; transcript: string; timestamp: string; hash: string; payload: string; language: Language }
export interface DemoScenario { id: string; title: string; location: string; trade: Trade; language: Language; spoken: string; english: string; fix: string; fixEnglish: string; followup: string; followupEnglish: string; teSpeechText: string; hiSpeechText: string; teFixText: string; hiFixText: string }
export const rupees = (value: number) => `₹${value.toLocaleString('en-IN')}`;
