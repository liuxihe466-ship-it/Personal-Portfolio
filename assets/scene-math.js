export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const wrap = (value, modulus) => ((value % modulus) + modulus) % modulus;
export const lerp = (start, end, t) => start + (end - start) * t;

export const FACE_STEP = 30;
export const PROJECT_STEP = FACE_STEP * 2;
export const ORBIT_ORIGIN = -FACE_STEP / 2;

export function frameAt(progress, height, compact, portraitMode) {
  const near = compact ? 1.62 : 2.27;
  const remaining = 1 - clamp(progress, 0, 1);
  const framing = remaining * (1 - clamp(portraitMode, 0, 1));
  return {
    scale: 1 + (near - 1) * framing,
    offset: (compact ? .15 : .29) * height * framing,
    copyOpacity: Math.max(clamp(progress, 0, 1), portraitMode),
    copyOffset: framing * (compact ? 22 : 40),
  };
}

export function orbitProject(angle, projectCount) {
  return wrap(Math.round((ORBIT_ORIGIN - angle) / PROJECT_STEP), projectCount);
}

export function projectAngle(angle, projectIndex, projectCount) {
  const interval = PROJECT_STEP * projectCount;
  const base = ORBIT_ORIGIN - PROJECT_STEP * projectIndex;
  return base + Math.round((angle - base) / interval) * interval;
}
