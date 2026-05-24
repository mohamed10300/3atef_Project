import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(value?: number | null, currency = 'USD'): string {
  if (value === undefined || value === null) return '-'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value)
}

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '-'
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(
    new Date(dateStr)
  )
}

export function formatDiff(diff?: number | null, currency?: string): string {
  if (diff === undefined || diff === null) return '-'
  const sign = diff > 0 ? '+' : ''
  const amount = currency
    ? formatCurrency(Math.abs(diff), currency).replace(/^-/, '')
    : Math.abs(diff).toFixed(2)
  return `${sign}${diff < 0 ? '-' : ''}${amount}`
}
