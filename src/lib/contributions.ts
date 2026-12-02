// Monthly investments without deposit terms (SIP, PPF, ...): an amount that
// goes in on the same day each month. Snapshot figures are derived from it,
// never stored. FD/RD use their terms instead (src/lib/deposits.ts).

import { addMonthsISO } from "@/lib/deposits";

const NO_CONTRIBUTION_TYPES = ["fd", "rd", "bank"];

export function canContribute(type: string) {
  return !NO_CONTRIBUTION_TYPES.includes(type);
}

export type Contribution = { amount: number; start: string };

export function contributionOf(account: {
  type: string;
  contributionAmount: string | null;
  contributionStart: string | null;
}): Contribution | null {
  const { type, contributionAmount, contributionStart } = account;
  if (!canContribute(type) || !contributionAmount || !contributionStart) return null;
  return { amount: Number(contributionAmount), start: contributionStart };
}

/** Instalments dated after `after` (or from the start when null), up to and including `upTo`. */
export function instalmentsBetween({ start }: Contribution, after: string | null, upTo: string) {
  let count = 0;
  for (let k = 0; ; k++) {
    const date = addMonthsISO(start, k);
    if (date > upTo) return count;
    if (!after || date > after) count++;
  }
}
