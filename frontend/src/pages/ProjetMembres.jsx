import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import AppLayout from '../components/AppLayout'
import RoleBadge from '../components/RoleBadge'
import AjouterMembreModal from '../components/AjouterMembreModal'
import RoleSelect from '../components/RoleSelect'
import QuitterAdminModal from '../components/QuitterAdminModal'
import RetirerMembreModal from '../components/RetirerMembreModal'
import QuitterProjetModal from '../components/QuitterProjetModal'
import { ROLE_STYLES } from '../constants/roles'
import { initials } from '../utils/initials'
import { currentUserId } from '../utils/currentUser'
import { fetchProjects } from '../services/projects'
import { ROLES, canManageMembers, fetchMembers, updateMemberRole } from '../services/members'
import { notifyProjectsChanged } from '../hooks/useMyProjects'
import { useAuth } from '../hooks/useAuth'

const LEGEND_DOTS = { ADMIN: 'bg-primary', DEVELOPPEUR: 'bg-accent', LECTEUR: 'bg-base-content/40' }

function Breadcrumb({ projectId, projectName }) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('members.breadcrumb')} className="flex items-center gap-2 text-sm mb-6">
      <Link
        to={`/projets/${projectId}`}
        aria-label={t('members.back')}
        className="p-1 -ml-1 text-base-content/60 hover:text-base-content transition-colors"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </Link>
      <ol className="flex items-center gap-1.5 min-w-0">
        <li>
          <Link to="/projets" className="text-base-content/60 hover:text-base-content transition-colors">
            {t('members.crumbProjects')}
          </Link>
        </li>
        <li aria-hidden="true" className="text-base-content/40">/</li>
        <li className="min-w-0">
          <Link to={`/projets/${projectId}`} className="font-semibold truncate hover:text-primary transition-colors">
            {projectName ?? '…'}
          </Link>
        </li>
        <li aria-hidden="true" className="text-base-content/40">/</li>
        <li aria-current="page" className="text-base-content/60">
          {t('members.link')}
        </li>
      </ol>
    </nav>
  )
}

