import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import path from 'path';
import fs from 'fs';
import type { Server } from 'http';

const tmpDbPath = path.join(os.tmpdir(), `reclaim-test-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.db`);
process.env.RECLAIM_DB_PATH = tmpDbPath;
process.env.RECLAIM_TEST_MODE = '1';
process.env.GROQ_API_KEY = '';
process.env.OPENROUTER_API_KEY = '';
process.env.GEMINI_API_KEY = '';

let server: Server;
let baseUrl = '';

describe('RECLAIM AI Full-Stack API Integration Tests', () => {
  before(async () => {
    const mod = await import('../server/index.js');
    const app = mod.default;
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    const { db } = await import('../server/db/database.js');
    try {
      db.close();
    } catch {
      // ignore if already closed
    }
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(`${tmpDbPath}${suffix}`);
      } catch {
        // ignore missing temp files
      }
    }
  });

  it('responds healthy on GET /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; service: string };
    assert.equal(body.ok, true);
    assert.equal(body.service, 'RECLAIM AI');
  });

  it('blocks unauthenticated access to protected endpoints with HTTP 401', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(res.status, 401);
    const repRes = await fetch(`${baseUrl}/api/reports`);
    assert.equal(repRes.status, 401);
  });

  it('validates registration inputs and rejects weak passwords with HTTP 400', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'invalid-email', password: '123' }),
    });
    assert.equal(res.status, 400);
  });

  it('executes full cross-user Lost -> Found -> AI Match -> Privacy Vault Isolation -> Map -> Assistant workflow', async () => {
    // 1. Register Owner & Finder accounts
    const ownerReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Aarav Rao',
        email: 'aarav.owner@campus.edu',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(ownerReg.status, 201);
    const ownerAuth = (await ownerReg.json()) as { token: string; user: { id: string } };

    const finderReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Meera Reddy',
        email: 'meera.finder@campus.edu',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(finderReg.status, 201);
    const finderAuth = (await finderReg.json()) as { token: string; user: { id: string } };

    // 2. Owner reports a lost wallet
    const lostRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerAuth.token}`,
      },
      body: JSON.stringify({
        type: 'lost',
        title: 'Black Leather Bifold Wallet',
        category: 'Wallet',
        description: 'Lost my matte black leather wallet near St. Marys SMEC Block entrance.',
        brand: 'Fossil',
        color: 'Black',
        distinguishing_features: 'Red stitching along inner pocket',
        location_campus: "St. Mary's Rehabilitation University",
        location_area: "St. Mary's SMEC Block",
        location_lat: 17.3311781,
        location_lng: 78.7286948,
        event_date: new Date().toISOString(),
      }),
    });
    assert.equal(lostRes.status, 201);
    const lostJson = (await lostRes.json()) as { report: { id: string } };

    // 3. Finder reports a matching found wallet WITH sealed private_details
    const secretMarker = 'Secret gym card number 98421 and 250 rupees inside';
    const foundRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${finderAuth.token}`,
      },
      body: JSON.stringify({
        type: 'found',
        title: 'Black Fossil Leather Wallet',
        category: 'Wallet',
        description: 'Found a black leather bifold wallet right outside SMEC Block steps.',
        brand: 'Fossil',
        color: 'Black',
        distinguishing_features: 'Red stitching inside fold',
        private_details: secretMarker,
        location_campus: "St. Mary's Rehabilitation University",
        location_area: "St. Mary's SMEC Block",
        location_lat: 17.33119,
        location_lng: 78.72871,
        event_date: new Date().toISOString(),
      }),
    });
    assert.equal(foundRes.status, 201);
    const foundJson = (await foundRes.json()) as { report: { id: string }; matchesFound: number };
    assert.ok(foundJson.matchesFound >= 1, 'Expected automatic AI match to be created');

    // 4. Privacy check: Owner inspecting the found report MUST NOT see finder's private_details
    const inspectFound = await fetch(`${baseUrl}/api/reports/${foundJson.report.id}`, {
      headers: { Authorization: `Bearer ${ownerAuth.token}` },
    });
    assert.equal(inspectFound.status, 200);
    const inspectData = (await inspectFound.json()) as { report: { private_details?: string } };
    assert.equal(inspectData.report.private_details, undefined, 'private_details must never leak to non-owners');

    // 5. Real-time campus map API returns real reports only (zero fake demo markers)
    const mapRes = await fetch(`${baseUrl}/api/reports/map`, {
      headers: { Authorization: `Bearer ${ownerAuth.token}` },
    });
    assert.equal(mapRes.status, 200);
    const mapData = (await mapRes.json()) as { markers: Array<{ id: string }> };
    const ids = mapData.markers.map((m) => m.id);
    assert.ok(ids.includes(lostJson.report.id), 'Lost report should appear on real-time campus map');
    assert.ok(ids.includes(foundJson.report.id), 'Found report should appear on real-time campus map');
    assert.ok(!ids.some((id) => id.startsWith('demo_')), 'Demo markers must never appear on real-time map');

    // 6. Campus locations search API returns verified St. Mary's buildings
    const locRes = await fetch(`${baseUrl}/api/locations?q=SMEC`, {
      headers: { Authorization: `Bearer ${ownerAuth.token}` },
    });
    assert.equal(locRes.status, 200);
    const locData = (await locRes.json()) as { locations: Array<{ name: string }> };
    assert.ok(locData.locations.length >= 1);

    // 7. AI Assistant real-time status & direct lost-item posting work with zero external failure
    const assistRes = await fetch(`${baseUrl}/api/assistant/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerAuth.token}`,
      },
      body: JSON.stringify({ message: 'Give me a real-time status update on my active reports' }),
    });
    assert.equal(assistRes.status, 200);
    const assistData = (await assistRes.json()) as {
      assistantMessage: { content: string; reports?: Array<{ id: string }> };
    };
    assert.ok(assistData.assistantMessage.content.length > 10);
    assert.ok(
      assistData.assistantMessage.reports?.some((r) => r.id === lostJson.report.id),
      'Assistant must return real-time user reports'
    );
  });
});
