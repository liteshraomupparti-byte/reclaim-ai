import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeItemImage,
  computeMatchScore,
  resolveCampusCoordinates,
  type ReportLike,
} from '../server/services/aiEngine.js';

describe('AI Multi-Signal Matching Engine', () => {
  const baseLostWallet: ReportLike = {
    id: 'lost_1',
    type: 'lost',
    title: 'Black Leather Bifold Wallet',
    category: 'Wallet',
    description: 'Matte black pebbled leather wallet with stitched edge left near SMEC Block.',
    brand: 'Bellroy',
    color: 'Black',
    distinguishing_features: 'Silver zipper pull and worn corner stitching',
    location_campus: "St. Mary's Rehabilitation University",
    location_area: "St. Mary's SMEC Block",
    location_lat: 17.3311781,
    location_lng: 78.7286948,
    event_date: '2026-12-10T10:00:00.000Z',
    ai_tags: ['wallet', 'leather', 'black'],
  };

  it('scores a highly compatible lost/found pair accurately above 80%', () => {
    const foundWallet: ReportLike = {
      id: 'found_1',
      type: 'found',
      title: 'Dark Leather Wallet',
      category: 'Wallet',
      description: 'Found a charcoal black pebbled leather billfold by the SMEC Block entrance.',
      brand: 'Bellroy',
      color: 'Charcoal',
      distinguishing_features: 'Worn corner stitching and metallic zipper',
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "St. Mary's SMEC Block",
      location_lat: 17.3312,
      location_lng: 78.7287,
      event_date: '2026-12-10T11:30:00.000Z',
      ai_tags: ['wallet', 'leather', 'dark'],
    };

    const result = computeMatchScore(baseLostWallet, foundWallet);
    assert.ok(result.overall_score >= 80, `Expected >=80%, got ${result.overall_score}%`);
    assert.equal(result.category_score, 100);
    assert.ok(result.location_score >= 90);
    assert.ok(result.explanation.length >= 2);
  });

  it('enforces category mismatch guardrail so unrelated items cannot score high even at the exact same location', () => {
    const foundBottle: ReportLike = {
      id: 'found_2',
      type: 'found',
      title: 'Insulated Green Hydro Flask',
      category: 'Bottle & Drinkware',
      description: 'Olive green stainless steel water bottle left on desk.',
      brand: 'Hydro Flask',
      color: 'Green',
      distinguishing_features: 'Dent on bottom rim',
      location_campus: "St. Mary's Rehabilitation University",
      location_area: "St. Mary's SMEC Block",
      location_lat: 17.3311781,
      location_lng: 78.7286948,
      event_date: '2026-12-10T10:15:00.000Z',
      ai_tags: ['bottle', 'green'],
    };

    const result = computeMatchScore(baseLostWallet, foundBottle);
    assert.ok(result.overall_score <= 44, `Category guardrail failed: got ${result.overall_score}%`);
  });

  it('resolves known St. Marys campus buildings to verified Telangana coordinates', () => {
    const smec = resolveCampusCoordinates("St. Mary's Rehabilitation University", 'SMEC Block');
    assert.ok(Math.abs(smec.lat - 17.3311781) < 0.001);
    assert.ok(Math.abs(smec.lng - 78.7286948) < 0.001);
  });

  it('analyzes item hints deterministically when no image binary is provided', async () => {
    const vision = await analyzeItemImage(null, 'black-leather-wallet.jpg', 'bifold leather wallet');
    assert.equal(vision.suggestedCategory, 'Wallet');
    assert.equal(vision.detectedColor, 'Black');
    assert.ok(vision.visualTags.includes('wallet'));
  });
});
