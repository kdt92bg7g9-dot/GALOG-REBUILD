// 서버 읽기 · 쓰기를 한곳에. 무엇을 볼 수 있고 고칠 수 있는지는 서버 규칙(RLS)이 정하고,
// 화면은 그 결과를 그대로 보여 줍니다. 저장할 때마다 요청 번호(client_req_id)를 붙여 두 번 저장되지 않게 합니다.
import { createContext, useContext } from 'react'
import { supabase } from './supabase'

export type Family = { id: string; name: string }
export type Member = { user_id: string; role: string; relation: string | null; name: string }
export type Subject = { id: string; kind: string; name: string; species: string | null; birth: string | null; sex: string | null; created_by: string }
export type Rec = { id: string; family_id: string; subject_id: string | null; kind: string; at: string; ended_at: string | null; value_num: number | null; value_unit: string | null; value_text: string | null; meta: Record<string, unknown> | null; visibility: string; created_by: string; created_at: string }
export type Money = { id: string; kind: string; amount: number; memo: string | null; at: string; counterpart: string | null; occasion: string | null; category_id: string | null; visibility: string; created_by: string }
export type Cat = { id: string; name: string; kind: string; color: string | null }
export type Ev = { id: string; title: string; memo: string | null; starts_at: string; ends_at: string | null; all_day: boolean; subject_id: string | null; visibility: string; created_by: string }
export type Task = { id: string; kind?: string; repeat_rule?: string | null; title: string; memo: string | null; due_at: string | null; done_at: string | null; done_by: string | null; event_id: string | null; anchor: string | null; offset_minutes: number | null; visibility: string; created_by: string; assignees?: string[] }

export type AddPreset = { tab?: 'care' | 'plan' | 'todo' | 'money' | 'post' | 'anniv'; subjectId?: string; kind?: string; num?: string; at?: string }

export type Ctx = {
  uid: string
  myName: string
  families: Family[]
  fam: Family
  role: string
  members: Member[]
  subjects: Subject[]
  ver: number
  refresh: () => void
  reloadFamily: () => void
  switchFamily: (id: string) => void
  toast: (msg: string) => void
  openAdd: (p?: AddPreset) => void
  openRecord: (r: Rec) => void
  go: (path: string) => void
  startWalk: (subjectId: string) => void
}
export const FamCtx = createContext<Ctx | null>(null)
export function useFam(): Ctx {
  const c = useContext(FamCtx)
  if (!c) throw new Error('FamCtx missing')
  return c
}

export const canWrite = (role: string) => role === 'admin' || role === 'co_admin' || role === 'member'
export const canEdit = (c: Ctx, createdBy: string) => canWrite(c.role) && (createdBy === c.uid || c.role === 'admin')

const req = () => crypto.randomUUID()

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

