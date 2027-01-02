import React from "react";
import type { CutOffCity } from "../rules/bankruptcy";

/** "Chicago", "Chicago or Des Moines", "Chicago, Des Moines or Omaha". */
function either(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/**
 * Where an engine must go from each city a bankruptcy cuts off, in one line for cities with the same
 * answer. The app doesn't know where engines are, so the player moves them.
 */
export function EngineMoves({ cutOff }: { cutOff: readonly CutOffCity[] }): React.ReactElement {
  const byAnswer = new Map<string, string[]>();
  for (const { city, nearest } of cutOff) {
    const to = either(nearest);
    byAnswer.set(to, [...(byAnswer.get(to) ?? []), city]);
  }
  return (
    <>
      {[...byAnswer].map(([to, from]) => (
        <p key={to} className="sheet__note">
          An engine in {either(from)} must move to {to}.
        </p>
      ))}
    </>
  );
}
