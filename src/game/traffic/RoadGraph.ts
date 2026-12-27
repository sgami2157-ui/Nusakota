import { RoadDirection } from './TrafficConfig';

export interface RoadNode {
  key: string;
  x: number;
  y: number;
  rawMask: number;
  validMask: number;
  isBridge: boolean;
  degree: number;
  isIsolated: boolean;
  isDeadEnd: boolean;
  isIntersection: boolean;
  componentId: number;
  neighbors: RoadEdge[];
}

export interface RoadEdge {
  fromKey: string;
  toKey: string;
  toX: number;
  toY: number;
  direction: RoadDirection;
  isBridgeEdge: boolean;
}

export interface InvalidRoadConnection {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  direction: RoadDirection;
  reason: 'non_reciprocal' | 'missing_neighbor_road' | 'out_of_bounds';
}

export interface RoadComponent {
  id: number;
  nodeKeys: string[];
  hasBridge: boolean;
}

export interface RoadGraph {
  size: number;
  nodes: Map<string, RoadNode>;
  components: RoadComponent[];
  isolatedKeys: string[];
  deadEndKeys: string[];
  intersectionKeys: string[];
  bridgeKeys: string[];
  invalidConnections: InvalidRoadConnection[];
  edgeCount: number; // undirected validated edge pairs
  signature: string;
}

export function roadNodeKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function createEmptyRoadGraph(size: number, signature = ''): RoadGraph {
  return {
    size,
    nodes: new Map(),
    components: [],
    isolatedKeys: [],
    deadEndKeys: [],
    intersectionKeys: [],
    bridgeKeys: [],
    invalidConnections: [],
    edgeCount: 0,
    signature,
  };
}
