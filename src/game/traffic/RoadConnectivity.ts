import { CityState, Tile } from '../types';
import { getRoadMask, getTile } from '../simulation';
import {
  RoadComponent,
  RoadGraph,
  RoadNode,
  roadNodeKey,
  InvalidRoadConnection,
} from './RoadGraph';
import { ROAD_DIRECTIONS } from './TrafficConfig';

export type RoadMaskProvider = (state: CityState, x: number, y: number) => number;

/**
 * Computes a compact deterministic signature of road layout & masks so RoadNetwork
 * rebuilds only when road tiles, bridges, or connectivity masks actually change.
 */
export function computeRoadLayoutSignature(
  state: CityState,
  maskProvider: RoadMaskProvider = getRoadMask
): string {
  const parts: string[] = [String(state.size)];
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      const tile = state.tiles[y][x];
      if (tile.building !== 'road') continue;
      const mask = maskProvider(state, x, y) & 15;
      const bFlag = tile.terrain === 'water' ? 'B' : 'L';
      parts.push(`${x},${y}:${mask}${bFlag}`);
    }
  }
  return parts.join(';');
}

/**
 * Checks whether a tile is a valid navigable road node (including bridges over water).
 */
export function isRoadTile(tile: Tile | null): boolean {
  return tile !== null && tile.building === 'road';
}

/**
 * Builds a validated RoadGraph from authoritative CityState.
 *
 * Reciprocal connection rule:
 *   An edge A -> B in direction `dir` is valid ONLY if:
 *   1. B is in bounds and is a road tile (including valid bridge on water).
 *   2. A's mask includes `dir.bit`.
 *   3. B's mask includes `dir.oppositeBit`.
 *
 * Any declared one-way / mismatched / dangling bit is recorded in `invalidConnections`
 * and excluded from navigable edges so vehicles never cross disconnected boundaries.
 */
export function buildRoadGraph(
  state: CityState,
  maskProvider: RoadMaskProvider = getRoadMask,
  precomputedSignature?: string
): RoadGraph {
  const nodes = new Map<string, RoadNode>();
  const invalidConnections: InvalidRoadConnection[] = [];
  const isolatedKeys: string[] = [];
  const deadEndKeys: string[] = [];
  const intersectionKeys: string[] = [];
  const bridgeKeys: string[] = [];

  // Pass 1: Collect all road nodes (land roads + bridges over water)
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      const tile = state.tiles[y][x];
      if (!isRoadTile(tile)) continue;

      const key = roadNodeKey(x, y);
      const rawMask = maskProvider(state, x, y) & 15;
      const isBridge = tile.terrain === 'water';

      nodes.set(key, {
        key,
        x,
        y,
        rawMask,
        validMask: 0,
        isBridge,
        degree: 0,
        isIsolated: false,
        isDeadEnd: false,
        isIntersection: false,
        componentId: -1,
        neighbors: [],
      });

      if (isBridge) {
        bridgeKeys.push(key);
      }
    }
  }

  // Pass 2: Validate reciprocal orthogonal edges
  let directedEdgeCount = 0;
  for (const node of nodes.values()) {
    for (const d of ROAD_DIRECTIONS) {
      if ((node.rawMask & d.bit) === 0) continue;

      const nx = node.x + d.dx;
      const ny = node.y + d.dy;
      const neighborTile = getTile(state, nx, ny);

      if (!neighborTile) {
        invalidConnections.push({
          fromX: node.x,
          fromY: node.y,
          toX: nx,
          toY: ny,
          direction: d.dir,
          reason: 'out_of_bounds',
        });
        continue;
      }

      if (!isRoadTile(neighborTile)) {
        invalidConnections.push({
          fromX: node.x,
          fromY: node.y,
          toX: nx,
          toY: ny,
          direction: d.dir,
          reason: 'missing_neighbor_road',
        });
        continue;
      }

      const neighborNode = nodes.get(roadNodeKey(nx, ny))!;
      const neighborAccepts = (neighborNode.rawMask & d.oppositeBit) !== 0;

      if (!neighborAccepts) {
        invalidConnections.push({
          fromX: node.x,
          fromY: node.y,
          toX: nx,
          toY: ny,
          direction: d.dir,
          reason: 'non_reciprocal',
        });
        continue;
      }

      node.validMask |= d.bit;
      node.neighbors.push({
        fromKey: node.key,
        toKey: neighborNode.key,
        toX: neighborNode.x,
        toY: neighborNode.y,
        direction: d.dir,
        isBridgeEdge: node.isBridge || neighborNode.isBridge,
      });
      directedEdgeCount++;
    }

    node.degree = node.neighbors.length;
    node.isIsolated = node.degree === 0;
    node.isDeadEnd = node.degree === 1;
    node.isIntersection = node.degree >= 3;

    if (node.isIsolated) isolatedKeys.push(node.key);
    else if (node.isDeadEnd) deadEndKeys.push(node.key);
    else if (node.isIntersection) intersectionKeys.push(node.key);
  }

  // Pass 3: Detect connected components via BFS over validated reciprocal edges
  const components: RoadComponent[] = [];
  let nextCompId = 0;

  for (const startNode of nodes.values()) {
    if (startNode.componentId !== -1) continue;

    const compId = nextCompId++;
    const queue: RoadNode[] = [startNode];
    const compKeys: string[] = [];
    let hasBridge = false;
    startNode.componentId = compId;

    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      compKeys.push(cur.key);
      if (cur.isBridge) hasBridge = true;

      for (const edge of cur.neighbors) {
        const next = nodes.get(edge.toKey);
        if (next && next.componentId === -1) {
          next.componentId = compId;
          queue.push(next);
        }
      }
    }

    components.push({ id: compId, nodeKeys: compKeys, hasBridge });
  }

  return {
    size: state.size,
    nodes,
    components,
    isolatedKeys,
    deadEndKeys,
    intersectionKeys,
    bridgeKeys,
    invalidConnections,
    edgeCount: Math.floor(directedEdgeCount / 2),
    signature: precomputedSignature ?? computeRoadLayoutSignature(state, maskProvider),
  };
}
