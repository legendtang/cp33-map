import type { LiveWork } from '../types';

/**
 * Calibrated from live CPP allBenZi.do CP33 circle samples (Dec 2026):
 * - CP33 prep works start around Oct 2026 (doujinshiID ~1,890,000+), Aug 2026 (~1,815,000)
 * - Older 2025 works sit around doujinshiID ~1,480,000-1,600,000, unless cover was re-uploaded in 2026-09..12
 * - saleStatus === 2 means explicitly 完售/切了 on CPP
 */
const RECENT_ID_FLOOR = 1840000;
const CP33_KEYWORD_RE = /\bcp\s*33\b|comicup\s*33/i;

export function parseCoverYearMonth(coverUrl: string): { year: number; month: number } | null {
  const m = (coverUrl || '').match(/\/upload\/(\d{4})\/(\d{1,2})\//);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  return { year, month };
}

export function isExplicitCp33Work(work: LiveWork): boolean {
  return (
    CP33_KEYWORD_RE.test(work.name) ||
    CP33_KEYWORD_RE.test(work.intro) ||
    work.tags.some((t) => CP33_KEYWORD_RE.test(t))
  );
}

/** True when a work is officially registered under CP33, tagged CP33, OR created/updated in the CP33 prep window */
export function isCp33RecentWork(work: LiveWork): boolean {
  if (work.confirmedCp33 === true) return work.saleStatus !== 2;
  if (isExplicitCp33Work(work)) return true;
  if (work.saleStatus === 2) return false;
  const ym = parseCoverYearMonth(work.cover);
  if (ym && (ym.year > 2026 || (ym.year === 2026 && ym.month >= 9))) {
    return true;
  }
  if (work.id >= RECENT_ID_FLOOR) {
    return true;
  }
  return false;
}

export interface WorkFreshnessBadge {
  kind: 'cp33' | 'soldout' | 'old';
  label: string;
}

export function getWorkFreshnessBadge(work: LiveWork): WorkFreshnessBadge | null {
  if (work.saleStatus === 2) {
    return { kind: 'soldout', label: '已完售' };
  }
  if (work.source === 'sample') {
    return { kind: 'cp33', label: 'CP33试阅' };
  }
  if (work.confirmedCp33 === true) {
    return { kind: 'cp33', label: 'CP33参展' };
  }
  if (isExplicitCp33Work(work)) {
    return { kind: 'cp33', label: 'CP33' };
  }
  if (!isCp33RecentWork(work)) {
    const ym = parseCoverYearMonth(work.cover);
    return {
      kind: 'old',
      label: ym && ym.year <= 2025 ? `${ym.year}旧刊` : '往届旧刊',
    };
  }
  return null;
}
