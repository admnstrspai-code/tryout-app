// ============================================================
// lib/shuffle.ts
// Utilitas shuffle pilihan jawaban per siswa.
// Label A/B/C/D yang disimpan di database tetap LABEL ASLI.
// ============================================================

export type OptionOrder = string[]

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Generate urutan acak untuk setiap soal.
 * Dipanggil SEKALI saat sesi ujian dimulai.
 */
export function generateOptionOrders(
  questions: { id: string }[]
): Record<string, OptionOrder> {
  const orders: Record<string, OptionOrder> = {}
  for (const q of questions) {
    orders[q.id] = shuffle(['A', 'B', 'C', 'D'])
  }
  return orders
}

/**
 * Konversi label yang DITAMPILKAN ke label ASLI.
 * Contoh: display "B" + order ["B","A","D","C"] → original "A"
 */
export function displayToOriginal(display: string, order: OptionOrder): string {
  const idx = display.charCodeAt(0) - 65
  return order[idx] ?? display
}

/**
 * Konversi label ASLI ke label yang DITAMPILKAN.
 * Contoh: original "A" + order ["B","A","D","C"] → display "B"
 */
export function originalToDisplay(original: string, order: OptionOrder): string {
  const idx = order.indexOf(original)
  return idx >= 0 ? String.fromCharCode(65 + idx) : original
}

/**
 * Ambil teks opsi berdasarkan label TAMPILAN.
 */
export function getDisplayOptionText(
  q: Record<string, any>,
  displayLabel: string,
  order: OptionOrder
): string {
  const original = displayToOriginal(displayLabel, order)
  return q[`option_${original.toLowerCase()}`] ?? ''
}

/**
 * Urutan default (A, B, C, D) — fallback kalau session lama belum punya option_orders.
 */
export const DEFAULT_ORDER: OptionOrder = ['A', 'B', 'C', 'D']