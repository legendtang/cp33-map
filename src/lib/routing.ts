import type { EntryTicketMode, HallKey, PlannedLeg, PlannedRoute, RouteStop } from '../types';
import { CLOVER_CENTER, ENTRY_PRESETS, HALL_BY_KEY, hallToGlobal, PLAZA_RADIUS, translateBoothCode } from './venue';

// Scale calibration: each NECC hall (1.1H..8.1H) is ~180m long across local x=[846..3516] (span=2670 units).
// Therefore 1 map unit ≈ 0.0674 meters (in both local and global space, since hallToGlobal is rigid rotation + translation).
export const METERS_PER_UNIT = 180 / 2670;
// Average indoor crowded convention walking speed: ~48 meters/min (≈2.9 km/h)
export const WALK_METERS_PER_MIN = 48;

// Adjacent hall pairs sharing a direct inter-hall passage (no need to loop via Central Plaza)
const ADJACENT_PAIRS = new Set([
  '壹-贰', '贰-壹',
  '叁-肆', '肆-叁',
  '伍-陆', '陆-伍',
  '壹-捌', '捌-壹', // East lobby corridor
  '贰-叁', '叁-贰', // North plaza corridor
  '肆-伍', '伍-肆', // West lobby corridor (note: may detour via central plaza during peak exit)
]);

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Build smooth walking polyline between two global points across NECC cloverleaf */
export function buildInterHallPath(
  fromPt: { x: number; y: number },
  toPt: { x: number; y: number },
  fromHall: HallKey | 'ENTRY',
  toHall: HallKey
): Array<{ x: number; y: number }> {
  if (fromHall === toHall) {
    return [fromPt, toPt];
  }
  const toMeta = HALL_BY_KEY[toHall];
  const toGate = hallToGlobal(toHall, toMeta.gatewayLocal);

  if (fromHall === 'ENTRY') {
    const dDirect = dist(fromPt, toGate);
    if (dDirect < 2400) {
      return [fromPt, toGate, toPt];
    }
    // Route through central plaza ring
    const pts = buildCentralArc(fromPt, toGate);
    return [...pts, toPt];
  }

  const fromMeta = HALL_BY_KEY[fromHall];
  const fromGate = hallToGlobal(fromHall, fromMeta.gatewayLocal);

  if (ADJACENT_PAIRS.has(`${fromHall}-${toHall}`)) {
    const mid = {
      x: (fromGate.x + toGate.x) / 2,
      y: (fromGate.y + toGate.y) / 2,
    };
    return [fromPt, fromGate, mid, toGate, toPt];
  }

  // Otherwise route smoothly around Central Plaza ring (radius ~1150)
  const arc = buildCentralArc(fromGate, toGate);
  return [fromPt, ...arc, toPt];
}

function buildCentralArc(
  start: { x: number; y: number },
  end: { x: number; y: number }
): Array<{ x: number; y: number }> {
  const ringR = PLAZA_RADIUS + 180;
  const a1 = Math.atan2(start.y - CLOVER_CENTER, start.x - CLOVER_CENTER);
  const a2 = Math.atan2(end.y - CLOVER_CENTER, end.x - CLOVER_CENTER);
  let delta = a2 - a1;
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;

  const steps = Math.max(2, Math.ceil(Math.abs(delta) / (Math.PI / 10)));
  const pts: Array<{ x: number; y: number }> = [start];
  for (let i = 0; i <= steps; i++) {
    const ang = a1 + (delta * i) / steps;
    pts.push({
      x: CLOVER_CENTER + Math.cos(ang) * ringR,
      y: CLOVER_CENTER + Math.sin(ang) * ringR,
    });
  }
  pts.push(end);
  return pts;
}

function polylineUnits(pts: Array<{ x: number; y: number }>): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += dist(pts[i - 1], pts[i]);
  }
  return total;
}

/** Walking cost between two points (with hall-switch overhead penalty to avoid bouncing back and forth across halls) */
function travelCost(
  fromPt: { x: number; y: number },
  fromHall: HallKey | 'ENTRY',
  toPt: { x: number; y: number },
  toHall: HallKey
): number {
  const pts = buildInterHallPath(fromPt, toPt, fromHall, toHall);
  const raw = polylineUnits(pts);
  if (fromHall === toHall) {
    // Manhattan-ish aisle estimate inside a hall
    return raw * 1.18;
  }
  // Small penalty for switching halls so planner finishes one hall before leaving it
  return raw + 650;
}