/* ── 기록 ─────────────────────────────────────── */
export async function addRecord(fid: string, v: { subject_id: string | null; kind: string; at: string; ended_at?: string | null; value_num: number | null; value_unit: string | null; value_text: string | null; visibility: string; meta?: Record<string, unknown> }) {
  return must(await supabase.from('records').insert({ family_id: fid, ...v, meta: v.meta ?? {}, client_req_id: req() }).select('*').single()) as Rec
}
export async function updateRecord(id: string, v: Partial<Pick<Rec, 'at' | 'value_num' | 'value_unit' | 'value_text' | 'visibility' | 'subject_id' | 'kind'>>) {
  must(await supabase.from('records').update(v).eq('id', id).select('id').single())
}
export async function trashRecord(id: string) {
  must(await supabase.from('records').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id').single())
}

/* ── 돌봄 대상 ───────────────────────────────── */
export async function addSubject(fid: string, uid: string, v: { kind: string; name: string; birth: string | null; species?: string | null; sex?: string | null }) {
  return must(await supabase.from('care_subjects').insert({ family_id: fid, created_by: uid, ...v }).select('*').single()) as Subject
}
export async function updateSubject(id: string, v: Partial<Pick<Subject, 'name' | 'birth' | 'species' | 'sex'>>) {
  must(await supabase.from('care_subjects').update(v).eq('id', id).select('id').single())
}

/* ── 일정 · 할 일 ────────────────────────────── */
export async function addEvent(fid: string, v: { title: string; starts_at: string; all_day: boolean; subject_id: string | null; memo: string | null; visibility: string }) {
  return must(await supabase.from('events').insert({ family_id: fid, ...v, client_req_id: req() }).select('*').single()) as Ev
}
export async function addTask(fid: string, v: { title: string; due_at: string | null; event_id?: string | null; anchor?: string | null; offset_minutes?: number | null; visibility: string; memo?: string | null }, assignees: string[] = []) {
  const t = must(await supabase.from('tasks').insert({ family_id: fid, kind: 'once', ...v, client_req_id: req() }).select('*').single()) as Task
  if (assignees.length) must(await supabase.from('task_assignments').insert(assignees.map(u => ({ task_id: t.id, family_id: fid, user_id: u }))).select('task_id'))
  return t
}
export async function setTaskDone(id: string, done: boolean) {
  const { error } = await supabase.rpc('set_task_done', { p_task: id, p_done: done })
  if (error) throw new Error(error.message)
}
export async function trashEvent(id: string) {
  must(await supabase.from('events').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id').single())
}
export async function trashTask(id: string) {
  must(await supabase.from('tasks').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id').single())
}

/* ── 가계부 ──────────────────────────────────── */
export async function addCategory(fid: string, uid: string, kind: string, name: string, color: string | null) {
  return must(await supabase.from('money_categories').insert({ family_id: fid, created_by: uid, kind, name, color }).select('*').single()) as Cat
}
export async function addMoney(fid: string, v: { kind: string; amount: number; category_id: string | null; memo: string | null; at: string; counterpart?: string | null; occasion?: string | null; visibility: string }) {
  return must(await supabase.from('money_entries').insert({ family_id: fid, ...v, client_req_id: req() }).select('*').single()) as Money
}
export async function updateMoney(id: string, v: Partial<Pick<Money, 'amount' | 'memo' | 'category_id' | 'at' | 'visibility' | 'counterpart' | 'occasion'>>) {
  must(await supabase.from('money_entries').update(v).eq('id', id).select('id').single())
}
export async function trashMoney(id: string) {
  must(await supabase.from('money_entries').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id').single())
}

/* ── 가족 · 계정 ─────────────────────────────── */
export async function createFamily(name: string) {
  const { data, error } = await supabase.rpc('create_family', { p_name: name, p_req: req() })
  if (error) throw new Error(error.message)
  return data as string
}
export async function createInvite(fid: string, role: string) {
  const { data, error } = await supabase.rpc('create_invite', { p_family: fid, p_role: role })
  if (error) throw new Error(error.message)
  return data as string
}
export async function acceptInvite(token: string) {
  const { data, error } = await supabase.rpc('accept_invite', { p_token: token })
  if (error) throw new Error(error.message)
  return data as string
}
export async function updateMyName(uid: string, name: string) {
  must(await supabase.from('profiles').update({ display_name: name }).eq('id', uid).select('id').single())
}
export async function setLastFamily(uid: string, fid: string) {
  await supabase.from('profiles').update({ last_family_id: fid }).eq('id', uid)
}

// 서버 오류를 쉬운 말로
export function errText(e: unknown): string {
  const m = String((e as Error)?.message ?? e).toLowerCase()
  if (m.includes('family_limit')) return '가족 공간은 한 사람당 2개까지입니다.'
  if (m.includes('invite_used')) return '이미 사용된 초대 링크입니다.'
  if (m.includes('invite_invalid')) return '만료되었거나 취소된 초대 링크입니다.'
  if (m.includes('not_allowed') || m.includes('row-level security') || m.includes('permission')) return '이 작업을 할 권한이 없습니다.'
  if (m.startsWith('photo_decode')) return '이 사진은 열 수 없습니다. 다른 사진을 골라 주시길 바랍니다.'
  if (m.startsWith('photo_upload')) return '사진을 올리지 못했습니다. (파일 저장)'
  if (m.startsWith('photo_row')) return '사진을 올리지 못했습니다. (사진 정보)'
  if (m.includes('duplicate')) return '이미 있는 이름입니다.'
  if (m.includes('fetch') || m.includes('network')) return '연결이 끊겼습니다. 다시 시도하시길 바랍니다.'
  return '저장하지 못했습니다. 다시 시도하시길 바랍니다.'
}

/* ── 정기 할 일 ──────────────────────────────── */
export type Repeat = 'daily' | string // 'daily' | 'weekly:1,3,5' (1=월)
export function repeatsOn(rule: string | null, dayKeyStr: string, weekday0: number): boolean {
  if (!rule) return false
  if (rule === 'daily') return true
  const m = /^weekly:([1-7,]+)$/.exec(rule)
  return !!m && m[1].split(',').map(Number).includes(weekday0 + 1) && !!dayKeyStr
}
export function repeatLabel(rule: string | null): string {
  if (!rule) return ''
  if (rule === 'daily') return '매일'
  const m = /^weekly:([1-7,]+)$/.exec(rule)
  return m ? '매주 ' + m[1].split(',').map(n => '월화수목금토일'[Number(n) - 1]).join('·') : ''
}
export async function addRepeatTask(fid: string, v: { title: string; repeat_rule: string; visibility: string }, assignees: string[] = []) {
  const t = must(await supabase.from('tasks').insert({ family_id: fid, kind: 'repeat', ...v, client_req_id: req() }).select('*').single()) as Task
  if (assignees.length) must(await supabase.from('task_assignments').insert(assignees.map(u => ({ task_id: t.id, family_id: fid, user_id: u }))).select('task_id'))
  return t
}
export async function setTaskDayDone(id: string, day: string, done: boolean) {
  const { error } = await supabase.rpc('set_task_day_done', { p_task: id, p_day: day, p_done: done })
  if (error) throw new Error(error.message)
}

/* ── 가족 소식 · 댓글 ────────────────────────── */
export type Post = { id: string; family_id: string; body: string; visibility: string; created_by: string; created_at: string; deleted_at?: string | null }
export type Comment = { id: string; post_id: string; body: string; created_by: string; created_at: string }
export async function addPost(fid: string, body: string, visibility: string) {
  return must(await supabase.from('posts').insert({ family_id: fid, body, visibility, client_req_id: req() }).select('*').single()) as Post
}
export async function trashPost(id: string) {
  must(await supabase.from('posts').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id').single())
}
export async function addComment(fid: string, postId: string, body: string) {
  return must(await supabase.from('comments').insert({ family_id: fid, post_id: postId, body, client_req_id: req() }).select('*').single()) as Comment
}
export async function trashComment(id: string) {
  must(await supabase.from('comments').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id').single())
}

/* ── 기념일 ──────────────────────────────────── */
export type Anniv = { id: string; title: string; day: string; yearly: boolean; subject_id: string | null; visibility: string; created_by: string }
export async function addAnniv(fid: string, v: { title: string; day: string; yearly: boolean; subject_id: string | null; visibility: string }) {
  return must(await supabase.from('anniversaries').insert({ family_id: fid, ...v, client_req_id: req() }).select('*').single()) as Anniv
}
export async function trashAnniv(id: string) {
  must(await supabase.from('anniversaries').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id').single())
}

/* ── 앱 안 알림 ──────────────────────────────── */
export type Notif = { id: string; family_id: string; actor_id: string | null; kind: string; ref_id: string; created_at: string; read_at: string | null }
export async function markAllRead(ids: string[]) {
  if (!ids.length) return
  await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids)
}

/* ── 휴지통 ──────────────────────────────────── */
export const TRASH_TABLES = ['records', 'money_entries', 'events', 'tasks', 'posts', 'anniversaries'] as const
export type TrashTable = typeof TRASH_TABLES[number]
export async function restoreRow(table: TrashTable, id: string) {
  must(await supabase.from(table).update({ deleted_at: null }).eq('id', id).select('id').single())
}
