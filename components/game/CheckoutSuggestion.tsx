import React, { useMemo } from 'react';
import { GameMode, Match } from '../../types';
import checkoutVariations from '../../data/checkout-variations.json';

interface CheckoutSuggestionProps {
  activeMatch: Match | null;
}

export const CheckoutSuggestion: React.FC<CheckoutSuggestionProps> = ({ activeMatch }) => {
  const suggestion = useMemo(() => {
    if (!activeMatch) return null;
    if (activeMatch.mode === GameMode.CRICKET) return null;

    const currentPlayer = activeMatch.players[activeMatch.currentTurnIndex];
    if (!currentPlayer) return null;

    const remaining = currentPlayer.currentScore;
    if (remaining <= 1) return null;

    const key = String(remaining);
    const sequence = (checkoutVariations as Record<string, string[]>)[key];

    if (!sequence || sequence.length === 0) return null;

    // Respect how many darts are left in the current turn.
    // Example: if the checkout line requires 3 darts (e.g. 121 -> T19, 14, Bull)
    // but only 1–2 darts remain in this turn, don't show an impossible checkout.
    const maxDartsPerTurn = 3;
    const dartsUsed = activeMatch.currentTurnHits.length;
    const dartsLeft = Math.max(0, maxDartsPerTurn - dartsUsed);
    if (dartsLeft < sequence.length) return null;

    return { remaining, sequence };
  }, [activeMatch]);

  if (!suggestion) return null;

  return (
    <div className="flex justify-center mb-2">
      <div className="inline-flex flex-wrap items-center gap-2 px-3 py-2 rounded-full bg-amber-50 dark:bg-amber-900/40 text-xs sm:text-sm text-amber-800 dark:text-amber-200 shadow-sm">
        <div className="flex flex-wrap gap-1">
          {suggestion.sequence.map((dart, idx) => (
            <span
              key={`${dart}-${idx}`}
              className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-800 text-[0.65rem] sm:text-xs font-semibold"
            >
              {dart}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

