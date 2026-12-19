import { CleanLanding } from "../components/clean/Landing";

/**
 * Clean (desktop): the landing users see first. The latest scan of every indexed location, summed into what can be
 * freed, with one Review results action. Lifetime stats live in Settings; Storage Analytics is URL-only.
 */
export function LiveOverview() {
  return <CleanLanding />;
}
