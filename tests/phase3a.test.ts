import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../src/game/mapGen';
import { recalculateCity } from '../src/game/simulation';
import { RoadNetwork } from '../src/game/traffic/RoadNetwork';
import { ROAD_MASK } from '../src/game/traffic/TrafficConfig';
import { buildRoadGraph } from '../src/game/traffic/RoadConnectivity';
import { CityState } from '../src/game/types';

function createEmptyRoadTestCity(size = 8): CityState {
  const city = generateCity('valley', 1);
  // Clear all buildings so topology tests are completely deterministic
  for (let y = 0; y < city.size; y++) {
    for (let x = 0; x < city.size; x++) {
      city.tiles[y][x].building = null;
      city.tiles[y][x].terrain = 'grass';
    }
  }
  if (size < city.size) {
    city.size = size;
    city.tiles = city.tiles.slice(0, size).map((row) => row.slice(0, size));
  }
  recalculateCity(city);
  return city;
}

describe('NusaKota Phase 3A — Road Network & Connectivity Suite', () => {
  it('builds validated reciprocal edges, dead ends, and intersections from starter hamlet', () => {
    const city = generateCity('valley', 123);
    const network = new RoadNetwork();
    const changed = network.syncWithCity(city);

    assert.equal(changed, true);
    assert.equal(network.getVersion(), 1);

    const diag = network.getDiagnostics();
    // Valley starter hamlet has 8 road tiles (5 horizontal + 3 vertical branches)
    assert.equal(diag.nodeCount, 8);
    assert.equal(diag.edgeCount, 7); // tree topology: 8 nodes, 7 undirected edges
    assert.equal(diag.componentCount, 1);
    assert.equal(diag.isolatedCount, 0);
    assert.equal(diag.deadEndCount, 4); // N, E, S, W ends of crossroad
    assert.equal(diag.intersectionCount, 1); // center crossroads (6,8)
    assert.equal(diag.invalidConnectionCount, 0);

    const center = network.getNode(6, 8);
    assert.ok(center);
    assert.equal(center.isIntersection, true);
    assert.equal(center.degree, 4);
    assert.equal(center.validMask, ROAD_MASK.N | ROAD_MASK.E | ROAD_MASK.S | ROAD_MASK.W);

    // Syncing unchanged city must NOT increment version
    assert.equal(network.syncWithCity(city), false);
    assert.equal(network.getVersion(), 1);
  });

  it('rejects non-reciprocal one-way or dangling road connections', () => {
    const city = createEmptyRoadTestCity(6);
    city.tiles[2][1].building = 'road';
    city.tiles[2][2].building = 'road';
    city.tiles[2][3].building = 'road';

    // Custom mask provider: (1,2) claims E, (2,2) does NOT claim W (non-reciprocal!),
    // and (3,2) claims E pointing to non-road grass tile (missing neighbor road).
    const graph = buildRoadGraph(city, (_s, x, y) => {
      if (x === 1 && y === 2) return ROAD_MASK.E;
      if (x === 2 && y === 2) return ROAD_MASK.E;
      if (x === 3 && y === 2) return ROAD_MASK.W | ROAD_MASK.E;
      return 0;
    });

    // Only (2,2) <-> (3,2) is reciprocally valid!
    assert.equal(graph.edgeCount, 1);
    assert.equal(graph.components.length, 2);
    assert.equal(graph.isolatedKeys.length, 1);
    assert.ok(graph.isolatedKeys.includes('1,2'));

    const reasons = graph.invalidConnections.map((c) => c.reason);
    assert.ok(reasons.includes('non_reciprocal'));
    assert.ok(reasons.includes('missing_neighbor_road'));

    const node1 = graph.nodes.get('1,2');
    assert.equal(node1?.validMask, 0);
    assert.equal(node1?.neighbors.length, 0);
  });

  it('detects isolated roads, dead ends, and disconnected components', () => {
    const city = createEmptyRoadTestCity(8);
    // Component A: 2 connected tiles (0,0)-(1,0)
    city.tiles[0][0].building = 'road';
    city.tiles[0][1].building = 'road';
    // Component B: isolated single road (5,5)
    city.tiles[5][5].building = 'road';
    // Non-road buildings must be excluded
    city.tiles[0][2].building = 'residential';
    city.tiles[0][3].terrain = 'water';

    const network = new RoadNetwork();
    network.syncWithCity(city);

    const diag = network.getDiagnostics();
    assert.equal(diag.nodeCount, 3);
    assert.equal(diag.componentCount, 2);
    assert.equal(diag.isolatedCount, 1);
    assert.equal(diag.deadEndCount, 2);
    assert.equal(network.areConnected(0, 0, 1, 0), true);
    assert.equal(network.areConnected(0, 0, 5, 5), false);
    assert.equal(network.areConnected(0, 0, 2, 0), false); // residential excluded
  });

  it('includes valid bridges over water and tracks bridge flags on components and edges', () => {
    const city = createEmptyRoadTestCity(6);
    city.tiles[2][1].building = 'road';
    city.tiles[2][2].terrain = 'water';
    city.tiles[2][2].building = 'road'; // valid bridge
    city.tiles[2][3].building = 'road';

    const network = new RoadNetwork();
    network.syncWithCity(city);

    const diag = network.getDiagnostics();
    assert.equal(diag.nodeCount, 3);
    assert.equal(diag.bridgeCount, 1);
    assert.equal(diag.componentCount, 1);
    assert.equal(network.areConnected(1, 2, 3, 2), true);

    const bridgeNode = network.getNode(2, 2);
    assert.ok(bridgeNode);
    assert.equal(bridgeNode.isBridge, true);
    assert.equal(bridgeNode.neighbors.every((e) => e.isBridgeEdge), true);
    assert.equal(network.getGraph().components[0].hasBridge, true);
  });

  it('splits connected components and increments network version upon road demolition', () => {
    const city = createEmptyRoadTestCity(6);
    for (let x = 0; x <= 4; x++) {
      city.tiles[2][x].building = 'road';
    }

    const network = new RoadNetwork();
    network.syncWithCity(city);
    const v1 = network.getVersion();
    assert.equal(network.getDiagnostics().componentCount, 1);
    assert.equal(network.areConnected(0, 2, 4, 2), true);

    // Demolish middle road tile (2,2)
    city.tiles[2][2].building = null;
    const changed = network.syncWithCity(city);

    assert.equal(changed, true);
    assert.equal(network.getVersion(), v1 + 1);
    assert.equal(network.getDiagnostics().componentCount, 2);
    assert.equal(network.areConnected(0, 2, 4, 2), false);
    assert.equal(network.areConnected(0, 2, 1, 2), true);
    assert.equal(network.areConnected(3, 2, 4, 2), true);
  });
});
