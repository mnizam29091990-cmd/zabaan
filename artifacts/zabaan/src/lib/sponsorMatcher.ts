import type { SavedDeal, Trade } from '@/types/deal';

export type ReceiptTier = 'Free' | 'Pro';
export type TradeCategory = 'painting' | 'home_repair' | 'transport' | 'events_services' | 'general';
export type SponsorOffer = Readonly<{ text: string }>;

const offers: Record<TradeCategory, SponsorOffer> = {
  painting: { text: 'Asian Paints Partner · Up to 8% off verified material bills' },
  home_repair: { text: 'Hardware & Spares Partner · 5% UPI cashback on fittings' },
  transport: { text: 'Trip Protect & Fuel Partner · Micro-cover + fuel cashback' },
  events_services: { text: 'Merchant Supply Partner · Instant GST bill & supply discount' },
  general: { text: 'Zabaan Verified Partner · Zero-fee UPI & micro-insurance offer' },
};

const categories: Record<Trade, TradeCategory> = {
  Painting: 'painting', Plumbing: 'home_repair', Electrical: 'home_repair',
  Carpentry: 'home_repair', 'AC Repair': 'home_repair', 'Civil Work': 'home_repair',
  'Auto / Cab': 'transport', Delivery: 'transport', Catering: 'events_services',
  'Events & Services': 'events_services', Tailoring: 'events_services', 'Domestic Help': 'events_services', Other: 'general',
};

export function sponsorOffer(category?: unknown): SponsorOffer {
  return typeof category === 'string' && Object.hasOwn(offers, category)
    ? offers[category as TradeCategory] : offers.general;
}

export function receiptFooter(deal: Pick<SavedDeal, 'terms' | 'tradeInferred'>, tier: ReceiptTier) {
  if (tier === 'Pro') return { label: null, text: 'Zabaan Pro · Ad-Free Verified Receipt' };
  const trade = deal.terms.trade;
  const category = !deal.tradeInferred && typeof trade === 'string' && Object.hasOwn(categories, trade)
    ? categories[trade] : 'general';
  return { label: 'SPONSORED · FREE TIER', text: sponsorOffer(category).text };
}
