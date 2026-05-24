import type { Hotel, ApprovalResult } from '@/lib/types'

const PROVIDER_PRICE_THRESHOLD = -40.0
const MIN_QUALIFYING_HOTELS = 3

export function runApprovalEngine(hotels: Hotel[]): ApprovalResult {
  const comparableHotels = hotels.filter(
    (h) => h.price_difference !== undefined && h.price_difference !== null
  )

  if (comparableHotels.length === 0) {
    return {
      decision: 'rejected',
      hotelsQualified: 0,
      hotelsData: [],
      minPriceDifference: 0,
      ruleTriggered: 'booking_com_only_no_provider_validation',
    }
  }

  const qualified = hotels.filter(
    (h) =>
      h.price_difference !== undefined &&
      h.price_difference !== null &&
      h.price_difference <= PROVIDER_PRICE_THRESHOLD
  )

  const minDiff =
    qualified.length > 0
      ? Math.min(...qualified.map((h) => h.price_difference!))
      : 0

  const approved = qualified.length >= MIN_QUALIFYING_HOTELS

  return {
    decision: approved ? 'approved' : 'rejected',
    hotelsQualified: qualified.length,
    hotelsData: qualified,
    minPriceDifference: minDiff,
    ruleTriggered: approved ? 'provider_40_local_currency_rule' : 'insufficient_provider_savings',
  }
}
