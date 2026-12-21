import { getFirebaseConfig, readViteEnv } from '../firebase/config';
import { telemetryService } from '../services';
import { MonitoringStore } from './monitoringStore';

/** The single application store (browser singleton). Cloud mode is expected when Firebase is configured. */
export const monitoringStore = new MonitoringStore({
  service: telemetryService,
  cloudExpected: getFirebaseConfig(readViteEnv()).configured,
});
