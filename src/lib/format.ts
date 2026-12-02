// 화면에 보이는 말 · 숫자 모양 · 기록 종류를 한곳에서 정합니다.
import type { IconName } from '../ui/Icon'

const TZ = 'Asia/Seoul'

/* ── 기록 종류 ─────────────────────────────────── */
export type KindDef = {
  label: string
  icon: IconName
  unit?: string            // 저장 단위(value_unit)
  unitLabel?: string       // 화면에 붙는 말
  quick?: number[]         // 빠른 숫자 고르기
  step?: string            // 숫자 칸 소수 단위
}

export const KINDS: Record<string, KindDef> = {
  walk: { label: '산책', icon: 'walk', unit: 'min', unitLabel: '분', quick: [10, 20, 30, 40, 60] },
  meal: { label: '식사', icon: 'meal', unit: 'g', unitLabel: 'g', quick: [30, 50, 80, 100] },
  snack: { label: '간식', icon: 'snack' },
  water: { label: '물', icon: 'water', unit: 'ml', unitLabel: 'ml', quick: [50, 100, 200] },
  med: { label: '투약', icon: 'med' },
  poop: { label: '대변', icon: 'poop' },
  pee: { label: '소변', icon: 'pee' },
  weight: { label: '몸무게', icon: 'weight', unit: 'kg', unitLabel: 'kg', step: '0.01' },
  height: { label: '키', icon: 'ruler', unit: 'cm', unitLabel: 'cm', step: '0.1' },
  temp: { label: '체온', icon: 'temp', unit: 'C', unitLabel: '℃', step: '0.1', quick: [36.5, 37, 37.5, 38] },
  sleep: { label: '수면', icon: 'moon', unit: 'min', unitLabel: '분', quick: [30, 60, 90, 120] },
  diaper: { label: '기저귀', icon: 'diaper' },
  visit: { label: '병원', icon: 'visit', unit: 'KRW', unitLabel: '원' },
  vax: { label: '접종', icon: 'visit' },
  groom: { label: '미용', icon: 'groom', unit: 'KRW', unitLabel: '원' },
  behavior: { label: '행동', icon: 'paw' },
  sign: { label: '특이사항', icon: 'sign' },
  train: { label: '훈련', icon: 'paw', unit: 'min', unitLabel: '분' },
  scan: { label: '성분 확인', icon: 'memo' },
  activity: { label: '활동', icon: 'walk', unit: 'min', unitLabel: '분' },
  memo: { label: '메모', icon: 'memo' },
}

// 돌봄 대상 종류마다 「바로 기록」에 나오는 순서
export const KINDS_FOR: Record<string, string[]> = {
  pet: ['walk', 'meal', 'snack', 'water', 'med', 'poop', 'pee', 'weight', 'visit', 'groom', 'memo'],
  child: ['meal', 'sleep', 'diaper', 'temp', 'med', 'weight', 'height', 'visit', 'memo'],
  parent: ['meal', 'med', 'temp', 'visit', 'memo'],
  none: ['memo'],
}

export const kindLabel = (k: string) => KINDS[k]?.label ?? k
export const kindIcon = (k: string): IconName => KINDS[k]?.icon ?? 'memo'

/* ── 사람 · 돌봄 대상 색 (시안: 아이 초록 · 반려동물 주황 · 어른 보라 · 파랑) ── */
export type Tone = { bg: string; fg: string; ring: string }
export const TONES: Record<string, Tone> = {
  green: { bg: '#E6F0EC', fg: '#1F4F42', ring: '#2F6F5E' },
  orange: { bg: '#FBEFE6', fg: '#8A4A1E', ring: '#E07A3F' },
  purple: { bg: '#EEEAF4', fg: '#4E3A6E', ring: '#8C7AAE' },
  blue: { bg: '#E3ECF5', fg: '#2A4A6E', ring: '#5B7FA6' },
}
const ORDER: Record<string, string[]> = { child: ['green', 'blue'], pet: ['orange', 'green'], parent: ['purple', 'blue'] }
export function subjectTone(kind: string, index: number): Tone {
  const o = ORDER[kind] ?? ['blue']
  return TONES[o[index % o.length]]
}
// 같은 종류(아이 · 반려동물) 안에서의 순서로 색을 정함 — 첫 반려동물은 늘 주황, 첫 아이는 늘 초록
export function toneOf(subjects: { id: string; kind: string }[], id: string | null | undefined): Tone {
  const s = subjects.find(x => x.id === id)
  if (!s) return { bg: '#F1EEE8', fg: '#5B616B', ring: '#C9C3B8' }
  return subjectTone(s.kind, subjects.filter(x => x.kind === s.kind).findIndex(x => x.id === s.id))
}
export const SUBJECT_KIND: Record<string, string> = { child: '아이', pet: '반려동물', parent: '부모님' }

export const OCCASION: Record<string, string> = {
  wedding: '결혼', funeral: '장례', first_birthday: '돌 · 출산', birthday: '생일', other: '기타',
}

export const VIS_LABEL: Record<string, string> = { family: '가족 모두', guardians: '관리자만', private: '나만' }

