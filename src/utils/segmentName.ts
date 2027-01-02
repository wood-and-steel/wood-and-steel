import { routes } from '../data';

/** A Segment as the app shows it, e.g. "Atlanta – Raleigh". */
export function segmentName(key: string): string {
  return routes.get(key)?.cities.join(' – ') ?? key;
}
