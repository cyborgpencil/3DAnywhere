/** Complex number in rectangular form (`re + j*im`). */
export type Complex = {
  readonly re: number;
  readonly im: number;
};

export function cAdd(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function cSub(a: Complex, b: Complex): Complex {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function cMul(a: Complex, b: Complex): Complex {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}

export function cDiv(a: Complex, b: Complex): Complex {
  const denom = b.re * b.re + b.im * b.im;
  if (denom < 1e-30) return { re: 0, im: 0 };
  return { re: (a.re * b.re + a.im * b.im) / denom, im: (a.im * b.re - a.re * b.im) / denom };
}

export function cAbs(a: Complex): number {
  return Math.hypot(a.re, a.im);
}

export function cArgDeg(a: Complex): number {
  return (Math.atan2(a.im, a.re) * 180) / Math.PI;
}

/** Solves `A * x = b` for real dense matrix `A` using Gaussian elimination with partial pivoting. */
export function solveRealLinear(
  matrix: readonly (readonly number[])[],
  rhs: readonly number[],
): number[] {
  const n = rhs.length;
  const a = matrix.map((row) => [...row]);
  const b = [...rhs];
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let pivotMag = Math.abs(a[col]?.[col] ?? 0);
    for (let r = col + 1; r < n; r += 1) {
      const mag = Math.abs(a[r]?.[col] ?? 0);
      if (mag > pivotMag) {
        pivotMag = mag;
        pivotRow = r;
      }
    }
    if (pivotMag < 1e-18) {
      const row = a[col];
      if (row) row[col] = 1e-12;
      continue;
    }
    if (pivotRow !== col) {
      const tmpRow = a[col];
      const pivRow = a[pivotRow];
      if (tmpRow && pivRow) {
        a[col] = pivRow;
        a[pivotRow] = tmpRow;
      }
      const tmpB = b[col] ?? 0;
      b[col] = b[pivotRow] ?? 0;
      b[pivotRow] = tmpB;
    }
    const diag = a[col]?.[col] ?? 1;
    for (let r = col + 1; r < n; r += 1) {
      const factor = (a[r]?.[col] ?? 0) / diag;
      const target = a[r];
      const src = a[col];
      if (!target || !src) continue;
      for (let k = col; k < n; k += 1) {
        target[k] = (target[k] ?? 0) - factor * (src[k] ?? 0);
      }
      b[r] = (b[r] ?? 0) - factor * (b[col] ?? 0);
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r -= 1) {
    let sum = b[r] ?? 0;
    const row = a[r];
    if (row) {
      for (let k = r + 1; k < n; k += 1) {
        sum -= (row[k] ?? 0) * (x[k] ?? 0);
      }
    }
    const diag = row?.[r] ?? 1;
    x[r] = Math.abs(diag) > 1e-18 ? sum / diag : 0;
  }
  return x;
}

/** Solves complex dense `A * x = b` using Gaussian elimination with partial pivoting. */
export function solveComplexLinear(
  matrix: readonly (readonly Complex[])[],
  rhs: readonly Complex[],
): Complex[] {
  const n = rhs.length;
  const a = matrix.map((row) => row.map((v) => ({ re: v.re, im: v.im })));
  const b = rhs.map((v) => ({ re: v.re, im: v.im }));
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let pivotMag = cAbs(a[col]?.[col] ?? { re: 0, im: 0 });
    for (let r = col + 1; r < n; r += 1) {
      const mag = cAbs(a[r]?.[col] ?? { re: 0, im: 0 });
      if (mag > pivotMag) {
        pivotMag = mag;
        pivotRow = r;
      }
    }
    if (pivotMag < 1e-18) {
      const row = a[col];
      if (row) row[col] = { re: 1e-12, im: 0 };
      continue;
    }
    if (pivotRow !== col) {
      const tmpRow = a[col];
      const pivRow = a[pivotRow];
      if (tmpRow && pivRow) {
        a[col] = pivRow;
        a[pivotRow] = tmpRow;
      }
      const tmpB = b[col] ?? { re: 0, im: 0 };
      b[col] = b[pivotRow] ?? { re: 0, im: 0 };
      b[pivotRow] = tmpB;
    }
    const diag = a[col]?.[col] ?? { re: 1, im: 0 };
    for (let r = col + 1; r < n; r += 1) {
      const factor = cDiv(a[r]?.[col] ?? { re: 0, im: 0 }, diag);
      const target = a[r];
      const src = a[col];
      if (!target || !src) continue;
      for (let k = col; k < n; k += 1) {
        target[k] = cSub(target[k] ?? { re: 0, im: 0 }, cMul(factor, src[k] ?? { re: 0, im: 0 }));
      }
      b[r] = cSub(b[r] ?? { re: 0, im: 0 }, cMul(factor, b[col] ?? { re: 0, im: 0 }));
    }
  }
  const x: Complex[] = new Array<Complex>(n).fill({ re: 0, im: 0 });
  for (let r = n - 1; r >= 0; r -= 1) {
    let sum = b[r] ?? { re: 0, im: 0 };
    const row = a[r];
    if (row) {
      for (let k = r + 1; k < n; k += 1) {
        sum = cSub(sum, cMul(row[k] ?? { re: 0, im: 0 }, x[k] ?? { re: 0, im: 0 }));
      }
    }
    x[r] = cDiv(sum, row?.[r] ?? { re: 1, im: 0 });
  }
  return x;
}
