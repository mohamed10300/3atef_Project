const COUNTRY_CURRENCY_OVERRIDES: Record<string, string> = {
  egypt: 'EGP',
  'united states': 'USD',
  usa: 'USD',
  us: 'USD',
  america: 'USD',
  'united kingdom': 'GBP',
  uk: 'GBP',
  england: 'GBP',
  scotland: 'GBP',
  wales: 'GBP',
  china: 'CNY',
  japan: 'JPY',
}

const EUR_COUNTRIES = new Set([
  'austria',
  'belgium',
  'croatia',
  'cyprus',
  'estonia',
  'finland',
  'france',
  'germany',
  'greece',
  'ireland',
  'italy',
  'latvia',
  'lithuania',
  'luxembourg',
  'malta',
  'netherlands',
  'portugal',
  'slovakia',
  'slovenia',
  'spain',
])

export function getLocalCurrency(country?: string): string {
  const normalized = (country ?? '').trim().toLowerCase()
  if (!normalized) return 'USD'
  if (COUNTRY_CURRENCY_OVERRIDES[normalized]) return COUNTRY_CURRENCY_OVERRIDES[normalized]
  if (normalized.includes('united states')) return 'USD'
  if (normalized.includes('united kingdom')) return 'GBP'
  if (EUR_COUNTRIES.has(normalized) || normalized.includes('europe')) return 'EUR'
  return 'USD'
}
