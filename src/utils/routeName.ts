import { routes as ROUTES } from '../data/routes';

/** A route by its cities, for display: "Cleveland – Detroit". */
export function routeName(key: string): string {
  return ROUTES.get(key)?.cities.join(' – ') ?? key;
}
