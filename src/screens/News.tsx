import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFam, addComment, trashComment, trashPost, canWrite, canEdit, errText, type Post, type Comment } from '../lib/data'
import { ago, VIS_LABEL, TONES } from '../lib/format'
import { Sheet, Skeleton, Failed } from '../ui/kit'
import { PhotoGrid } from '../ui/Photos'

const PT = [TONES.purple, TONES.blue, TONES.green, TONES.orange]

function useName() {
  const c = useFam()
  return (u: string) => u === c.uid ? '나' : c.members.find(m => m.user_id === u)?.name ?? '예전 구성원'
}
function faceTone(c: ReturnType<typeof useFam>, u: string) {
  const i = Math.max(0, c.members.findIndex(m => m.user_id === u))
  return PT[i % PT.length]
}

// 가족 화면 「가족 소식」 칸
export function NewsSection() {
  const c = useFam()
  const name = useName()
  const [posts, setPosts] = useState<Post[]>([])
  const [photos, setPhotos] = useState<Record<string, string[]>>({})
  const [cnt, setCnt] = useState<Record<string, number>>({})
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const [open, setOpen] = useState<Post | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('posts').select('*').eq('family_id', c.fam.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(20)
    if (error) { setState('fail'); return }
    const ps = (data ?? []) as Post[]
    const ids = ps.map(p => p.id)
    const [ph, cm] = ids.length ? await Promise.all([
      supabase.from('photos').select('post_id,path').in('post_id', ids).is('deleted_at', null).order('created_at'),
      supabase.from('comments').select('post_id').in('post_id', ids).is('deleted_at', null),
    ]) : [{ data: [] }, { data: [] }]
    const pm: Record<string, string[]> = {}
    for (const x of (ph.data ?? []) as { post_id: string; path: string }[]) (pm[x.post_id] ??= []).push(x.path)
    const cc: Record<string, number> = {}
    for (const x of (cm.data ?? []) as { post_id: string }[]) cc[x.post_id] = (cc[x.post_id] ?? 0) + 1
    setPosts(ps); setPhotos(pm); setCnt(cc); setState('ok')
  }, [c.fam.id])
  useEffect(() => { void load() }, [load, c.ver])

  return (
    <section className="card" data-testid="news">
      <div className="card-h"><b>가족 소식</b>{canWrite(c.role) && <button className="link" onClick={() => c.openAdd({ tab: 'post' })} data-testid="news-add">＋ 소식 올리기</button>}</div>
      {state === 'load' ? <Skeleton rows={2} h={80} /> : state === 'fail' ? <Failed retry={load} /> : posts.length === 0 ? (
        <p className="hint">아직 소식이 없습니다. 오늘 있었던 일이나 사진을 가족에게 알려 보시길 바랍니다.</p>
      ) : (
        <div className="posts">
          {posts.map(p => {
            const t = faceTone(c, p.created_by)
            return (
              <article key={p.id} className="post" onClick={() => setOpen(p)} data-testid="post">
                <div className="post-h">
                  <span className="mark" style={{ width: 34, height: 34, background: t.bg, color: t.fg, fontSize: 13 }}>{name(p.created_by).slice(0, 1)}</span>
                  <b>{name(p.created_by)}</b><small>{ago(p.created_at)}{p.visibility !== 'family' ? ' · ' + VIS_LABEL[p.visibility] : ''}</small>
                </div>
                <p className="post-b">{p.body}</p>
                <PhotoGrid paths={(photos[p.id] ?? []).slice(0, 3)} size="sm" />
                <span className="post-f">댓글 {cnt[p.id] ?? 0}</span>
              </article>
            )
          })}
        </div>
      )}
      {open && <PostSheet post={open} paths={photos[open.id] ?? []} onClose={() => setOpen(null)} />}
    </section>
  )
}

function PostSheet({ post, paths, onClose }: { post: Post; paths: string[]; onClose: () => void }) {
  const c = useFam()
  const name = useName()
  const [list, setList] = useState<Comment[] | null>(null)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const load = useCallback(async () => {
    const { data } = await supabase.from('comments').select('*').eq('post_id', post.id).is('deleted_at', null).order('created_at')
    setList((data ?? []) as Comment[])
  }, [post.id])
  useEffect(() => { void load() }, [load])

  async function send() {
    if (!body.trim() || busy) return
    setBusy(true)
    try { await addComment(c.fam.id, post.id, body.trim()); setBody(''); await load(); c.refresh() } catch (e) { c.toast(errText(e)) } finally { setBusy(false) }
  }
  return (
    <Sheet title={`${name(post.created_by)}님의 소식`} onClose={onClose} testid="post-sheet">
      <div className="det-memo"><span>{ago(post.created_at)}</span><p>{post.body}</p></div>
      <PhotoGrid paths={paths} />
      <div className="comments">
        <b>댓글 {list?.length ?? ''}</b>
        {list === null ? <Skeleton rows={1} h={40} /> : list.map(x => (
          <div key={x.id} className="cmt" data-testid="comment">
            <span className="mark" style={{ width: 30, height: 30, background: faceTone(c, x.created_by).bg, color: faceTone(c, x.created_by).fg, fontSize: 12 }}>{name(x.created_by).slice(0, 1)}</span>
            <div><b>{name(x.created_by)}</b> <small>{ago(x.created_at)}</small><p>{x.body}</p></div>
            {(x.created_by === c.uid || c.role === 'admin') && <button className="x" aria-label="댓글 삭제" onClick={async () => { try { await trashComment(x.id); await load(); c.refresh() } catch (e) { c.toast(errText(e)) } }}>×</button>}
          </div>
        ))}
      </div>
      {canWrite(c.role) && (
        <div className="att-add">
          <input className="input" placeholder="댓글 남기기" maxLength={1000} value={body} onChange={e => setBody(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void send() }} aria-label="댓글" data-testid="comment-input" />
          <button className="btn-dark" disabled={busy} onClick={send} data-testid="comment-send">보내기</button>
        </div>
      )}
      {canEdit(c, post.created_by) && (sure
        ? <button className="btn-danger" onClick={async () => { try { await trashPost(post.id); c.toast('휴지통으로 보냈습니다. 30일 동안 보관됩니다.'); c.refresh(); onClose() } catch (e) { c.toast(errText(e)) } }}>휴지통으로 보내기</button>
        : <button className="btn-line" onClick={() => setSure(true)}>소식 삭제</button>)}
    </Sheet>
  )
}
