import type { CamPostFlavor } from '@3da/core';

export type GcodeLintSeverity = 'error' | 'warning';

export type GcodeLintCode =
  | 'G20_INCH_MODE'
  | 'G28_1_FORBIDDEN'
  | 'CANNED_CYCLE_UNSUPPORTED'
  | 'NON_FINITE_NUMBER'
  | 'INVALID_FEED'
  | 'RPM_EXCEEDED'
  | 'MISSING_G21'
  | 'MISSING_M6_MODAL'
  | 'UNSUPPORTED_M6'
  | 'A_AXIS_UNSUPPORTED'
  | 'MISSING_MODAL_AFTER_M6'
  | 'OUT_OF_TRAVEL';

export type GcodeLintIssue = {
  readonly line: number;
  readonly severity: GcodeLintSeverity;
  readonly code: GcodeLintCode;
  readonly message: string;
};

export type GcodeLintOptions = {
  readonly dialect: CamPostFlavor;
  readonly maxSpindleRpm?: number | undefined;
  readonly strictModalAfterM6?: boolean | undefined;
  readonly travelLimitsMm?:
    { readonly x: number; readonly y: number; readonly z: number } | undefined;
};

export type GcodeLintResult = {
  readonly ok: boolean;
  readonly issues: readonly GcodeLintIssue[];
};

const CANNED_CYCLE_RE = /\bG0*(?:73|8[0-9])\b/;

function stripComments(rawLine: string): string {
  const noParens = rawLine.replace(/\([^)]*\)/g, ' ');
  const semiIdx = noParens.indexOf(';');
  const trimmed = semiIdx >= 0 ? noParens.slice(0, semiIdx) : noParens;
  return trimmed.trim().toUpperCase();
}

function parseWordNumbers(code: string, letter: string): number[] {
  const re = new RegExp(`\\b${letter}(-?(?:\\d+\\.?\\d*|\\.\\d+))`, 'g');
  const out: number[] = [];
  let match = re.exec(code);
  while (match) {
    out.push(Number(match[1]));
    match = re.exec(code);
  }
  return out;
}

type LintState = {
  hasG21: boolean;
  modalFeed: number | null;
  modalMotion: number;
  hasMotion: boolean;
  awaitingModalAfterM6: boolean;
  m6Line: number;
  postM6G21: boolean;
  postM6G90: boolean;
  postM6G17: boolean;
  postM6G94: boolean;
  postM6Wcs: boolean;
};

function trackPostM6Modal(
  code: string,
  lineNum: number,
  opts: GcodeLintOptions,
  state: LintState,
  issues: GcodeLintIssue[],
): void {
  const isAirOrStrict = opts.dialect === 'carvera-air' || opts.strictModalAfterM6 === true;
  if (!isAirOrStrict) return;
  if (/\bM0*6\b/.test(code) && (state.hasMotion || opts.strictModalAfterM6 === true)) {
    state.awaitingModalAfterM6 = true;
    state.m6Line = lineNum;
    state.postM6G21 = false;
    state.postM6G90 = false;
    state.postM6G17 = false;
    state.postM6G94 = false;
    state.postM6Wcs = false;
  }
  if (!state.awaitingModalAfterM6) return;
  if (/\bG0*21\b/.test(code)) state.postM6G21 = true;
  if (/\bG0*90\b/.test(code)) state.postM6G90 = true;
  if (/\bG0*17\b/.test(code)) state.postM6G17 = true;
  if (/\bG0*94\b/.test(code)) state.postM6G94 = true;
  if (/\bG0*5[4-9](?:\.[1-3])?\b/.test(code)) state.postM6Wcs = true;
  if (/\bG0*[0-3]\b/.test(code) && /\b[XYZ]-?(?:\d+\.?\d*|\.\d+)/.test(code)) {
    const complete =
      state.postM6G21 && state.postM6G90 && state.postM6G17 && state.postM6G94 && state.postM6Wcs;
    if (!complete) {
      issues.push({
        line: state.m6Line,
        severity: 'error',
        code: 'MISSING_MODAL_AFTER_M6',
        message:
          'Tool change M6 must restate G21 G90 G17 G94 and active WCS (G54-G59.3) before motion.',
      });
    }
    state.awaitingModalAfterM6 = false;
  }
}

