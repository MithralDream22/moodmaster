export type AudioQuality = 'auto' | 'full' | 'light';

/**
 * Phones and tablets: touch-first devices, or anything that says it is
 * mobile. These get the light soundscape engine by default.
 */
export function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;

  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const uaDataMobile =
    (navigator as Navigator & { userAgentData?: { mobile?: boolean } })
      .userAgentData?.mobile === true;
  const touchOnly =
    typeof matchMedia !== 'undefined' &&
    matchMedia('(pointer: coarse)').matches &&
    !matchMedia('(pointer: fine)').matches;

  return uaMobile || uaDataMobile || touchOnly;
}

export function prefersLightEngine(quality: AudioQuality) {
  return quality === 'light' || (quality === 'auto' && isMobileDevice());
}
