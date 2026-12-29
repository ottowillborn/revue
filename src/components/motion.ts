import type { Transition } from 'motion/react';

// Settling times (to 1%): SPRING is near-critically damped (ζ≈1.04, ωn≈42/s)
// and settles in ~160 ms; POP (ζ≈0.71) overshoots slightly and settles in ~140 ms.
// Both stay under the 250 ms budget, and motion retargets them mid-flight.
export const SPRING: Transition = { type: 'spring', stiffness: 900, damping: 44, mass: 0.5 };
export const POP: Transition = { type: 'spring', stiffness: 900, damping: 30, mass: 0.5 };
