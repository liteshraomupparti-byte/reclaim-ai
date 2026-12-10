import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeGeohash,
  haversineMeters,
  isValidCoordinates,
  obfuscatePublicCoordinate,
} from '../server/services/geohash.js';

describe('Geohash & Spatial Privacy Utilities', () => {
  it('encodes St. Marys Rehabilitation University coordinates into a valid base32 geohash', () => {
    const hash = encodeGeohash(17.3315937, 78.7240692, 7);
    assert.equal(hash.length, 7);
    assert.match(hash, /^[0-9b-hjkmnp-z]{7}$/);
  });

  it('validates WGS-84 coordinates and rejects null-island or out-of-range values', () => {
    assert.equal(isValidCoordinates(17.3315937, 78.7240692), true);
    assert.equal(isValidCoordinates(0, 0), false);
    assert.equal(isValidCoordinates(95, 78.7), false);
    assert.equal(isValidCoordinates(17.3, 185), false);
    assert.equal(isValidCoordinates(NaN, 78.7), false);
  });

  it('computes accurate Haversine distance between campus buildings', () => {
    // St. Mary's Main Campus to SMEC Block (~490m)
    const meters = haversineMeters(17.3315937, 78.7240692, 17.3311781, 78.7286948);
    assert.ok(meters > 400 && meters < 600, `Expected ~490m, got ${meters}m`);
    assert.equal(haversineMeters(17.3315, 78.724, 17.3315, 78.724), 0);
  });

  it('deterministically obfuscates public found-item coordinates within 18m-45m for privacy', () => {
    const a = obfuscatePublicCoordinate('rep_found_001', 17.3315937, 78.7240692);
    const b = obfuscatePublicCoordinate('rep_found_001', 17.3315937, 78.7240692);
    assert.deepEqual(a, b);
    const offset = haversineMeters(17.3315937, 78.7240692, a.lat, a.lng);
    assert.ok(offset >= 18 && offset <= 45, `Expected 18-45m privacy offset, got ${offset}m`);
  });
});
