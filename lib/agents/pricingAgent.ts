import type { ExcelRow, ScrapedHotel, Hotel } from '@/lib/types'
import { dedupeHotels, matchHotel, normalizeRoomDetails, roomConditionsMatch } from '@/lib/hotelMatching'

interface PricingInput {
  eventId: string
  scrapedHotels: ScrapedHotel[]
  excelRows: ExcelRow[]
  enableProviderComparison?: boolean
}

const PROVIDER_SAVINGS_THRESHOLD = 40

export function enrichExcelRowsWithScrapedPrices(
  excelRows: ExcelRow[],
  scrapedHotels: ScrapedHotel[]
): ExcelRow[] {
  const normalizedHotels = dedupeHotels(scrapedHotels)

  return excelRows.map((row) => {
    const rowRoom = normalizeRoomDetails(row.roomType)
    const match = normalizedHotels
      .map((hotel) => ({
        hotel,
        match: matchHotel(hotel, row),
        roomMatches: roomConditionsMatch(hotel.normalizedRoom ?? normalizeRoomDetails(hotel.roomType), rowRoom),
      }))
      .filter((candidate) => candidate.match.matched && candidate.roomMatches)
      .sort((a, b) => b.match.confidence - a.match.confidence)[0]?.hotel

    if (!match) return row

    return {
      ...row,
      competitorPrice: match.price,
      roomType: match.roomType ?? row.roomType,
      address: row.address ?? match.address,
      bookingUrl: match.bookingUrl,
      bookingPolicy: match.rawPolicy ?? match.refundPolicy,
      currency: match.currency,
    }
  })
}

export function runPricingAgent(input: PricingInput): Omit<Hotel, 'id' | 'collected_at'>[] {
  const { eventId, excelRows } = input
  const scrapedHotels = dedupeHotels(input.scrapedHotels)
  const enableProviderComparison = input.enableProviderComparison === true
  const results: Omit<Hotel, 'id' | 'collected_at'>[] = []

  for (const scraped of scrapedHotels) {
    const excelMatch = excelRows
      .map((row) => ({
        row,
        match: matchHotel(scraped, row),
        roomMatches: roomConditionsMatch(
          scraped.normalizedRoom ?? normalizeRoomDetails(scraped.roomType),
          normalizeRoomDetails(row.roomType)
        ),
      }))
      .filter((candidate) => candidate.match.matched && candidate.roomMatches)
      .sort((a, b) => b.match.confidence - a.match.confidence)[0]?.row

    const marketPrice = scraped.price
    const vendorPrice = excelMatch?.vendorPrice ?? undefined
    const providerPrice = enableProviderComparison ? excelMatch?.competitorPrice : undefined
    const providerDiff =
      enableProviderComparison && marketPrice !== undefined && providerPrice !== undefined
        ? parseFloat((providerPrice - marketPrice).toFixed(2))
        : undefined
    const providerIsCheaperByRequiredAmount =
      providerDiff !== undefined && providerDiff <= -PROVIDER_SAVINGS_THRESHOLD

    results.push({
      event_id: eventId,
      name: scraped.name,
      address: scraped.address ?? excelMatch?.address,
      distance_from_venue_km: scraped.distanceKm,
      rating: scraped.rating,
      room_type: scraped.roomType ?? excelMatch?.roomType,
      market_price: marketPrice,
      vendor_price: vendorPrice,
      competitor_price: providerPrice,
      price_difference: enableProviderComparison ? providerDiff : undefined,
      is_cheaper_than_vendor: enableProviderComparison ? providerIsCheaperByRequiredAmount : false,
      refund_policy: scraped.refundPolicy,
      cancellation_penalty: scraped.cancellationPenalty,
      no_show_policy: scraped.noShowPolicy,
      availability: true,
      booking_url: scraped.bookingUrl,
    })
  }

  // Add excel-only rows that weren't in scraped results (vendor-only data)
  for (const row of excelRows) {
    const alreadyIncluded = results.some((r) => matchHotel({ name: r.name, address: r.address }, row).matched)
    if (!alreadyIncluded) {
      results.push({
        event_id: eventId,
        name: row.hotelName,
        address: row.address,
        distance_from_venue_km: undefined,
        rating: undefined,
        room_type: row.roomType,
        market_price: undefined,
        vendor_price: row.vendorPrice,
        competitor_price: enableProviderComparison ? row.competitorPrice : undefined,
        price_difference: undefined,
        is_cheaper_than_vendor: false,
        refund_policy: row.bookingPolicy,
        cancellation_penalty: row.bookingPolicy ? 'Charge 100% of the booking amount.' : undefined,
        no_show_policy: row.bookingPolicy ? 'Hotel will invoice the total amount of this booking in case of no show.' : undefined,
        availability: true,
        booking_url: undefined,
      })
    }
  }

  return results
}
