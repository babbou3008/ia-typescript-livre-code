// True when `version` ("26.13.1") is at least `minimum` ([22, 18]).
export function isRecentEnough(version: string, minimum: [number, number]): boolean {
  const [major, minor] = version.split(".").map(Number);
  return major > minimum[0] || (major === minimum[0] && minor >= minimum[1]);
}