/** Optimize stop visit order: group/order halls from entry gate, then optimize within each hall with NN + 2-opt */
export function planRoute(stops: RouteStop[], entryMode: EntryTicketMode): PlannedRoute {
  const entry = ENTRY_PRESETS[entryMode];
  if (stops.length === 0) {
    return {
      entryMode,
      orderedStops: [],
      legs: [],
      totalMeters: 0,
      totalMinutes: 0,
      hallSequence: [],
    };
  }

  // Group stops by hall first (visiting all stops in one hall before walking to another saves huge distance!)
  const byHall = new Map<HallKey, RouteStop[]>();
  for (const s of stops) {
    const arr = byHall.get(s.hall) || [];
    arr.push(s);
    byHall.set(s.hall, arr);
  }

  // Order halls by nearest-neighbor from entry gate, then 2-opt if >= 3 halls
  const hallKeys = Array.from(byHall.keys());
  const hallCentroids = new Map<HallKey, { x: number; y: number }>();
  for (const hk of hallKeys) {
    const arr = byHall.get(hk)!;
    const gx = arr.reduce((sum, s) => sum + hallToGlobal(hk, s).x, 0) / arr.length;
    const gy = arr.reduce((sum, s) => sum + hallToGlobal(hk, s).y, 0) / arr.length;
    hallCentroids.set(hk, { x: gx, y: gy });
  }

  const orderedHalls: HallKey[] = [];
  const remaining = new Set(hallKeys);
  let curPt = entry.globalPoint;
  let curHall: HallKey | 'ENTRY' = 'ENTRY';

  while (remaining.size > 0) {
    let bestH: HallKey | null = null;
    let bestD = Infinity;
    for (const h of remaining) {
      const c = hallCentroids.get(h)!;
      const d = travelCost(curPt, curHall, c, h);
      if (d < bestD) {
        bestD = d;
        bestH = h;
      }
    }
    if (!bestH) break;
    orderedHalls.push(bestH);
    remaining.delete(bestH);
    curPt = hallCentroids.get(bestH)!;
    curHall = bestH;
  }

  // Within each hall, optimize booth order using nearest-neighbor from hall entry + 2-opt
  const orderedStops: RouteStop[] = [];
  for (const hk of orderedHalls) {
    const group = byHall.get(hk)!.slice();
    if (group.length <= 1) {
      orderedStops.push(...group);
      continue;
    }
    const startLocal = HALL_BY_KEY[hk].gatewayLocal;
    const unvisited = group.slice();
    const seq: RouteStop[] = [];
    let ref = startLocal;
    while (unvisited.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < unvisited.length; i++) {
        // Prefer aisle-local walking (vertical along row is cheaper than crossing many rows)
        const dx = Math.abs(unvisited[i].x - ref.x);
        const dy = Math.abs(unvisited[i].y - ref.y);
        const d = dx * 1.15 + dy;
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = unvisited.splice(bestIdx, 1)[0];
      seq.push(next);
      ref = { x: next.x, y: next.y };
    }

    // 2-opt refinement on seq
    let improved = true;
    let iter = 0;
    while (improved && iter < 20) {
      improved = false;
      iter++;
      for (let i = 0; i < seq.length - 2; i++) {
        for (let k = i + 2; k < seq.length; k++) {
          const a = seq[i];
          const b = seq[i + 1];
          const c = seq[k];
          const d = seq[k + 1];
          const before = dist(a, b) + (d ? dist(c, d) : 0);
          const after = dist(a, c) + (d ? dist(b, d) : 0);
          if (after + 1 < before) {
            const rev = seq.slice(i + 1, k + 1).reverse();
            seq.splice(i + 1, k - i, ...rev);
            improved = true;
          }
        }
      }
    }
    orderedStops.push(...seq);
  }

  // Build legs
  const legs: PlannedLeg[] = [];
  let prevGlobal = entry.globalPoint;
  let prevHall: HallKey | 'ENTRY' = 'ENTRY';
  let prevLabel = entry.gateShort;
  let prevLocal: { x: number; y: number } | null = null;

  for (const stop of orderedStops) {
    const targetGlobal = hallToGlobal(stop.hall, { x: stop.x, y: stop.y });
    const sameHall = prevHall === stop.hall;
    const globalPoints = buildInterHallPath(prevGlobal, targetGlobal, prevHall, stop.hall);
    const units = polylineUnits(globalPoints) * (sameHall ? 1.15 : 1.05);
    const distanceMeters = Math.max(15, Math.round(units * METERS_PER_UNIT));
    const minutes = Math.max(1, Math.round(distanceMeters / WALK_METERS_PER_MIN));

    const hallPoints = sameHall && prevLocal
      ? [prevLocal, { x: stop.x, y: stop.y }]
      : [HALL_BY_KEY[stop.hall].gatewayLocal, { x: stop.x, y: stop.y }];

    const hallMeta = HALL_BY_KEY[stop.hall];
    let hint = '';
    if (prevHall === 'ENTRY') {
      hint = `从【${entry.gateShort}】安检入场，直奔 ${hallMeta.fullLabel} → ${translateBoothCode(stop.boothCode, stop.hall)}`;
    } else if (sameHall) {
      hint = `同在 ${hallMeta.shortLabel} 内步行约 ${distanceMeters} 米，前往 ${stop.boothCode}（${stop.shopName || stop.ip}）`;
    } else if (ADJACENT_PAIRS.has(`${prevHall}-${stop.hall}`)) {
      hint = `离开 ${HALL_BY_KEY[prevHall].shortLabel}，经馆间直连通道进入相邻的 ${hallMeta.fullLabel}`;
    } else {
      hint = `离开 ${HALL_BY_KEY[prevHall].shortLabel}，经中央广场环形通道前往 ${hallMeta.fullLabel}`;
    }

    legs.push({
      fromLabel: prevLabel,
      toLabel: `${stop.boothCode} · ${stop.shopName || stop.ip}`,
      fromHall: prevHall,
      toHall: stop.hall,
      distanceMeters,
      minutes,
      sameHall,
      globalPoints,
      hallPoints,
      hint,
    });

    prevGlobal = targetGlobal;
    prevHall = stop.hall;
    prevLabel = stop.boothCode;
    prevLocal = { x: stop.x, y: stop.y };
  }

  const totalMeters = legs.reduce((s, l) => s + l.distanceMeters, 0);
  const totalMinutes = Math.max(1, Math.round(totalMeters / WALK_METERS_PER_MIN));

  return {
    entryMode,
    orderedStops,
    legs,
    totalMeters,
    totalMinutes,
    hallSequence: orderedHalls,
  };
}
