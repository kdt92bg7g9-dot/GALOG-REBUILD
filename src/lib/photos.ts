// 사진: 이 기기에서 줄이고(긴 쪽 1600px) JPEG 로 다시 만들어 올림 — 이때 위치 · 촬영 정보(EXIF)가 빠짐(위치 저장 안 함 원칙)
import { supabase } from './supabase'

export type Photo = { id: string; family_id: string; path: string; record_id: string | null; post_id: string | null; subject_id: string | null; width: number | null; height: number | null; visibility: string; created_by: string; created_at: string }

async function shrink(file: File): Promise<{ blob: Blob; w: number; h: number }> {
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { throw new Error('photo_decode') }
  const max = 1600
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k)
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const ctx = cv.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.drawImage(bmp, 0, 0, w, h); bmp.close()
  const blob = await new Promise<Blob>((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('encode')), 'image/jpeg', 0.82))
  return { blob, w, h }
}

export async function uploadPhoto(fid: string, file: File, link: { record_id?: string; post_id?: string; subject_id?: string }, visibility = 'family'): Promise<Photo> {
  if (!file.type.startsWith('image/')) throw new Error('사진 파일만 올릴 수 있습니다.')
  const { blob, w, h } = await shrink(file)
  if (blob.size > 5 * 1024 * 1024) throw new Error('사진이 너무 큽니다.')
  const path = `${fid}/${crypto.randomUUID()}.jpg`
  const up = await supabase.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (up.error) throw new Error('photo_upload: ' + up.error.message)
  const { data, error } = await supabase.from('photos').insert({ family_id: fid, path, width: w, height: h, visibility, ...link }).select('*').single()
  if (error) throw new Error('photo_row: ' + error.message)
  return data as Photo
}

// 비공개 사진 주소(1시간 동안만 열림)
const cache = new Map<string, { url: string; exp: number }>()
export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now(), out: Record<string, string> = {}, need: string[] = []
  for (const p of paths) { const c = cache.get(p); if (c && c.exp > now) out[p] = c.url; else need.push(p) }
  if (need.length) {
    const { data } = await supabase.storage.from('photos').createSignedUrls(need, 3600)
    for (const d of data ?? []) if (d.signedUrl && d.path) { out[d.path] = d.signedUrl; cache.set(d.path, { url: d.signedUrl, exp: now + 3300_000 }) }
  }
  return out
}
