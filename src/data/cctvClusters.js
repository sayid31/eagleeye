// Pure proximity clustering of CCTV cameras in screen space, the icon/pin mode
// rule and the fly-to target of a cluster click. No Cesium, no layer state.

import {
  CCTV_CLUSTER_FLIGHT_MIN_ALTITUDE_M,
  CCTV_CLUSTER_FLIGHT_PROGRESS,
  CCTV_CLUSTER_RADIUS_PX,
  CCTV_GROUP_FLIGHT_PADDING,
  CCTV_INDIVIDUAL_ENTER_ALTITUDE_M,
  CCTV_INDIVIDUAL_ENTER_COUNT,
  CCTV_INDIVIDUAL_EXIT_ALTITUDE_M,
  CCTV_INDIVIDUAL_EXIT_COUNT,
} from './cctvConstants.js';
import { bboxExtentKm, lonArc } from './cctvGrouping.js';

const DEFAULT_FOV_RAD = Math.PI / 3;
const DEFAULT_VIEWPORT_PX = 800;
const METRES_PER_DEG = 111_320;
// Cell coordinates are packed into one number; this keeps negatives positive.
const CELL_OFFSET = 1 << 20;
const CELL_STRIDE = 1 << 22;
const MAX_FLIGHT_STEPS = 40;

const cellKey = (cx, cy) => (cx + CELL_OFFSET) * CELL_STRIDE + (cy + CELL_OFFSET);

/**
 * Greedy leader clustering on a grid (cell = radius, so a point only checks its
 * 3x3 cells: linear, no N^2). A point joins the first cluster whose leader lies
 * within `radiusPx`, else it leads a new one. Previous leaders are considered
 * first, so a pin keeps its identity (leader camera) while the view pans.
 * @param {Array<{id: string, x: number, y: number}>} points - Screen positions.
 * @param {number} [radiusPx]
 * @param {{has: (id: string) => boolean}|null} [previousLeaders]
 * @returns {Array<{leader: number, members: number[]}>} Indices into `points`; a partition.
 */
export function clusterScreenPoints(points, radiusPx = CCTV_CLUSTER_RADIUS_PX, previousLeaders = null) {
  const clusters = [];
  const grid = new Map();
  const radiusSq = radiusPx * radiusPx;
  const place = (i) => {
    const { x, y } = points[i];
    const cx = Math.floor(x / radiusPx);
    const cy = Math.floor(y / radiusPx);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const bucket = grid.get(cellKey(cx + dx, cy + dy));
        if (!bucket) continue;
        for (const cluster of bucket) {
          const leader = points[cluster.leader];
          if ((leader.x - x) ** 2 + (leader.y - y) ** 2 < radiusSq) {
            cluster.members.push(i);
            return;
          }
        }
      }
    }
    const cluster = { leader: i, members: [i] };
    clusters.push(cluster);
    const key = cellKey(cx, cy);
    const bucket = grid.get(key);
    if (bucket) bucket.push(cluster);
    else grid.set(key, [cluster]);
  };
  const isLeader = (i) => Boolean(previousLeaders?.has(points[i].id));
  for (let i = 0; i < points.length; i += 1) if (isLeader(i)) place(i);
  for (let i = 0; i < points.length; i += 1) if (!isLeader(i)) place(i);
  return clusters;
}

/**
 * Whether the layer shows individual camera icons (true) or cluster pins (false).
 * Icons: few cameras in view, or the camera is low. Back to pins only when BOTH
 * more cameras are in view AND the camera is higher; in between nothing changes.
 * @param {boolean} wasIndividual - Mode before this check.
 * @param {number} altitudeM
 * @param {number} inViewCount - Cameras inside the viewport.
 * @returns {boolean}
 */
