import { combineMessages, mapViewport, StreetMapPoint } from './journey-panel.component';
import { routeCoordinates } from './place-picker.component';

describe('Journey data helpers', () => {
  it('deduplicates new and earlier messages and maintains chronological IDs', () => {
    const first = { id: 3, mine: false, text: 'Hello', createdAt: '2026-01-01T00:00:00Z' };
    const second = { id: 4, mine: true, text: 'Hi', createdAt: '2026-01-01T00:00:01Z' };
    const older = { id: 1, mine: false, text: 'Earlier', createdAt: '2025-12-31T23:59:00Z' };
    expect(combineMessages([first, second], [first, older]).map(m => m.id)).toEqual([1, 3, 4]);
  });
  it('never sends a partial pair of route coordinates', () => {
    expect(routeCoordinates({ lat: 17, lon: 78 }, null)).toEqual({});
    expect(routeCoordinates(null, { lat: 13, lon: 77 })).toEqual({});
    expect(routeCoordinates({ lat: 17, lon: 78 }, { lat: 13, lon: 77 })).toEqual({
      fromLat: 17, fromLon: 78, toLat: 13, toLon: 77
    });
  });
});

describe('Street map viewport', () => {
  const points: StreetMapPoint[] = [
    {lat: 17.38, lon: 78.47, label: 'Hyderabad', kind: 'origin'},
    {lat: 12.97, lon: 77.59, label: 'Bengaluru', kind: 'destination'},
    {lat: 15.5, lon: 78.1, label: 'Vehicle', kind: 'vehicle'}
  ];
  it('fits all three markers and requests only viewport tiles', () => {
    const result = mapViewport(points, false);
    expect(result.markers.length).toBe(3);
    expect(result.tiles.length).toBeLessThanOrEqual(12);
    expect(result.tiles.every(t => t.url.startsWith('https://tile.openstreetmap.org/'))).toBeTrue();
  });
  it('centres on a vehicle when following it', () => {
    const result = mapViewport(points, true);
    const marker = result.markers.find(m => m.kind === 'vehicle')!;
    expect(marker.x).toBeCloseTo(50);
    expect(marker.y).toBeCloseTo(50);
  });
  it('does not request any tiles for invalid coordinates', () => {
    expect(mapViewport([{lat: NaN, lon: 20, label: 'Invalid', kind: 'origin'}], false).tiles).toEqual([]);
  });
});
