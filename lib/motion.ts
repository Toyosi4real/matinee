/** Whether somebody has asked their device for less motion. Things that move by themselves then stay still. */
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches
