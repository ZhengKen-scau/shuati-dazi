import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Bank, QuestionStat } from '../types'
import type { PageProps } from '../pageTypes'
import {
  addBankFavorite,
  dbMessage,
  deleteBank,
  listAdmins,
  listAllBanks,
  listFavoriteBankIds,
  listMyBanks,
  listPublicBanks,
  listStats,
  removeBankFavorite,
} from '../lib/db'
import { summarizeStats } from '../lib/utils'
import { BankBadge, ConfirmDialog, EmptyState, Skeleton } from '../components/ui'
import { Icon } from '../components/Icons'

type Filter = 'all' | 'shared' | 'mine' | 'favorite'

export default function Banks({ session, navigate, toast, initialFilter }: PageProps & { initialFilter?: Filter }) {
  const [loading, setLoading] = useState(true)
  const [myBanks, setMyBanks] = useState<Bank[]>([])
  const [publicBanks, setPublicBanks] = useState<Bank[]>([])
  const [allBanks, setAllBanks] = useState<Bank[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [favorites, setFavorites] = useState<Set<number>>(new Set())
  const [stats, setStats] = useState<QuestionStat[]>([])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>(initialFilter || 'all')
  const [target, setTarget] = useState<Bank | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (initialFilter) setFilter(initialFilter)
  }, [initialFilter])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const adminRows = await listAdmins().catch(() => [])
      const adminFlag = adminRows.some((a) => a.owner_id === session.user.id)
      setIsAdmin(adminFlag)
      const [mine, shared, s, favIds, all] = await Promise.all([
        listMyBanks(session.user.id),
        listPublicBanks(),
        listStats(),
        listFavoriteBankIds().catch(() => [] as number[]),
        adminFlag ? listAllBanks().catch(() => [] as Bank[]) : Promise.resolve([] as Bank[]),
      ])
      setMyBanks(mine)
      setPublicBanks(shared)
      setStats(s)
      setFavorites(new Set(favIds))
      setAllBanks(adminFlag ? all : [])
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setLoading(false)
    }
  }, [session.user.id, toast])

  useEffect(() => {
    load()
  }, [load])

  const sharedFromOthers = useMemo(
    () => publicBanks.filter((b) => b.owner_id !== session.user.id),
    [publicBanks, session.user.id],
  )

  // Everything this user is allowed to open (admins can see every bank)
  const universe = useMemo(() => {
    if (isAdmin && allBanks.length) return allBanks
    const seen = new Set<number>()
    const list: Bank[] = []
    for (const b of [...myBanks, ...sharedFromOthers]) {
      if (seen.has(b.id)) continue
      seen.add(b.id)
      list.push(b)
    }
    return list
  }, [isAdmin, allBanks, myBanks, sharedFromOthers])

  const sharedList = useMemo(() => universe.filter((b) => b.is_public), [universe])
  const favoriteList = useMemo(() => universe.filter((b) => favorites.has(b.id)), [universe, favorites])

  const list = useMemo(() => {
    let base: Bank[]
    if (filter === 'mine') base = myBanks
    else if (filter === 'shared') base = sharedList
    else if (filter === 'favorite') base = favoriteList
    else base = universe
    const q = query.trim().toLowerCase()
    if (!q) return base
    return base.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        (b.subject || '').toLowerCase().includes(q) ||
        (b.author_name || '').toLowerCase().includes(q) ||
        (b.owner_name || '').toLowerCase().includes(q),
    )
  }, [filter, myBanks, sharedList, favoriteList, universe, query])

  const totalQuestions = useMemo(() => universe.reduce((n, b) => n + (b.question_count || 0), 0), [universe])

  async function toggleFavorite(e: React.MouseEvent, bank: Bank) {
    e.stopPropagation()
    const next = !favorites.has(bank.id)
    setFavorites((prev) => {
      const s = new Set(prev)
      if (next) s.add(bank.id)
      else s.delete(bank.id)
      return s
    })
    try {
      if (next) await addBankFavorite(bank.id)
      else await removeBankFavorite(bank.id)
      toast(next ? '已收藏，可在「收藏」里快速找到' : '已取消收藏', 'success')
    } catch (err: any) {
      setFavorites((prev) => {
        const s = new Set(prev)
        if (next) s.delete(bank.id)
        else s.add(bank.id)
        return s
      })
      toast(dbMessage(err), 'error')
    }
  }

  async function confirmDelete() {
    if (!target) return
    setDeleting(true)
    try {
      const removed = await deleteBank(target.id)
      if (!removed) {
        toast('没有删除成功，可能没有权限或已被删除', 'error')
      } else {
        setMyBanks((prev) => prev.filter((b) => b.id !== target.id))
        setPublicBanks((prev) => prev.filter((b) => b.id !== target.id))
        setAllBanks((prev) => prev.filter((b) => b.id !== target.id))
        toast('题库已删除', 'success')
      }
      setTarget(null)
    } catch (e: any) {
      toast(dbMessage(e), 'error')
    } finally {
      setDeleting(false)
    }
  }

  function renderCard(bank: Bank) {
    const owned = bank.owner_id === session.user.id
    const canDelete = owned || isAdmin
    const fav = favorites.has(bank.id)
    const sum = summarizeStats(stats, bank.id)
    const mastery = bank.question_count ? Math.round((sum.answered / bank.question_count) * 100) : 0
    const ownerLabel = bank.author_name || bank.owner_name || '同学'
    return (
      <div
        key={bank.id}
        className="card bank-card bank-card-btn"
        role="button"
        tabIndex={0}
        onClick={() => navigate(`/bank/${bank.id}`)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            navigate(`/bank/${bank.id}`)
          }
        }}
      >
        <div className="bank-card-top">
          <BankBadge subject={bank.subject} title={bank.title} size={52} />
          <div className="bank-card-actions">
            {bank.is_public ? (
              <span className="shared-pill">
                <Icon name="users" size={13} />
                共享
              </span>
            ) : null}
            <button
              type="button"
              className={`icon-btn subtle fav-toggle ${fav ? 'on' : ''}`}
              aria-label={fav ? '取消收藏题库' : '收藏题库'}
              aria-pressed={fav}
              onClick={(e) => toggleFavorite(e, bank)}
            >
              <Icon name={fav ? 'starFill' : 'star'} size={19} />
            </button>
            {canDelete ? (
              <button
                type="button"
                className="icon-btn subtle"
                aria-label={`删除题库 ${bank.title}`}
                onClick={(e) => {
                  e.stopPropagation()
                  setTarget(bank)
                }}
              >
                <Icon name="trash" size={19} />
              </button>
            ) : null}
          </div>
        </div>
        <div className="bank-card-title">{bank.title}</div>
        <div className="bank-card-meta">
          {bank.subject ? <span className="meta-chip">{bank.subject}</span> : null}
          <span>{bank.question_count} 题</span>
          <span>{sum.answered ? `正确率 ${sum.accuracy}%` : '还没开始'}</span>
        </div>
        <div className="progress-track">
          <span className="progress-fill" style={{ width: `${mastery}%` }} />
        </div>
        <div className="bank-card-foot">
          <span>
            {owned ? `已练 ${sum.answered}/${bank.question_count}` : `由 ${ownerLabel} 共享`}
          </span>
          <span>{owned ? (sum.answered > 0 ? `${mastery}%` : '未开始') : `已练 ${sum.answered}/${bank.question_count}`}</span>
        </div>
      </div>
    )
  }

  const tabs: Array<[Filter, string]> = [
    ['all', `全部 ${universe.length}`],
    ['shared', `共享 ${sharedList.length}`],
    ['mine', `我的 ${myBanks.length}`],
    ['favorite', `收藏 ${favorites.size}`],
  ]

  return (
    <div className="page">
      <div className="container page-enter">
        <div className="title-row">
          <div>
            <h1 className="large-title">题库</h1>
            <p className="large-sub">
              {universe.length
                ? `共 ${universe.length} 个题库 · 已收藏 ${favorites.size} 个 · 共 ${totalQuestions} 道题`
                : '所有科目的题都在这里'}
            </p>
          </div>
        </div>

        {universe.length > 0 ? (
          <>
            <div className="segmented filter-tabs four" role="tablist" aria-label="题库筛选">
              {tabs.map(([value, label]) => (
                <button
                  type="button"
                  key={value}
                  role="tab"
                  aria-selected={filter === value}
                  className={`segmented-item ${filter === value ? 'active' : ''}`}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="search-box">
              <Icon name="search" size={18} />
              <input
                type="search"
                placeholder="搜索题库、科目或分享人"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query ? (
                <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清空搜索">
                  <Icon name="close" size={15} />
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {loading ? (
          <div className="bank-grid bank-grid-lg">
            {[0, 1, 2, 3].map((i) => (
              <div className="card bank-card" key={i}>
                <Skeleton height={52} width={52} radius={15} />
                <Skeleton height={18} width="72%" />
                <Skeleton height={14} width="48%" />
                <Skeleton height={8} width="100%" />
              </div>
            ))}
          </div>
        ) : universe.length === 0 ? (
          <EmptyState
            icon="library"
            title="还没有题库"
            text="把老师的往年题、题库文档上传进来，AI 会帮你拆成一道一道的题，带答案和解析；也可以共享给同学一起刷"
          >
            <button type="button" className="btn btn-primary" onClick={() => navigate('/upload')}>
              <Icon name="upload" size={19} />
              上传文档建题库
            </button>
          </EmptyState>
        ) : list.length === 0 ? (
          <EmptyState
            icon={filter === 'favorite' ? 'star' : 'search'}
            title={
              query
                ? '没找到相关题库'
                : filter === 'mine'
                  ? '还没有自己的题库'
                  : filter === 'favorite'
                    ? '还没有收藏题库'
                    : '还没有共享题库'
            }
            text={
              query
                ? '换个关键词试试'
                : filter === 'mine'
                  ? '上传一份文档，生成自己的专属题库'
                  : filter === 'favorite'
                    ? '点题库卡片右上角的星标，就能把常刷的题库收藏到这里，题库多了也很好找'
                    : '上传题库时打开「共享给所有人」，同学就能在这里看到'
            }
          >
            {filter === 'mine' ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/upload')}>
                新建题库
              </button>
            ) : filter === 'favorite' ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setFilter('all')}>
                去全部题库看看
              </button>
            ) : null}
          </EmptyState>
        ) : (
          <div className="bank-grid bank-grid-lg">{list.map((bank) => renderCard(bank))}</div>
        )}
      </div>

      <ConfirmDialog
        open={!!target}
        title="删除这个题库？"
        message={
          target
            ? target.owner_id === session.user.id
              ? target.is_public
                ? `「${target.title}」已共享给所有人。删除后，里面的 ${target.question_count} 道题、留言以及所有人的练习记录都会被删除，且无法恢复。`
                : `「${target.title}」里的 ${target.question_count} 道题、练习记录和错题都会被删除，且无法恢复。`
              : `这是 ${target.author_name || target.owner_name || '同学'} 的题库。作为管理员删除后，所有人的这道题库、留言和练习记录都会被移除，且无法恢复。`
            : ''
        }
        confirmText="删除"
        danger
        busy={deleting}
        onCancel={() => setTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  )
}
