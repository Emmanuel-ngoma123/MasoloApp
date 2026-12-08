import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  FileWarning,
  Loader2,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { api, type AdminOverviewResponse } from '../services/api';
import { formatConversationTimestamp, formatTime24 } from '../utils/chatLogic';

export function AdminPanel() {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'users' | 'reports' | 'audit'>('users');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const overview = await api.fetchAdminOverview();
      setData(overview);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Accès administrateur indisponible.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleToggleUserStatus = async (userId: string, nextStatus: 'active' | 'suspended') => {
    setBusyId(userId);
    try {
      await api.updateAdminUserStatus(userId, nextStatus);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action refusée.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (
    reportId: string,
    status: 'resolved' | 'dismissed',
    suspendTarget: boolean
  ) => {
    setBusyId(reportId);
    try {
      await api.resolveAdminReport(reportId, status, suspendTarget);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#F3F5F6] dark:bg-[#0B141A]">
      <header className="h-16 px-4 sm:px-6 flex items-center justify-between bg-white dark:bg-[#202C33] border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#172B3A] text-white flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-[#172B3A] dark:text-[#E9EDEF]">
              Console Administration MasoloApp
            </h1>
            <p className="text-xs text-[#667085] dark:text-[#8696A0]">
              Supervision comptes, modération et métriques — contenu privé chiffré invisible
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          aria-label="Actualiser la console"
          className="px-3 py-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#111B21] text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] inline-flex items-center gap-1.5 hover:bg-[#E2E8F0]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-5">
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {loading && !data ? (
          <div className="py-16 flex items-center justify-center gap-2 text-sm text-[#667085]">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Chargement des indicateurs…</span>
          </div>
        ) : data ? (
          <>
            {/* KPI cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942]">
                <div className="flex items-center justify-between text-xs text-[#667085] dark:text-[#8696A0]">
                  <span>Utilisateurs</span>
                  <Users className="w-4 h-4 text-[#087F69]" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#172B3A] dark:text-[#E9EDEF] tabular-nums">
                  {data.stats.totalUsers}
                </div>
                <div className="text-[11px] text-[#087F69] dark:text-[#00A884] mt-0.5 tabular-nums">
                  {data.stats.activeUsers} actifs · {data.stats.suspendedUsers} suspendus
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942]">
                <div className="flex items-center justify-between text-xs text-[#667085] dark:text-[#8696A0]">
                  <span>Sessions actives</span>
                  <Activity className="w-4 h-4 text-[#087F69]" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#172B3A] dark:text-[#E9EDEF] tabular-nums">
                  {data.stats.activeSessions}
                </div>
                <div className="text-[11px] text-[#667085] dark:text-[#8696A0] mt-0.5 tabular-nums">
                  {data.stats.totalMessages} messages échangés
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942]">
                <div className="flex items-center justify-between text-xs text-[#667085] dark:text-[#8696A0]">
                  <span>Appels WebRTC</span>
                  <PhoneCall className="w-4 h-4 text-[#087F69]" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#172B3A] dark:text-[#E9EDEF] tabular-nums">
                  {data.stats.totalCalls}
                </div>
                <div className="text-[11px] text-[#667085] dark:text-[#8696A0] mt-0.5">
                  Journal chiffré
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942]">
                <div className="flex items-center justify-between text-xs text-[#667085] dark:text-[#8696A0]">
                  <span>Signalements ouverts</span>
                  <FileWarning className="w-4 h-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#172B3A] dark:text-[#E9EDEF] tabular-nums">
                  {data.stats.openReports}
                </div>
                <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                  File de modération
                </div>
              </div>
            </div>

            {/* Sub-tabs */}
            <div className="flex items-center gap-2">
              {[
                { id: 'users' as const, label: `Comptes (${data.users.length})` },
                { id: 'reports' as const, label: `Signalements (${data.reports.length})` },
                { id: 'audit' as const, label: `Journal d’audit (${data.auditLogs.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    tab === t.id
                      ? 'bg-[#087F69] text-white'
                      : 'bg-white dark:bg-[#182229] text-[#667085] dark:text-[#AEBAC1] border border-[#E2E8F0] dark:border-[#2A3942]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Users Table */}
            {tab === 'users' && (
              <div className="rounded-2xl bg-white dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942] overflow-hidden">
                <div className="divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
                  {data.users.map((u) => (
                    <div
                      key={u.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                            {u.displayName}
                          </span>
                          {u.username && (
                            <span className="text-xs text-[#087F69] dark:text-[#00A884]">
                              @{u.username}
                            </span>
                          )}
                          {u.role === 'admin' && (
                            <span className="px-2 py-0.5 rounded bg-[#172B3A] text-white text-[10px] font-semibold">
                              Admin
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              u.accountStatus === 'suspended'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-[#DDF7E5] text-[#087F69]'
                            }`}
                          >
                            {u.accountStatus === 'suspended' ? 'Suspendu' : 'Actif'}
                          </span>
                        </div>
                        <div className="text-xs text-[#667085] dark:text-[#8696A0] mt-0.5">
                          {u.phone} {u.email ? `· ${u.email}` : ''} · {u.lastSeen}
                        </div>
                      </div>

                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() =>
                            void handleToggleUserStatus(
                              u.id,
                              u.accountStatus === 'suspended' ? 'active' : 'suspended'
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                            u.accountStatus === 'suspended'
                              ? 'bg-[#DDF7E5] text-[#087F69]'
                              : 'bg-red-50 text-red-700 hover:bg-red-100'
                          }`}
                        >
                          {u.accountStatus === 'suspended' ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Réactiver</span>
                            </>
                          ) : (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              <span>Suspendre</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Reports Queue */}
            {tab === 'reports' && (
              <div className="space-y-2.5">
                {data.reports.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white dark:bg-[#182229] text-center text-xs text-[#667085]">
                    Aucun signalement enregistré.
                  </div>
                ) : (
                  data.reports.map((r) => (
                    <div
                      key={r.id}
                      className="p-4 rounded-2xl bg-white dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942] flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                          <span>Cible : {r.targetName}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              r.status === 'open'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#F3F5F6] text-[#667085]'
                            }`}
                          >
                            {r.status === 'open'
                              ? 'Ouvert'
                              : r.status === 'resolved'
                              ? 'Résolu'
                              : 'Ignoré'}
                          </span>
                        </div>
                        <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                          Motif : {r.reason} · Signalé par {r.reporterName} le{' '}
                          {formatConversationTimestamp(r.createdAt)} à {formatTime24(r.createdAt)}
                        </div>
                      </div>
                      {r.status === 'open' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void handleResolveReport(r.id, 'dismissed', false)}
                            className="px-3 py-1.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs font-semibold text-[#667085]"
                          >
                            Ignorer
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void handleResolveReport(r.id, 'resolved', false)}
                            className="px-3 py-1.5 rounded-lg bg-[#DDF7E5] text-xs font-semibold text-[#087F69]"
                          >
                            Clôturer
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.id}
                            onClick={() => void handleResolveReport(r.id, 'resolved', true)}
                            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                          >
                            Suspendre le compte
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Audit Logs */}
            {tab === 'audit' && (
              <div className="rounded-2xl bg-white dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942] divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
                {data.auditLogs.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#667085]">
                    Aucune action d’audit pour le moment.
                  </div>
                ) : (
                  data.auditLogs.map((log) => (
                    <div key={log.id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                          {log.action} · {log.actorName}
                        </div>
                        <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                          {log.details}
                        </div>
                      </div>
                      <span className="text-[11px] text-[#667085] tabular-nums shrink-0">
                        {formatConversationTimestamp(log.createdAt)} {formatTime24(log.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
