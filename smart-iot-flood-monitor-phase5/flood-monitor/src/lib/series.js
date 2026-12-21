import { rowFromReading, withGaps } from './readings';

/** Readings -> chart rows (with line breaks after long gaps). */
export function toSeries(readings, count) {
  const slice = count ? readings.slice(-count) : readings;
  return withGaps(slice.map(rowFromReading));
}