function checkLineTokens(
  code: string,
  lineNum: number,
  opts: GcodeLintOptions,
  maxRpm: number,
  state: LintState,
  issues: GcodeLintIssue[],
): void {
  if (/\b[A-Z]?-?(?:NAN|INFINITY)\b/.test(code)) {
    issues.push({
      line: lineNum,
      severity: 'error',
      code: 'NON_FINITE_NUMBER',
      message: 'Non-finite number (NaN/Infinity) detected in G-code.',
    });
  }
  if (/\bG0*20\b/.test(code)) {
    issues.push({
      line: lineNum,
      severity: 'error',
      code: 'G20_INCH_MODE',
      message: 'G20 inch mode is forbidden; post enforces millimetres (G21).',
    });
  }
  if (/\bG0*21\b/.test(code)) state.hasG21 = true;
  if (/\bG28\.1\b/.test(code)) {
    issues.push({
      line: lineNum,
      severity: 'error',
      code: 'G28_1_FORBIDDEN',
      message: 'G28.1 is forbidden on Carvera/GRBL posts.',
    });
  }
  const isGrblLike =
    opts.dialect === 'grbl' ||
    opts.dialect === 'xtool-d1-pro' ||
    opts.dialect === 'xtool-d1-pro-ext' ||
    opts.dialect === 'diode-laser-grbl';
  if ((opts.dialect === 'carvera-air' || isGrblLike) && CANNED_CYCLE_RE.test(code)) {
    issues.push({
      line: lineNum,
      severity: 'error',
      code: 'CANNED_CYCLE_UNSUPPORTED',
      message: `Canned cycle is not supported on ${opts.dialect}; expand to G0/G1 moves.`,
    });
  }
  if (isGrblLike && /\bM0*6\b/.test(code)) {
    issues.push({
      line: lineNum,
      severity: 'error',
      code: 'UNSUPPORTED_M6',
      message: `M6 tool change is not supported on ${opts.dialect}.`,
    });
  }
  if (isGrblLike && /\bA-?(?:\d+\.?\d*|\.\d+)/.test(code)) {
    issues.push({
      line: lineNum,
      severity: 'error',
      code: 'A_AXIS_UNSUPPORTED',
      message: `A-axis rotary moves are not supported on ${opts.dialect}.`,
    });
  }
  for (const rpm of parseWordNumbers(code, 'S')) {
    if (rpm > maxRpm) {
      issues.push({
        line: lineNum,
        severity: 'error',
        code: 'RPM_EXCEEDED',
        message: `Spindle speed S${String(rpm)} exceeds max ${String(maxRpm)} RPM.`,
      });
    }
  }
  checkFeedAndMotion(code, lineNum, state, issues);
  trackPostM6Modal(code, lineNum, opts, state, issues);
  if (/\b[XYZ]-?(?:\d+\.?\d*|\.\d+)/.test(code)) state.hasMotion = true;
  checkTravelLimits(code, lineNum, opts.travelLimitsMm, issues);
}

function checkFeedAndMotion(
  code: string,
  lineNum: number,
  state: LintState,
  issues: GcodeLintIssue[],
): void {
  const feeds = parseWordNumbers(code, 'F');
  for (const f of feeds) {
    if (!Number.isFinite(f) || f <= 0) {
      issues.push({
        line: lineNum,
        severity: 'error',
        code: 'INVALID_FEED',
        message: `Feed rate F${String(f)} must be > 0.`,
      });
    } else {
      state.modalFeed = f;
    }
  }
  const gCodes = parseWordNumbers(code, 'G');
  for (const g of gCodes) {
    if (g === 0 || g === 1 || g === 2 || g === 3) state.modalMotion = g;
  }
  const hasAxisMove = /\b[XYZ]-?(?:\d+\.?\d*|\.\d+)/.test(code);
  const isFeedMotion =
    state.modalMotion === 1 || state.modalMotion === 2 || state.modalMotion === 3;
  if (hasAxisMove && isFeedMotion && (state.modalFeed === null || state.modalFeed <= 0)) {
    issues.push({
      line: lineNum,
      severity: 'error',
      code: 'INVALID_FEED',
      message: 'Cutting move executed without a valid positive feed rate.',
    });
  }
}

function checkTravelLimits(
  code: string,
  lineNum: number,
  limits: GcodeLintOptions['travelLimitsMm'],
  issues: GcodeLintIssue[],
): void {
  if (!limits) return;
  const axes: Array<readonly ['X' | 'Y' | 'Z', number]> = [
    ['X', limits.x],
    ['Y', limits.y],
    ['Z', limits.z],
  ];
  for (const [axis, maxAbs] of axes) {
    for (const val of parseWordNumbers(code, axis)) {
      if (Math.abs(val) > maxAbs + 1e-4) {
        issues.push({
          line: lineNum,
          severity: 'warning',
          code: 'OUT_OF_TRAVEL',
          message: `Axis ${axis}${val.toFixed(3)} exceeds ±${String(maxAbs)} mm travel envelope.`,
        });
      }
    }
  }
}

/** Dry-run G-code safety linter checking mm-only, forbidden G28.1, canned cycles, feeds, RPM, and NaN. */
export function lintCamGcode(gcode: string, options: GcodeLintOptions): GcodeLintResult {
  const issues: GcodeLintIssue[] = [];
  const isLaser =
    options.dialect === 'xtool-d1-pro' ||
    options.dialect === 'xtool-d1-pro-ext' ||
    options.dialect === 'diode-laser-grbl';
  const maxRpm =
    options.maxSpindleRpm ?? (options.dialect === 'carvera-air' ? 13_000 : isLaser ? 1000 : 30_000);
  const state: LintState = {
    hasG21: false,
    modalFeed: null,
    modalMotion: 0,
    hasMotion: false,
    awaitingModalAfterM6: false,
    m6Line: 0,
    postM6G21: false,
    postM6G90: false,
    postM6G17: false,
    postM6G94: false,
    postM6Wcs: false,
  };
  const lines = gcode.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const code = stripComments(lines[i] ?? '');
    if (!code || code === '%') continue;
    checkLineTokens(code, i + 1, options, maxRpm, state, issues);
  }

  if (!state.hasG21) {
    issues.push({
      line: 1,
      severity: 'error',
      code: 'MISSING_G21',
      message: 'Program is missing G21 (millimetres) modal header.',
    });
  }

  const hasError = issues.some((issue) => issue.severity === 'error');
  return { ok: !hasError, issues };
}
