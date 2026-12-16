import test, { describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, resolveDbPath } from '../server.js';
import { seedDatabase } from '../seed.js';

async function startTestServer() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fmb-test-'));
  const dbPath = path.join(tempDir, 'test.db');
  const { app, close } = await createApp({ dbPath });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function api(method, urlPath, body) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  }

  async function cleanup() {
    await new Promise((resolve) => server.close(resolve));
    await close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  return { api, cleanup };
}

describe('Restaurant Inventory & Budget API', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await startTestServer();
  });

  afterEach(async () => {
    if (ctx) await ctx.cleanup();
  });

  test('creates, lists, and updates ingredients including zero quantity and critical_threshold', async () => {
    const createRes = await ctx.api('POST', '/ingredients', {
      name: 'Basmati Rice',
      price_per_unit: 85,
      available_quantity: 0,
      unit: 'kg',
      critical_threshold: 5,
    });
    assert.equal(createRes.status, 201);
    assert.ok(createRes.data.id);
    assert.equal(createRes.data.data.name, 'Basmati Rice');
    assert.equal(createRes.data.data.available_quantity, 0);
    assert.equal(createRes.data.data.critical_threshold, 5);

    const updateRes = await ctx.api('PUT', `/ingredients/${createRes.data.id}`, {
      name: 'Basmati Rice',
      price_per_unit: 90,
      available_quantity: 25,
      unit: 'kg',
      critical_threshold: 8,
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.changes, 1);

    const listRes = await ctx.api('GET', '/ingredients');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.data.length, 1);
    assert.equal(listRes.data.data[0].critical_threshold, 8);
    assert.equal(listRes.data.data[0].available_quantity, 25);
  });

  test('creates menu items with recipe ingredients and returns attached ingredients', async () => {
    const ing = await ctx.api('POST', '/ingredients', {
      name: 'Paneer',
      price_per_unit: 400,
      available_quantity: 10,
      unit: 'kg',
      critical_threshold: 2,
    });
    const menu = await ctx.api('POST', '/menu_items', {
      name: 'Paneer Tikka',
      description: 'Charred cottage cheese',
      base_cost: 40,
    });
    assert.equal(menu.status, 201);

    const link = await ctx.api('POST', `/menu_items/${menu.data.id}/ingredients`, {
      ingredient_id: ing.data.id,
      quantity_per_serving: 0.25,
    });
    assert.equal(link.status, 201);

    const allMenus = await ctx.api('GET', '/menu_items');
    assert.equal(allMenus.status, 200);
    assert.equal(allMenus.data.data.length, 1);
    assert.equal(allMenus.data.data[0].ingredients.length, 1);
    assert.equal(allMenus.data.data[0].ingredients[0].name, 'Paneer');
    assert.equal(allMenus.data.data[0].ingredients[0].quantity_per_serving, 0.25);

    const filtered = await ctx.api('GET', '/menu_items?name=Paneer');
    assert.equal(filtered.data.data.length, 1);

    const check = await ctx.api('GET', '/menu_items/check/Paneer%20Tikka');
    assert.equal(check.data.exists, true);
    assert.equal(check.data.id, menu.data.id);
  });

  test('records daily menu usage with bound params and deducts recipe stock atomically', async () => {
    const ing = await ctx.api('POST', '/ingredients', {
      name: 'Flour',
      price_per_unit: 50,
      available_quantity: 2,
      unit: 'kg',
      critical_threshold: 0.5,
    });
    const menu = await ctx.api('POST', '/menu_items', {
      name: 'Naan',
      description: 'Flatbread',
      base_cost: 5,
    });
    await ctx.api('POST', `/menu_items/${menu.data.id}/ingredients`, {
      ingredient_id: ing.data.id,
      quantity_per_serving: 0.5,
    });

    const usageRes = await ctx.api('POST', '/daily_usage', {
      date: '2026-12-16',
      menu_item_id: menu.data.id,
      quantity_used: 3,
    });
    assert.equal(usageRes.status, 201);

    const ingAfter = await ctx.api('GET', '/ingredients');
    assert.equal(ingAfter.data.data[0].available_quantity, 0.5);

    const overRes = await ctx.api('POST', '/daily_usage', {
      date: '2026-12-16',
      menu_item_id: menu.data.id,
      quantity_used: 2,
    });
    assert.equal(overRes.status, 400);
    assert.match(overRes.data.error, /insufficient stock/i);
  });

  test('records direct ingredient usage with ingredient_name or name and validates positive qty', async () => {
    await ctx.api('POST', '/ingredients', {
      name: 'Cooking Oil',
      price_per_unit: 160,
      available_quantity: 10,
      unit: 'L',
      critical_threshold: 2,
    });

    const badQty = await ctx.api('POST', '/daily_ingredient_usage', {
      date: '2026-12-16',
      ingredient_name: 'Cooking Oil',
      quantity_used: -3,
    });
    assert.equal(badQty.status, 400);

    const ok1 = await ctx.api('POST', '/daily_ingredient_usage', {
      date: '2026-12-16',
      ingredient_name: 'Cooking Oil',
      quantity_used: 2,
    });
    const ok2 = await ctx.api('POST', '/daily_ingredient_usage', {
      date: '2026-12-16',
      name: 'Cooking Oil',
      quantity_used: 1.5,
    });
    assert.equal(ok1.status, 201);
    assert.equal(ok2.status, 201);
    assert.notEqual(ok1.data.id, ok2.data.id);

    const list = await ctx.api('GET', '/daily_ingredient_usage/2026-12-16');
    assert.equal(list.data.data.length, 2);

    const ingAfter = await ctx.api('GET', '/ingredients');
    assert.equal(ingAfter.data.data[0].available_quantity, 6.5);
  });

  test('creates, updates, and deletes expenditures and enforces finalized days', async () => {
    const exp = await ctx.api('POST', '/expenditures', {
      date: '2026-12-16',
      description: 'LPG Cylinder',
      amount: 1100,
      notes: 'Kitchen burner',
    });
    assert.equal(exp.status, 201);
    assert.equal(exp.data.data.description, 'LPG Cylinder');

    const upd = await ctx.api('PUT', `/expenditures/${exp.data.id}`, {
      date: '2026-12-16',
      description: 'LPG Cylinder Refill',
      amount: 1150,
      notes: 'Main stove',
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.data.amount, 1150);

    const fin = await ctx.api('POST', '/finalize_day', { date: '2026-12-16' });
    assert.equal(fin.status, 200);
    assert.equal(fin.data.finalized, true);

    const status = await ctx.api('GET', '/finalize_day/2026-12-16');
    assert.equal(status.data.finalized, true);

    const blocked = await ctx.api('POST', '/expenditures', {
      date: '2026-12-16',
      description: 'Ice',
      amount: 50,
    });
    assert.equal(blocked.status, 409);

    const reopen = await ctx.api('DELETE', '/finalize_day/2026-12-16');
    assert.equal(reopen.status, 200);
    assert.equal(reopen.data.finalized, false);

    const del = await ctx.api('DELETE', `/expenditures/${exp.data.id}`);
    assert.equal(del.status, 200);
    assert.equal(del.data.changes, 1);
  });

  test('persists weekly budget without duplicates and computes full 7-day weekly report', async () => {
    const emptyBudget = await ctx.api('GET', '/budget/2026-12-14');
    assert.equal(emptyBudget.status, 200);
    assert.equal(emptyBudget.data.budget_amount, 0);

    await ctx.api('POST', '/budget', { week_start_date: '2026-12-14', budget_amount: 5000 });
    await ctx.api('POST', '/budget', { week_start_date: '2026-12-14', budget_amount: 7500 });
    const savedBudget = await ctx.api('GET', '/budget/2026-12-14');
    assert.equal(savedBudget.data.budget_amount, 7500);

    const ing = await ctx.api('POST', '/ingredients', {
      name: 'Tomato',
      price_per_unit: 40,
      available_quantity: 50,
      unit: 'kg',
      critical_threshold: 5,
    });
    const menu = await ctx.api('POST', '/menu_items', {
      name: 'Tomato Soup',
      description: 'Starter',
      base_cost: 20,
    });
    await ctx.api('POST', `/menu_items/${menu.data.id}/ingredients`, {
      ingredient_id: ing.data.id,
      quantity_per_serving: 0.5,
    });

    // Day 1 (2026-12-14) menu usage: 2 * 0.5kg = 1kg -> ₹40
    await ctx.api('POST', '/daily_usage', {
      date: '2026-12-14',
      menu_item_id: menu.data.id,
      quantity_used: 2,
    });
    // Day 7 (2026-12-20) direct usage: 2kg -> ₹80 (must NOT be dropped by off-by-one!)
    await ctx.api('POST', '/daily_ingredient_usage', {
      date: '2026-12-20',
      name: 'Tomato',
      quantity_used: 2,
    });
    // Day 8 (2026-12-21) outside 7-day window -> must NOT be included
    await ctx.api('POST', '/daily_ingredient_usage', {
      date: '2026-12-21',
      name: 'Tomato',
      quantity_used: 10,
    });
    // Expenditure inside week
    await ctx.api('POST', '/expenditures', {
      date: '2026-12-18',
      description: 'Charcoal',
      amount: 300,
    });

    const badReport = await ctx.api('GET', '/reports/weekly/not-a-date');
    assert.equal(badReport.status, 400);

    const report = await ctx.api('GET', '/reports/weekly/2026-12-14');
    assert.equal(report.status, 200);
    assert.equal(report.data.data.length, 2);
    assert.equal(report.data.expenditures.length, 1);
    assert.equal(report.data.summary.ingredientCost, 120);
    assert.equal(report.data.summary.otherExpendituresCost, 300);
    assert.equal(report.data.summary.totalSpent, 420);
  });

  test('resolves DB path relative to backend directory and seeds sample data deterministically', async () => {
    const resolved = resolveDbPath();
    assert.ok(resolved.endsWith(path.join('backend', 'restaurant.db')));

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fmb-seed-'));
    try {
      const seedDb = path.join(tempDir, 'seeded.db');
      const first = await seedDatabase({ dbPath: seedDb, referenceDate: '2026-12-16' });
      assert.equal(first.seeded, true);
      assert.equal(first.weekStart, '2026-12-14');

      const second = await seedDatabase({ dbPath: seedDb, referenceDate: '2026-12-16' });
      assert.equal(second.seeded, false);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
