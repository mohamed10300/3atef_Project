import type { ExcelRow, ScrapedHotel } from '@/lib/types'

const HOTEL_STOP_WORDS = new Set([
  'hotel',
  'hotels',
  'resort',
  'resorts',
  'inn',
  'suites',
  'suite',
  'apartments',
  'apartment',
  'aparthotel',
  'the',
  'and',
  'by',
  'at',
])

const ROOM_STOP_WORDS = new Set(['room', 'rooms', 'bed', 'beds', 'with', 'and', 'or', 'for'])

export interface NormalizedRoom {
  roomType?: string
  occupancy?: number
  cancellationPolicy?: 'free_cancellation' | 'non_refundable' | 'unknown'
  mealPlan?: 'breakfast_included' | 'room_only' | 'half_board' | 'full_board' | 'unknown'
  taxesAndFees?: 'included' | 'excluded' | 'unknown'
}

export interface HotelMatchResult {
  matched: boolean
  confidence: number
  strategy: 'exact' | 'alias' | 'token' | 'fuzzy' | 'rejected'
  reason: string
}

export function normalizeText(value?: string): string {
  return (value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[!"#$%'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeHotelName(name?: string): string {
  return normalizeText(name)
    .split(' ')
    .filter((word) => word && !HOTEL_STOP_WORDS.has(word))
    .join(' ')
}

function tokenSet(value: string): Set<string> {
  return new Set(
    normalizeHotelName(value)
      .split(' ')
      .filter((word) => word.length > 2)
  )
}

function jaccard(a: Set<string>, b: Set<string>): number {
  const aTokens = Array.from(a)
  const bTokens = Array.from(b)
  const intersection = aTokens.filter((token) => b.has(token)).length
  const union = new Set(aTokens.concat(bTokens)).size
  return union === 0 ? 0 : intersection / union
}

function levenshteinRatio(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1

  const rows = a.length + 1
  const cols = b.length + 1
  const distances = Array.from({ length: rows }, (_, row) => Array<number>(cols).fill(row))

  for (let col = 0; col < cols; col += 1) distances[0][col] = col

  for (let row = 1; row < rows; row += 1) {
    for (let col = 1; col < cols; col += 1) {
      const cost = a[row - 1] === b[col - 1] ? 0 : 1
      distances[row][col] = Math.min(
        distances[row - 1][col] + 1,
        distances[row][col - 1] + 1,
        distances[row - 1][col - 1] + cost
      )
    }
  }

  const maxLength = Math.max(a.length, b.length)
  return 1 - distances[a.length][b.length] / maxLength
}

export function matchHotel(scraped: Pick<ScrapedHotel, 'name' | 'address' | 'propertyType' | 'starRating'>, row: ExcelRow): HotelMatchResult {
  const scrapedName = normalizeHotelName(scraped.name)
  const targetName = normalizeHotelName(row.hotelName)

  if (!scrapedName || !targetName) {
    return { matched: false, confidence: 0, strategy: 'rejected', reason: 'missing_name' }
  }

  if (scrapedName === targetName) {
    return { matched: true, confidence: 1, strategy: 'exact', reason: 'normalized_names_equal' }
  }

  const scrapedTokens = tokenSet(scraped.name)
  const targetTokens = tokenSet(row.hotelName)
  const overlap = jaccard(scrapedTokens, targetTokens)
  const smallerTokenCount = Math.min(scrapedTokens.size, targetTokens.size)
  const sharedTokens = Array.from(scrapedTokens).filter((token) => targetTokens.has(token))

  if (smallerTokenCount >= 2 && sharedTokens.length === smallerTokenCount && overlap >= 0.75) {
    return { matched: true, confidence: overlap, strategy: 'alias', reason: 'all_key_tokens_overlap' }
  }

  if (sharedTokens.length >= 2 && overlap >= 0.67) {
    return { matched: true, confidence: overlap, strategy: 'token', reason: 'strong_token_overlap' }
  }

  const fuzzyScore = levenshteinRatio(scrapedName, targetName)
  if (fuzzyScore >= 0.9 && sharedTokens.length >= 1) {
    return { matched: true, confidence: fuzzyScore, strategy: 'fuzzy', reason: 'high_name_similarity' }
  }

  return {
    matched: false,
    confidence: Math.max(overlap, fuzzyScore),
    strategy: 'rejected',
    reason: 'insufficient_name_confidence',
  }
}

export function normalizeRoomDetails(raw?: string): NormalizedRoom {
  const text = normalizeText(raw)
  const words = text.split(' ').filter((word) => word && !ROOM_STOP_WORDS.has(word))
  const occupancyMatch = text.match(/(\d+)\s*(adult|adults|guest|guests|person|people)/)

  let cancellationPolicy: NormalizedRoom['cancellationPolicy'] = 'unknown'
  if (text.includes('non refundable') || text.includes('no refund')) cancellationPolicy = 'non_refundable'
  if (text.includes('free cancellation')) cancellationPolicy = 'free_cancellation'

  let mealPlan: NormalizedRoom['mealPlan'] = 'unknown'
  if (text.includes('breakfast included') || text.includes('includes breakfast')) mealPlan = 'breakfast_included'
  else if (text.includes('half board')) mealPlan = 'half_board'
  else if (text.includes('full board')) mealPlan = 'full_board'
  else if (text.includes('room only') || text.includes('no meal')) mealPlan = 'room_only'

  let taxesAndFees: NormalizedRoom['taxesAndFees'] = 'unknown'
  if (text.includes('taxes included') || text.includes('includes taxes')) taxesAndFees = 'included'
  if (text.includes('taxes excluded') || text.includes('excludes taxes')) taxesAndFees = 'excluded'

  return {
    roomType: words.join(' ') || undefined,
    occupancy: occupancyMatch ? Number(occupancyMatch[1]) : undefined,
    cancellationPolicy,
    mealPlan,
    taxesAndFees,
  }
}

export function roomConditionsMatch(a?: NormalizedRoom, b?: NormalizedRoom): boolean {
  if (!a || !b) return true

  const comparableKeys: Array<keyof NormalizedRoom> = [
    'occupancy',
    'cancellationPolicy',
    'mealPlan',
    'taxesAndFees',
  ]

  return comparableKeys.every((key) => {
    const left = a[key]
    const right = b[key]
    return left === undefined || right === undefined || left === 'unknown' || right === 'unknown' || left === right
  })
}

export function dedupeHotels(hotels: ScrapedHotel[]): ScrapedHotel[] {
  const bestByKey = new Map<string, ScrapedHotel>()

  for (const hotel of hotels) {
    const key = [
      normalizeHotelName(hotel.name),
      normalizeText(hotel.address).slice(0, 80),
      hotel.starRating ?? '',
      normalizeText(hotel.propertyType),
    ].join('|')

    const existing = bestByKey.get(key)
    if (!existing || hotel.price < existing.price) {
      bestByKey.set(key, hotel)
    }
  }

  return Array.from(bestByKey.values())
}