/* ── 숫자 · 날짜 ───────────────────────────────── */
export function won(n: number): string { return Math.round(n).toLocaleString('ko-KR') + '원' }

export function dayKey(d: Date | string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d))
}
export function todayKey(): string { return dayKey(new Date()) }
export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}
// 한국 시간 하루의 시작 · 끝(ISO)
export function dayStart(key: string): string { return key + 'T00:00:00+09:00' }
export function dayEnd(key: string): string { return addDays(key, 1) + 'T00:00:00+09:00' }

export function weekdayOf(key: string): number { // 0=월 … 6=일
  const [y, m, d] = key.split('-').map(Number)
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
}
export const WD = ['월', '화', '수', '목', '금', '토', '일']

export function fmtDate(iso: string, opt: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, ...opt }).format(new Date(iso))
}
export const timeLabel = (iso: string) => fmtDate(iso, { hour: 'numeric', minute: '2-digit' })
export const hhmm = (iso: string) => fmtDate(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const dateShort = (iso: string) => fmtDate(iso, { month: 'long', day: 'numeric' })
export const dateFull = (iso: string) => fmtDate(iso, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })

export function dayLabel(key: string): string {
  const t = todayKey()
  const base = fmtDate(dayStart(key), { month: 'long', day: 'numeric', weekday: 'short' })
  if (key === t) return '오늘 · ' + base
  if (key === addDays(t, -1)) return '어제 · ' + base
  if (key === addDays(t, 1)) return '내일 · ' + base
  return base
}

export function ago(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return '방금'
  if (m < 60) return m + '분 전'
  const h = Math.round(m / 60)
  if (h < 24) return h + '시간 전'
  const d = Math.round(h / 24)
  if (d < 31) return d + '일 전'
  return dateShort(iso)
}

export function daysBetween(a: string, b: string): number {
  const [x, y] = [a, b].map(k => { const [yy, mm, dd] = k.split('-').map(Number); return Date.UTC(yy, mm - 1, dd) })
  return Math.round((y - x) / 86400000)
}
export function dday(key: string): string {
  const n = daysBetween(todayKey(), key)
  return n === 0 ? '오늘' : n > 0 ? 'D-' + n : 'D+' + -n
}

export function ageText(birth: string | null): string {
  if (!birth) return ''
  const [y, m, d] = birth.split('-').map(Number)
  const [ty, tm, td] = todayKey().split('-').map(Number)
  const months = (ty - y) * 12 + (tm - m) - (td < d ? 1 : 0)
  if (months < 0) return ''
  if (months < 24) return months + '개월'
  return Math.floor(months / 12) + '살'
}

export function monthRange(y: number, m: number) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1
  return { from: `${y}-${pad(m)}-01T00:00:00+09:00`, to: `${ny}-${pad(nm)}-01T00:00:00+09:00`, label: `${y}년 ${m}월`, days: new Date(Date.UTC(y, m, 0)).getUTCDate(), first: `${y}-${pad(m)}-01` }
}
export function thisMonth() { const [y, m] = todayKey().split('-').map(Number); return { y, m } }

// datetime-local 칸 값 ↔ ISO(한국 시간)
export function toLocalInput(iso: string): string { return dayKey(iso) + 'T' + hhmm(iso) }
export function fromLocalInput(v: string): string { return new Date(v + ':00+09:00').toISOString() }

/* ── 기록 한 줄 요약 ───────────────────────────── */
export type RecLike = { kind: string; value_num: number | null; value_unit: string | null; value_text: string | null; meta: Record<string, unknown> | null }
const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '')
const n = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null)
const GROOM: Record<string, string> = { bath: '목욕', brush: '빗질', cut: '미용' }

export function valueText(r: RecLike): string {
  if (r.value_num == null) return ''
  const v = Number(r.value_num)
  switch (r.value_unit) {
    case 'min': return v >= 60 ? `${Math.floor(v / 60)}시간${v % 60 ? ' ' + Math.round(v % 60) + '분' : ''}` : Math.round(v) + '분'
    case 'KRW': return won(v)
    case 'C': return v + '℃'
    default: return (Math.round(v * 100) / 100) + (r.value_unit ?? '')
  }
}

export function recordSummary(r: RecLike): string {
  const m = r.meta ?? {}
  const parts: string[] = []
  switch (r.kind) {
    case 'walk': { const km = n(m.distanceKm); if (km) parts.push(km + 'km'); break }
    case 'meal': case 'snack': parts.push(s(m.name) || s(m.brand)); break
    case 'behavior': case 'sign': parts.push(s(m.kind)); parts.push(s(m.level)); break
    case 'groom': parts.push(GROOM[s(m.kind)] || s(m.kind) || s(m.title)); break
    case 'visit': parts.push(s(m.reason) || s(m.hospital)); break
    case 'vax': parts.push(s(m.name)); break
    case 'train': parts.push(s(m.skillName) || s(m.skill)); break
    case 'scan': case 'activity': parts.push(s(m.title)); break
    case 'poop': case 'pee': parts.push(s(m.status) || s(m.color)); break
  }
  return parts.filter(Boolean).join(' · ')
}
