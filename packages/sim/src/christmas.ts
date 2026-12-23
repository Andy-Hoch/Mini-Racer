/**
 * The Christmas present: from December 24 to 26 every track is open and every
 * car can be raced. Cars not bought yet come without tuning.
 */

const DAYS = ["12/24", "12/25", "12/26"];
/** The same three days for everybody, no matter which time zone server and browser run in. */
const BERLIN = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", month: "numeric", day: "numeric" });

export function isChristmas(at: number = Date.now()): boolean {
  return DAYS.includes(BERLIN.format(at));
}
