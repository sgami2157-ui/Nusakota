import { CityState } from '../types';
import { getRoadMask } from '../simulation';
import {
  buildRoadGraph,
  computeRoadLayoutSignature,
  RoadMaskProvider,
} from './RoadConnectivity';
import {
  createEmptyRoadGraph,
  RoadGraph,
  RoadNode,
  roadNodeKey,
} from './RoadGraph';
import { ROAD_DIRECTIONS } from './TrafficConfig';

export interface RoadNetworkDiagnostics {
  version: number;
  nodeCount: number;
  edgeCount: number;
  componentCount: number;
  isolatedCount: number;
  deadEndCount: number;
  intersectionCount: number;
  bridgeCount: number;
  invalidConnectionCount: number;
}

/**
 * Authoritative cached road topology manager.
 *
 * Tracks a monotonically increasing `version` whenever the road layout or
 * reciprocal connectivity changes so Phase 3B route caches and active vehicles
 * can invalidate & reroute deterministically without scanning every frame.
 */
export class RoadNetwork {
  private graph: RoadGraph = createEmptyRoadGraph(0);
  private version = 0;
  private dirty = true;
  private readonly maskProvider: RoadMaskProvider;

  constructor(maskProvider: RoadMaskProvider = getRoadMask) {
    this.maskProvider = maskProvider;
  }

  public getVersion(): number {
    return this.version;
  }

  public getGraph(): RoadGraph {
    return this.graph;
  }

  public getNode(x: number, y: number): RoadNode | undefined {
    return this.graph.nodes.get(roadNodeKey(x, y));
  }

  /**
   * Explicitly mark topology dirty (e.g. after road construction/demolition).
   * Actual rebuild occurs on the next `syncWithCity` or `rebuild` call.
   */
  public invalidate(): void {
    this.dirty = true;
  }

  /**
   * Rebuilds the road graph immediately if forced or if road layout signature changed.
   * Returns true if the graph changed and `version` incremented.
   */
  public syncWithCity(state: CityState, force = false): boolean {
    const signature = computeRoadLayoutSignature(state, this.maskProvider);
    if (!force && !this.dirty && signature === this.graph.signature) {
      return false;
    }

    this.graph = buildRoadGraph(state, this.maskProvider, signature);
    this.version += 1;
    this.dirty = false;
    return true;
  }

  /**
   * Checks whether two road tiles belong to the same reciprocally connected component.
   */
  public areConnected(ax: number, ay: number, bx: number, by: number): boolean {
    const a = this.getNode(ax, ay);
    const b = this.getNode(bx, by);
    if (!a || !b) return false;
    return a.componentId !== -1 && a.componentId === b.componentId;
  }

  /**
   * Finds valid road nodes immediately orthogonal to a building/tile.
   */
  public getAdjacentRoadNodes(x: number, y: number): RoadNode[] {
    const result: RoadNode[] = [];
    for (const d of ROAD_DIRECTIONS) {
      const node = this.getNode(x + d.dx, y + d.dy);
      if (node) result.push(node);
    }
    return result;
  }

  public getDiagnostics(): RoadNetworkDiagnostics {
    return {
      version: this.version,
      nodeCount: this.graph.nodes.size,
      edgeCount: this.graph.edgeCount,
      componentCount: this.graph.components.length,
      isolatedCount: this.graph.isolatedKeys.length,
      deadEndCount: this.graph.deadEndKeys.length,
      intersectionCount: this.graph.intersectionKeys.length,
      bridgeCount: this.graph.bridgeKeys.length,
      invalidConnectionCount: this.graph.invalidConnections.length,
    };
  }
}
