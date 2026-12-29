import { combineMessages } from './journey-panel.component';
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
