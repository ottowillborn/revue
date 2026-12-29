import type { Transition } from 'motion/react';

/** Snappy spring that settles well under 250 ms. */
export const SPRING: Transition = { type: 'spring', stiffness: 700, damping: 50, mass: 0.6 };
/** Slight overshoot for small pop-ins (badges). */
export const POP: Transition = { type: 'spring', stiffness: 900, damping: 30, mass: 0.5 };
