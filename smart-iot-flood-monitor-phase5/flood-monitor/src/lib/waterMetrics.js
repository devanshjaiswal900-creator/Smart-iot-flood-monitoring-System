import { RIVER } from './constants';
import { clamp } from './math';

/**
 * Water height above the river bed, derived from the ultrasonic distance:
 *   Water Height (cm) = Sensor Mount Height - Sensor-to-Surface Distance
 */
export function heightFromDistance(
  distanceCm,
  mountHeightCm = RIVER.sensorMountHeightCm,
  maxCapacityCm = RIVER.maxCapacityCm,
) {
  return clamp(mountHeightCm - distanceCm, 0, maxCapacityCm);
}

/**
 * Water Level Percentage = (Current Water Height / Maximum River Capacity) x 100
 */
export function waterLevelPercentage(heightCm, maxCapacityCm = RIVER.maxCapacityCm) {
  return clamp((heightCm / maxCapacityCm) * 100, 0, 100);
}

/** Everything the dashboard needs from one ultrasonic distance reading. */
export function calculateWaterMetrics(distanceCm) {
  const heightCm = heightFromDistance(distanceCm);
  return {
    distanceCm,
    heightCm,
    percentage: waterLevelPercentage(heightCm),
  };
}

/** Rate of rise in cm per simulated minute, using the last `window` packets. */
export function risePerMinute(history, window = 6) {
  if (history.length < 2) return 0;
  const a = history[Math.max(0, history.length - 1 - window)];
  const b = history[history.length - 1];
  const dtMin = (b.simTimeSec - a.simTimeSec) / 60;
  if (dtMin <= 0) return 0;
  return (b.water.heightCm - a.water.heightCm) / dtMin;
}
