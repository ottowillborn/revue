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

/** Whether dotted version `a` comes before `b`. */
export function isOlder(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number)) as [number[], number[]];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d < 0;
  }
  return false;
}
