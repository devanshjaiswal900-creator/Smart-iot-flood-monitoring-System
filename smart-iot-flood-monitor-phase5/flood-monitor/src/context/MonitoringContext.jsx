import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import { monitoringStore as store } from '../store';
import { cloudController } from '../firebase';
import { computeConnection } from '../lib/connection';
import { getRiskLevel, SEVERITY } from '../lib/constants';
import { unreadCount } from '../lib/notifications';
import { risePerMinute } from '../lib/waterMetrics';

const MonitoringContext = createContext(null);

/**
 * Thin React wrapper around the MonitoringStore. Pages keep using
 * useMonitoring(); everything comes from the same store, so the dashboard,
 * analytics, history, alerts and notifications can never disagree.
 */
export function MonitoringProvider({ children }) {
  useEffect(() => {
    cloudController.init(); // no-op (local mode) when Firebase is not configured
    const stop = store.start();
    const clock = setInterval(() => store.tick(Date.now()), 1000);
    return () => {
      clearInterval(clock);
      stop();
    };
  }, []);

  const s = useSyncExternalStore(store.subscribe, store.getState);

  const value = useMemo(() => {
    const latest = s.history.length ? s.history[s.history.length - 1] : null;
    const activeAlerts = s.alerts.filter((a) => !a.resolvedAt && a.severity !== 'info');
    const topSeverity = activeAlerts.reduce((best, a) => (SEVERITY[a.severity].rank > SEVERITY[best].rank ? a.severity : best), 'info');
    return {
      ready: latest !== null,
      latest,
      history: s.history,
      readings: s.readings,
      serial: s.serial,
      controls: s.controls,
      alerts: s.alerts,
      activeAlerts,
      topSeverity,
      notifications: s.notifications,
      unreadCount: unreadCount(s.notifications),
      selectedNotification: s.notifications.find((n) => n.id === s.selectedNotificationId) ?? null,
      prefs: s.prefs,
      setPref: store.actions.setPref,
      storage: s.storage,
      cloud: s.cloud,
      cloudApi: cloudController,
      connection: computeConnection(s.controls, latest, s.now),
      risk: getRiskLevel(latest?.water.percentage ?? 0),
      risePerMin: risePerMinute(s.history, 5),
      now: s.now,
      suppressedAlerts: s.suppressed,
      actions: store.actions,
      service: store.service,
    };
  }, [s]);

  return <MonitoringContext.Provider value={value}>{children}</MonitoringContext.Provider>;
}

export function useMonitoring() {
  const ctx = useContext(MonitoringContext);
  if (!ctx) throw new Error('useMonitoring must be used inside <MonitoringProvider>');
  return ctx;
}
