import { describe, expect, it } from 'vitest';
import { isInsideHcm } from '../../src/utils/geo';
import hcmBoundaryFeature from '../../src/data/hcm-boundary.json';

describe('isInsideHcm', () => {
  it('uses the committed OSM polygon rather than a rough bounding box', () => {
    expect(hcmBoundaryFeature.properties.osmId).toBe(1_973_756);
    expect(hcmBoundaryFeature.properties.measuredMaximumDeviationMeters).toBeLessThan(50);
    expect(isInsideHcm(106.7, 10.7)).toBe(true);
    expect(isInsideHcm(105, 10.7)).toBe(false);
    expect(isInsideHcm(108, 11)).toBe(false);
  });

  it('rejects invalid coordinates', () => {
    expect(isInsideHcm(Number.NaN, 10.7)).toBe(false);
    expect(isInsideHcm(106.7, 91)).toBe(false);
  });
});