export default function ProjetMembres() {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const me = currentUserId()

  const [project, setProject] = useState(null)
  const [role, setRole] = useState(null)
  const [members, setMembers] = useState([])
  const [status, setStatus] = useState('loading')
  const [reloadKey, setReloadKey] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [roleError, setRoleError] = useState('')
  const [savingId, setSavingId] = useState(null)
  const [removing, setRemoving] = useState(null) // membre à retirer, en attente de confirmation
  const [leaving, setLeaving] = useState(false)
  const [selfChange, setSelfChange] = useState(null) // { member, role } en attente de confirmation

  const handleUnauthorized = useCallback(() => {
    logout()
    navigate('/connexion')
  }, [logout, navigate])

  // Pas de route « détail d'un projet » : le nom vient de GET /projects.
  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((list) => {
        if (!cancelled) setProject(list.find((p) => p.id === id) ?? null)
      })
      .catch((err) => {
        if (!cancelled && err.status === 401) handleUnauthorized()
      })
    return () => {
      cancelled = true
    }
  }, [id, handleUnauthorized])

  useEffect(() => {
    let cancelled = false
    fetchMembers(id)
      .then((data) => {
        if (cancelled) return
        setMembers(data.members)
        setRole(data.role)
        setStatus('ready')
      })
      .catch((err) => {
        if (cancelled) return
        if (err.status === 401) handleUnauthorized()
        else if (err.status === 403 || err.status === 400) setStatus('forbidden')
        else setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [id, reloadKey, handleUnauthorized])

  const handleAdded = (member) => {
    setModalOpen(false)
    setNotice(t('members.add.success', { nom: member.nom, role: t(`projects.roles.${member.role}`, member.role) }))
    setReloadKey((k) => k + 1)
  }

  const roleLabel = (r) => t(`projects.roles.${r}`, r)
  const adminCount = members.filter((m) => m.role === 'ADMIN').length

  const changeRole = async (member, newRole) => {
    setNotice('')
    setRoleError('')
    setSavingId(member.id)
    try {
      const updated = await updateMemberRole(id, member.id, newRole)
      setMembers((list) => list.map((m) => (m.id === member.id ? { ...m, role: updated.role } : m)))
      if (member.id === me) {
        setRole(updated.role)
        notifyProjectsChanged()
      }
      setNotice(t('members.role.success', { nom: member.nom, role: roleLabel(updated.role) }))
    } catch (err) {
      if (err.status === 401) return handleUnauthorized()
      if (err.status === 409) setRoleError(t('members.role.errorLastAdmin'))
      else if (err.status === 404) setRoleError(t('members.role.errorNotMember', { nom: member.nom }))
      else if (err.status === 403) setRoleError(t('members.role.errorForbidden'))
      else setRoleError(t('members.role.errorGeneric'))
      // La liste affichée n'est peut-être plus à jour (quelqu'un d'autre a modifié les membres).
      if ([403, 404, 409].includes(err.status)) setReloadKey((k) => k + 1)
    } finally {
      setSavingId(null)
      setSelfChange(null)
    }
  }

  const handleRemoved = (member) => {
    setRemoving(null)
    setNotice(t('members.remove.success', { nom: member.nom }))
    setReloadKey((k) => k + 1)
  }

  const handleLeft = () => {
    notifyProjectsChanged()
    navigate('/projets', { state: { notice: t('members.leave.success', { projet: project?.nom ?? '' }) } })
  }

  const handleRoleSelected = (member, newRole) => {
    if (newRole === member.role) return
    // Un ADMIN qui retire son propre rôle ne pourra pas revenir en arrière : on confirme.
    if (member.id === me) setSelfChange({ member, role: newRole })
    else changeRole(member, newRole)
  }

  // La colonne « Ajouté le » n'apparaît que si le backend renvoie la date.
  const showDate = members.some((m) => m.dateAjout)
  const formatDate = (iso) =>
    new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })

  if (status === 'forbidden') {
    return (
      <AppLayout>
        <div className="max-w-5xl mx-auto">
          <Breadcrumb projectId={id} projectName={project?.nom} />
          <div className="border border-base-300 rounded-box p-10 text-center bg-base-100">
            <p className="font-semibold mb-1">{t('secrets.forbiddenTitle')}</p>
            <p className="text-sm text-base-content/60">{t('secrets.forbiddenText')}</p>
          </div>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto">
        <Breadcrumb projectId={id} projectName={project?.nom} />

        <div className="flex flex-wrap items-start justify-between gap-4 mb-2">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold">{t('members.title')}</h1>
            <p className="text-sm text-base-content/60 mt-1">
              {status === 'ready' ? t('members.count', { count: members.length }) : '…'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
          {status === 'ready' && (
            <button
              type="button"
              onClick={() => {
                setNotice('')
                setRoleError('')
                setLeaving(true)
              }}
              className="btn btn-ghost btn-sm h-10 px-4 gap-2 border border-base-300 text-error hover:bg-error/10"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
              </svg>
              {t('members.leave.button')}
            </button>
          )}
          {canManageMembers(role) && (
            <button
              type="button"
              onClick={() => {
                setNotice('')
                setRoleError('')
                setModalOpen(true)
              }}
              className="btn btn-primary btn-sm h-10 px-5 gap-2"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6" />
              </svg>
              {t('members.addButton')}
            </button>
          )}
          </div>
        </div>

        <ul aria-label={t('members.legendLabel')} className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-base-content/60 mb-8">
          {ROLES.map((r) => (
            <li key={r} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${LEGEND_DOTS[r]}`} />
              {t(`members.legend.${r}`)}
            </li>
          ))}
        </ul>

        {notice && (
          <p role="status" className="mb-6 px-4 py-3 rounded-field bg-success/10 text-success text-sm">
            {notice}
          </p>
        )}

        {roleError && (
          <p role="alert" className="mb-6 px-4 py-3 rounded-field bg-error/10 text-error text-sm">
            {roleError}
          </p>
        )}

        <div className="bg-base-100 border border-base-300 rounded-box overflow-x-auto">
          {status === 'loading' && <p className="px-5 py-8 text-sm text-base-content/60">{t('members.loading')}</p>}
          {status === 'error' && <p className="px-5 py-8 text-sm text-error">{t('members.errorLoad')}</p>}
          {status === 'ready' && (
            <table aria-label={t('members.listLabel')} className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-bold tracking-wider uppercase text-base-content/50 border-b border-base-300">
                  <th scope="col" className="px-5 py-3 font-bold">{t('members.colMember')}</th>
                  <th scope="col" className="px-5 py-3 font-bold">{t('members.colRole')}</th>
                  {showDate && <th scope="col" className="px-5 py-3 font-bold">{t('members.colAdded')}</th>}
                  <th scope="col" className="px-5 py-3"><span className="sr-only">{t('members.colActions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-base-300">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`w-9 h-9 shrink-0 rounded-full grid place-items-center text-xs font-bold ${
                            (ROLE_STYLES[m.role] || ROLE_STYLES.LECTEUR).avatar
                          }`}
                        >
                          {initials(m.nom)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{m.nom}</p>
                          <p className="text-xs text-base-content/60 truncate">{m.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      {canManageMembers(role) ? (
                        <RoleSelect
                          member={m}
                          saving={savingId === m.id}
                          disabled={savingId !== null}
                          lastAdmin={m.role === 'ADMIN' && adminCount === 1}
                          onChange={(newRole) => handleRoleSelected(m, newRole)}
                        />
                      ) : (
                        <RoleBadge role={m.role} />
                      )}
                    </td>
                    {showDate && (
                      <td className="px-5 py-3.5 text-base-content/60 whitespace-nowrap">
                        {m.dateAjout ? formatDate(m.dateAjout) : '—'}
                      </td>
                    )}
                    <td className="px-5 py-3.5 text-right text-xs text-base-content/50">
                      {m.id === me ? (
                        t('members.you')
                      ) : canManageMembers(role) ? (
                        <button
                          type="button"
                          onClick={() => {
                            setNotice('')
                            setRoleError('')
                            setRemoving(m)
                          }}
                          disabled={savingId !== null}
                          aria-label={t('members.remove.button', { nom: m.nom })}
                          title={t('members.remove.button', { nom: m.nom })}
                          className="p-1.5 rounded-field text-base-content/50 hover:text-error hover:bg-error/10 transition-colors disabled:opacity-40"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />
                          </svg>
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {modalOpen && (
        <AjouterMembreModal
          projectId={id}
          onClose={() => setModalOpen(false)}
          onAdded={handleAdded}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {removing && (
        <RetirerMembreModal
          projectId={id}
          member={removing}
          onClose={() => setRemoving(null)}
          onRemoved={handleRemoved}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {leaving && (
        <QuitterProjetModal
          projectId={id}
          projectName={project?.nom}
          lastAdmin={role === 'ADMIN' && adminCount === 1}
          onClose={() => setLeaving(false)}
          onLeft={handleLeft}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {selfChange && (
        <QuitterAdminModal
          role={selfChange.role}
          busy={savingId !== null}
          onClose={() => setSelfChange(null)}
          onConfirm={() => changeRole(selfChange.member, selfChange.role)}
        />
      )}
    </AppLayout>
  )
}
