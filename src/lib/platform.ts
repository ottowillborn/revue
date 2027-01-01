/** iPhone/iPad Safari (iPadOS reports itself as a Mac with touch). Other iOS browsers are excluded. */
export function isIosSafari(ua: string, platform = '', maxTouchPoints = 0): boolean {
  const ios = /iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  return ios && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
}

/** The browser extension loads in Chromium browsers on a computer; only Chromium has userAgentData. */
export function canUseExtension(): boolean {
  const ua = (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData;
  return !!ua && !ua.mobile;
}
