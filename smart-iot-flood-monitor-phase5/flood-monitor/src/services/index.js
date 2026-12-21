import { SimulatedTelemetryService } from './telemetryService';

/**
 * Single place that decides where telemetry comes from.
 * To add Firebase later: create FirebaseTelemetryService (same contract as
 * SimulatedTelemetryService), import it here and return it for
 * VITE_TELEMETRY_SOURCE=firebase.
 */
function createTelemetryService() {
  const source = import.meta.env.VITE_TELEMETRY_SOURCE || 'simulation';
  switch (source) {
    case 'simulation':
    default:
      return new SimulatedTelemetryService();
  }
}

export const telemetryService = createTelemetryService();