export function nextIndividualMode(wasIndividual, altitudeM, inViewCount) {
  if (!Number.isFinite(altitudeM)) return Boolean(wasIndividual);
  if (altitudeM < CCTV_INDIVIDUAL_ENTER_ALTITUDE_M || inViewCount <= CCTV_INDIVIDUAL_ENTER_COUNT) return true;
  if (altitudeM >= CCTV_INDIVIDUAL_EXIT_ALTITUDE_M && inViewCount > CCTV_INDIVIDUAL_EXIT_COUNT) return false;
  return Boolean(wasIndividual);
}

function localPoints(members, centre, pxPerM) {
  const cosLat = Math.cos((centre.lat * Math.PI) / 180);
  return members.map((member, index) => {
    const dLon = ((((member.lon - centre.lon) + 180) % 360) + 360) % 360 - 180;
    return { id: String(index), x: dLon * cosLat * METRES_PER_DEG * pxPerM, y: (member.lat - centre.lat) * METRES_PER_DEG * pxPerM };
  });
}

/**
 * Number of sub-clusters the members form when viewed straight down from `altitudeM`.
 * @param {Array<{lat: number, lon: number}>} members
 * @param {number} altitudeM
 * @param {{fovRad?: number, viewportPx?: number, radiusPx?: number}} [view]
 * @returns {number}
 */
export function subClusterCount(members, altitudeM, { fovRad = DEFAULT_FOV_RAD, viewportPx = DEFAULT_VIEWPORT_PX, radiusPx = CCTV_CLUSTER_RADIUS_PX } = {}) {
  const arc = lonArc(members.map((member) => member.lon));
  const lats = members.map((member) => member.lat);
  const centre = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lon: arc.mid };
  const pxPerM = viewportPx / (2 * altitudeM * Math.tan(fovRad / 2));
  return clusterScreenPoints(localPoints(members, centre, pxPerM), radiusPx).length;
}

/**
 * Pose a cluster click flies to: its box centre, straight down, at the highest
 * altitude that (a) fits the padded box, (b) is at most `CCTV_CLUSTER_FLIGHT_PROGRESS`
 * of the current altitude (so every click makes progress) and (c) shows the
 * members as at least two sub-clusters. Members that never separate (identical
 * coordinates) end at the floor, below the icon altitude.
 * @param {Array<{lat: number, lon: number}>} members - Cameras of the clicked cluster.
 * @param {{currentAltitudeM: number, fovRad?: number, viewportPx?: number}} view
 * @returns {{lat: number, lon: number, altitudeM: number, final: boolean}} `final`: the target is in icon range or cannot split further.
 */
export function clusterFlightTarget(members, { currentAltitudeM, fovRad = DEFAULT_FOV_RAD, viewportPx = DEFAULT_VIEWPORT_PX }) {
  const arc = lonArc(members.map((member) => member.lon));
  const south = Math.min(...members.map((member) => member.lat));
  const north = Math.max(...members.map((member) => member.lat));
  const { heightKm, widthKm } = bboxExtentKm({ south, north, span: arc.span });
  const fitM = (Math.max(heightKm, widthKm) * 500 * CCTV_GROUP_FLIGHT_PADDING) / Math.tan(fovRad / 2);
  const floor = CCTV_CLUSTER_FLIGHT_MIN_ALTITUDE_M;
  const progressM = Number.isFinite(currentAltitudeM) ? currentAltitudeM * CCTV_CLUSTER_FLIGHT_PROGRESS : Infinity;
  let altitudeM = Math.max(floor, Math.min(fitM, progressM));
  const view = { fovRad, viewportPx };
  let split = members.length > 1 && subClusterCount(members, altitudeM, view) >= 2;
  for (let step = 0; !split && altitudeM > floor && step < MAX_FLIGHT_STEPS; step += 1) {
    altitudeM = Math.max(floor, altitudeM * CCTV_CLUSTER_FLIGHT_PROGRESS);
    split = subClusterCount(members, altitudeM, view) >= 2;
  }
  return { lat: (south + north) / 2, lon: arc.mid, altitudeM, final: !split || altitudeM <= CCTV_INDIVIDUAL_ENTER_ALTITUDE_M };
}
