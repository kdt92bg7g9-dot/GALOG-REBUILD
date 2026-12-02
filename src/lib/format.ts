// 화면에 보이는 말 · 숫자 모양을 한곳에서 정합니다.

const TZ = 'Asia/Seoul'

export const KIND_LABEL: Record<string, string> = {
  walk: '산책', meal: '식사', snack: '간식', water: '물', poop: '대변', pee: '소변', med: '투약',
  behavior: '행동', sign: '특이사항', groom: '미용', visit: '병원', vax: '접종', train: '훈련',
  scan: '성분 확인', weight: '몸무게', activity: '활동', memo: '메모',
}

// 종류 동그라미 색(글자는 종류 이름 첫 글자) — 이모지는 쓰지 않음(말투 지침)
export const KIND_TONE: Record<string, string> = {
  walk: 'green', activity: 'green', train: 'green',
  meal: 'warm', snack: 'warm', water: 'blue',
  poop: 'sand', pee: 'sand', groom: 'purple',
  med: 'red', visit: 'red', vax: 'red', sign: 'red',
  behavior: 'purple', scan: 'blue', weight: 'blue', memo: 'gray',
}

const GROOM: Record<string, string> = { bath: '목욕', brush: '빗질', cut: '미용' }

export const OCCASION: Record<string, string> = {
  wedding: '결혼', funeral: '장례', first_birthday: '돌 · 출산', birthday: '생일', other: '기타',
}

export function won(n: number): string {
  return n.toLocaleString('ko-KR') + '원'
}

export function dayKey(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}

export function dayLabel(iso: string): string {
  const d = new Date(iso)
  const today = dayKey(new Date().toISOString())
  const yest = dayKey(new Date(Date.now() - 86400000).toISOString())
  const k = dayKey(iso)
  const base = new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, month: 'long', day: 'numeric', weekday: 'short' }).format(d)
  if (k === today) return '오늘 · ' + base
  if (k === yest) return '어제 · ' + base
  return base
}

export function timeLabel(iso: string): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
}

export function dateShort(iso: string): string {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(iso))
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

// 이번 달 첫날 · 다음 달 첫날 (한국 시간 기준)
export function monthRange(y: number, m: number): { from: string; to: string; label: string } {
  const pad = (n: number) => String(n).padStart(2, '0')
  const ny = m === 12 ? y + 1 : y
  const nm = m === 12 ? 1 : m + 1
  return { from: `${y}-${pad(m)}-01T00:00:00+09:00`, to: `${ny}-${pad(nm)}-01T00:00:00+09:00`, label: `${y}년 ${m}월` }
}

export function thisMonth(): { y: number; m: number } {
  const [y, m] = dayKey(new Date().toISOString()).split('-').map(Number)
  return { y, m }
}

type Rec = { kind: string; value_num: number | null; value_unit: string | null; value_text: string | null; meta: Record<string, unknown> | null; at: string; ended_at: string | null }

const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '')
const n = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null)

function num(v: number | null, unit: string | null): string {
  if (v == null) return ''
  const u = unit === 'min' ? '분' : unit === 'KRW' ? '원' : unit ?? ''
  return (unit === 'KRW' ? v.toLocaleString('ko-KR') : String(Math.round(v * 100) / 100)) + u
}

// 기록 한 줄 요약: 종류마다 가장 중요한 값 한두 개만
export function recordSummary(r: Rec): string {
  const m = r.meta ?? {}
  const parts: string[] = []
  switch (r.kind) {
    case 'walk': {
      parts.push(num(r.value_num, r.value_unit))
      const km = n(m.distanceKm)
      if (km) parts.push(km + 'km')
      break
    }
    case 'meal': case 'snack':
      parts.push(s(m.name) || s(m.brand)); parts.push(num(r.value_num, r.value_unit)); break
    case 'behavior': case 'sign':
      parts.push(s(m.kind)); parts.push(s(m.level)); break
    case 'groom':
      parts.push(GROOM[s(m.kind)] || s(m.kind) || s(m.title)); parts.push(num(r.value_num, r.value_unit)); break
    case 'visit':
      parts.push(s(m.reason) || s(m.hospital)); parts.push(num(r.value_num, r.value_unit)); break
    case 'vax':
      parts.push(s(m.name)); break
    case 'train':
      parts.push(s(m.skillName) || s(m.skill)); parts.push(num(r.value_num, r.value_unit)); break
    case 'scan':
      parts.push(s(m.title)); break
    case 'activity':
      parts.push(s(m.title) || s(m.type)); parts.push(num(r.value_num, r.value_unit)); break
    case 'med':
      parts.push(s(m.st) === 'given' ? '먹임' : ''); break
    case 'poop': case 'pee':
      parts.push(s(m.status) || s(m.color)); break
    case 'memo':
      parts.push((r.value_text ?? '').split('\n')[0]); break
    default:
      parts.push(num(r.value_num, r.value_unit))
  }
  const out = parts.filter(Boolean).join(' · ')
  return out
}
