import { monitoringStore } from '../store';
import { createCloudController } from './bootstrap';
import { readViteEnv } from './config';

/** Browser singleton: owns Firebase init, sign-in and the CloudSync connection. */
export const cloudController = createCloudController({ store: monitoringStore, env: readViteEnv() });
