import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CommentRow, GlobalCommentRow } from '../types'
import type { PageProps } from '../pageTypes'
import {
  addComment,
  addGlobalComment,
  adminPinPost,
  dbMessage,
  deleteComment,
  deleteGlobalComment,
  getBank,
  listAdmins,
  listMyLikes,
  listComments,
  listGlobalComments,
  togglePostLike,
} from '../lib/db'
import { formatDateTime, publicName } from '../lib/utils'
import { getCachedAvatar } from '../lib/profile'
import { ConfirmDialog, EmptyState, Spinner } from '../components/ui'
import { Icon } from '../components/Icons'

type Row = CommentRow | GlobalCommentRow

interface DiscussionProps extends PageProps {
  bankId?: number
  threadId?: number
}

function Avatar({ name, own, small }: { name: string; own: boolean; small?: boolean }) {
  const url = own ? getCachedAvatar() : null
  return (
    <div className={`comment-avatar ${small ? 'sm' : ''}`}>
      {url ? <img src={url} alt="" className="avatar-img" /> : name.slice(0, 1)}
    </div>
  )
}

export default function Discussion({ bankId, threadId, session, navigate, toast }: DiscussionProps) {
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<Row[]>([])
  const [bankTitle, setBankTitle] = useState('')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [toDelete, setToDelete] = useState<Row | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [likedIds, setLikedIds] = useState<number[]>([])

  const scope: 'bank' | 'global' = bankId ? 'bank' : 'global'
  const listPath = bankId ? `/bank/${bankId}/discuss` : '/discuss'
  const threadPath = (id: number) => `${listPath}/${id}`

  const load = useCallback(async () => {
    setLoading(true)
    try {
      if (bankId) {
        const [bank, list, admins, likes] = await Promise.all([
          getBank(bankId),
          listComments(bankId),
          listAdmins().catch(() => [] as Awaited<ReturnType<typeof listAdmins>>),
          listMyLikes(scope),
        ])
        setBankTitle(bank?.title || '题库')
        setRows(list as Row[])
        setIsAdmin(admins.some((a) => a.owner_id === session.user.id))
        setLikedIds(likes)
      } else {
        const [list, admins, likes] = await Promise.all([
          listGlobalComments(600),
          listAdmins().catch(() => [] as Awaited<ReturnType<typeof listAdmins>>),
          listMyLikes(scope),
        ])
        setRows(list as Row[])
        setIsAdmin(admins.some((a) => a.owner_id === session.user.id))
        setLikedIds(likes)
      }
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setLoading(false)
    }
  }, [bankId, scope, session.user.id, toast])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [threadId])

  const roots = useMemo(
    () =>
      rows
        .filter((r) => r.parent_id == null)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at)),
    [rows],
  )
  const repliesOf = useCallback(
    (id: number) => rows.filter((r) => r.parent_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    [rows],
  )

  const root = threadId ? rows.find((r) => r.id === threadId && r.parent_id == null) : null
  const replies = root ? repliesOf(root.id) : []

  async function toggleLike(row: Row) {
    const liked = likedIds.includes(row.id)
    const next = !liked
    setLikedIds((prev) => (next ? [...prev, row.id] : prev.filter((id) => id !== row.id)))
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, likes: Math.max(0, r.likes + (next ? 1 : -1)) } : r)))
    try {
      const count = await togglePostLike(scope, row.id, next)
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, likes: count } : r)))
    } catch {
      setLikedIds((prev) => (liked ? [...prev, row.id] : prev.filter((id) => id !== row.id)))
      toast('点赞没成功，稍后再试', 'error')
    }
  }

  async function togglePin(row: Row) {
    try {
      const ok = await adminPinPost(scope, row.id, !row.pinned)
      if (!ok) {
        toast('只有管理员能置顶', 'error')
        return
      }
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, pinned: !row.pinned } : r)))
      toast(row.pinned ? '已取消置顶' : '已置顶', 'success')
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    }
  }

  async function post() {
    const content = draft.trim()
    if (!content) return
    if (content.length > 500) {
      toast('最多 500 字，精简一下吧', 'info')
      return
    }
    setBusy(true)
    try {
      if (bankId) {
        const row = await addComment(bankId, publicName(session.user), content, root?.id ?? null)
        setRows((prev) => [...prev, row as Row])
      } else {
        const row = await addGlobalComment(publicName(session.user), content, root?.id ?? null)
        setRows((prev) => [...prev, row as Row])
      }
      setDraft('')
      toast(threadId ? '回复已发布' : '帖子已发布', 'success')
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function confirmDelete() {
    if (!toDelete) return
    setDeleting(true)
    try {
      const n = bankId ? await deleteComment(toDelete.id) : await deleteGlobalComment(toDelete.id)
      if (n > 0) {
        setRows((prev) => prev.filter((r) => r.id !== toDelete.id && r.parent_id !== toDelete.id))
        if (threadId === toDelete.id) navigate(listPath)
        toast('已删除', 'success')
      } else {
        toast('没删掉，可能没有权限', 'error')
      }
      setToDelete(null)
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setDeleting(false)
    }
  }

  const title = threadId ? '讨论详情' : bankId ? `${bankTitle} · 讨论区` : '公共讨论区'

  return (
    <div className="page discuss-page">
      <div className="container narrow page-enter">
        <button
          type="button"
          className="back-btn"
          onClick={() => navigate(threadId ? listPath : bankId ? `/bank/${bankId}` : '/')}
        >
          <Icon name="chevronLeft" size={20} />
          {threadId ? '讨论区' : bankId ? '题库' : '首页'}
        </button>

        <div className="title-row">
          <div>
            <h1 className="large-title">{title}</h1>
            <p className="large-sub">
              {threadId
                ? replies.length
                  ? `${replies.length} 条回复`
                  : '还没有回复'
                : roots.length
                  ? `${roots.length} 个帖子`
                  : '还没有帖子，来说第一句吧'}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="comment-loading">
            <Spinner size={22} color="var(--blue)" />
          </div>
        ) : threadId ? (
          root ? (
            <div className="thread-view">
              <article className="card post-card">
                <div className="comment-meta">
                  <Avatar name={root.author_name?.trim() || '同学'} own={root.owner_id === session.user.id} />
                  <div className="comment-meta-main">
                    <div className="comment-meta-top">
                      <strong>{root.author_name?.trim() || '同学'}</strong>
                      {root.pinned ? <span className="pinned-badge">置顶</span> : null}
                    </div>
                    <span className="comment-time">{formatDateTime(root.created_at)}</span>
                  </div>
                  {(root.owner_id === session.user.id || isAdmin) ? (
                    <button type="button" className="comment-del" aria-label="删除帖子" onClick={() => setToDelete(root)}>
                      <Icon name="trash" size={16} />
                    </button>
                  ) : null}
                </div>
                <p className="post-text">{root.content}</p>
                <div className="post-actions">
                  <button
                    type="button"
                    className={`post-action like ${likedIds.includes(root.id) ? 'on' : ''}`}
                    onClick={() => toggleLike(root)}
                  >
                    <Icon name="heart" size={16} />
                    {root.likes > 0 ? root.likes : '赞'}
                  </button>
                  {isAdmin ? (
                    <button
                      type="button"
                      className={`post-action pin ${root.pinned ? 'on' : ''}`}
                      onClick={() => togglePin(root)}
                    >
                      <Icon name="pin" size={15} />
                      {root.pinned ? '取消置顶' : '置顶'}
                    </button>
                  ) : null}
                </div>
              </article>

              <div className="card reply-composer">
                <div className="comment-form">
                  <Avatar name={publicName(session.user)} own />
                  <textarea
                    className="comment-input"
                    placeholder="写下你的回复…"
                    value={draft}
                    maxLength={500}
                    rows={2}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                </div>
                <div className="comment-form-foot">
                  <span className="hint">{draft.length}/500</span>
                  <button type="button" className="btn btn-primary btn-sm reply-send-btn" disabled={!draft.trim() || busy} onClick={post}>
                    {busy ? '发送中…' : '回复'}
                  </button>
                </div>
              </div>

              <div className="section-head reply-head">
                <h2>回复</h2>
                <span className="section-note">{replies.length} 条</span>
              </div>
              {replies.length === 0 ? (
                <div className="card reply-empty-card">还没有回复，来说第一句吧</div>
              ) : (
                <div className="reply-list">
                  {replies.map((r) => (
                    <article className="card reply-card" key={r.id}>
                      <div className="comment-meta">
                        <Avatar name={r.author_name?.trim() || '同学'} own={r.owner_id === session.user.id} />
                        <div className="comment-meta-main">
                          <div className="comment-meta-top">
                            <strong>{r.author_name?.trim() || '同学'}</strong>
                          </div>
                          <span className="comment-time">{formatDateTime(r.created_at)}</span>
                        </div>
                        {(r.owner_id === session.user.id || isAdmin) ? (
                          <button type="button" className="comment-del" aria-label="删除回复" onClick={() => setToDelete(r)}>
                            <Icon name="trash" size={16} />
                          </button>
                        ) : null}
                      </div>
                      <p className="comment-text">{r.content}</p>
                      <div className="post-actions">
                        <button
                          type="button"
                          className={`post-action like ${likedIds.includes(r.id) ? 'on' : ''}`}
                          onClick={() => toggleLike(r)}
                        >
                          <Icon name="heart" size={15} />
                          {r.likes > 0 ? r.likes : '赞'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <EmptyState icon="alert" title="这个帖子已经删了" text="回到讨论区看看别的帖子吧">
              <button type="button" className="btn btn-secondary" onClick={() => navigate(listPath)}>返回讨论区</button>
            </EmptyState>
          )
        ) : (
          <>
            <div className="card comment-card">
              <div className="comment-form">
                <Avatar name={publicName(session.user)} own />
                <textarea
                  className="comment-input"
                  placeholder="想和大家聊点什么？"
                  value={draft}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </div>
              <div className="comment-form-foot">
                <span className="hint">{draft.length}/500</span>
                <button type="button" className="btn btn-primary btn-sm" disabled={!draft.trim() || busy} onClick={post}>
                  {busy ? '发布中…' : '发帖子'}
                </button>
              </div>
            </div>

            {roots.length === 0 ? (
              <p className="center-hint comment-empty">还没有帖子，来说第一句吧</p>
            ) : (
              <div className="thread-list">
                {roots.map((r) => {
                  const replyCount = repliesOf(r.id).length
                  const last = repliesOf(r.id).at(-1)
                  return (
                    <div className="card thread-row" key={r.id} role="button" tabIndex={0}
                      onClick={() => navigate(threadPath(r.id))}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate(threadPath(r.id)) }}
                    >
                      <div className="comment-meta">
                        <Avatar name={r.author_name?.trim() || '同学'} own={r.owner_id === session.user.id} small />
                        <strong>{r.author_name?.trim() || '同学'}</strong>
                        <span className="comment-time">{formatDateTime(r.created_at)}</span>
                        {isAdmin ? (
                          <button
                            type="button"
                            className="comment-del"
                            aria-label="删除帖子"
                            onClick={(e) => { e.stopPropagation(); setToDelete(r) }}
                          >
                            <Icon name="trash" size={15} />
                          </button>
                        ) : null}
                      </div>
                      <p className="thread-preview">{r.content}</p>
                      <div className="thread-foot">
                        {r.pinned ? <span className="pinned-badge">置顶</span> : null}
                        <span>{replyCount ? `${replyCount} 条回复` : '还没人回复'}</span>
                        <button
                          type="button"
                          className={`post-action like ${likedIds.includes(r.id) ? 'on' : ''}`}
                          onClick={(e) => { e.stopPropagation(); toggleLike(r) }}
                        >
                          <Icon name="heart" size={15} />
                          {r.likes > 0 ? r.likes : '赞'}
                        </button>
                        {last ? <span>最新 {formatDateTime(last.created_at)}</span> : null}
                        <Icon name="chevronRight" size={17} color="var(--text-3)" />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={!!toDelete}
        title="删除这一条？"
        message="回复也会一起删掉，删了就找不回来了。"
        confirmText="删除"
        danger
        busy={deleting}
        onCancel={() => setToDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  )
}
