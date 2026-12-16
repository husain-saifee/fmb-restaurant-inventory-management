import express from 'express';
import sqlite3 from 'sqlite3';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateString(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function parseFiniteNumber(value) {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : NaN;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function resolveDbPath(explicitPath) {
  if (explicitPath) return explicitPath;
  if (process.env.DB_PATH) {
    return path.isAbsolute(process.env.DB_PATH)
      ? process.env.DB_PATH
      : path.resolve(__dirname, process.env.DB_PATH);
  }
  return path.join(__dirname, 'restaurant.db');
}

export async function createApp(options = {}) {
  const dbPath = resolveDbPath(options.dbPath);

  const db = await new Promise((resolve, reject) => {
    const conn = new sqlite3.Database(dbPath, (err) => {
      if (err) reject(err);
      else resolve(conn);
    });
  });

  const dbAll = (query, params = []) =>
    new Promise((resolve, reject) => {
      db.all(query, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });

  const dbGet = (query, params = []) =>
    new Promise((resolve, reject) => {
      db.get(query, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });

  const dbRun = (query, params = []) =>
    new Promise((resolve, reject) => {
      db.run(query, params, function onRun(err) {
        if (err) reject(err);
        else resolve({ lastID: this.lastID, changes: this.changes });
      });
    });

  let txQueue = Promise.resolve();
  const withTransaction = (fn) => {
    const run = txQueue.then(async () => {
      await dbRun('BEGIN IMMEDIATE TRANSACTION');
      try {
        const result = await fn();
        await dbRun('COMMIT');
        return result;
      } catch (err) {
        try {
          await dbRun('ROLLBACK');
        } catch {
          // Ignore rollback failure when no transaction is active.
        }
        throw err;
      }
    });
    txQueue = run.catch(() => {});
    return run;
  };

  async function initDatabase() {
    await dbRun('PRAGMA foreign_keys = ON');
    await dbRun(`
      CREATE TABLE IF NOT EXISTS ingredients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        price_per_unit REAL NOT NULL,
        available_quantity REAL NOT NULL,
        unit TEXT NOT NULL,
        critical_threshold REAL DEFAULT 0
      )`);
    await dbRun(`
      CREATE TABLE IF NOT EXISTS menu_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT,
        base_cost REAL NOT NULL
      )`);
    await dbRun(`
      CREATE TABLE IF NOT EXISTS menu_item_ingredients (
        menu_item_id INTEGER,
        ingredient_id INTEGER,
        quantity_per_serving REAL NOT NULL,
        FOREIGN KEY(menu_item_id) REFERENCES menu_items(id) ON DELETE CASCADE,
        FOREIGN KEY(ingredient_id) REFERENCES ingredients(id),
        PRIMARY KEY(menu_item_id, ingredient_id)
      )`);
    await dbRun(`
      CREATE TABLE IF NOT EXISTS daily_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        menu_item_id INTEGER,
        quantity_used REAL NOT NULL,
        FOREIGN KEY(menu_item_id) REFERENCES menu_items(id)
      )`);
    await dbRun(`
      CREATE TABLE IF NOT EXISTS expenditures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        notes TEXT DEFAULT ''
      )`);
    await dbRun(`
      CREATE TABLE IF NOT EXISTS budget (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        week_start_date TEXT NOT NULL,
        budget_amount REAL NOT NULL
      )`);
    await dbRun(`
      CREATE TABLE IF NOT EXISTS daily_ingredient_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        ingredient_id INTEGER,
        quantity_used REAL NOT NULL,
        FOREIGN KEY(ingredient_id) REFERENCES ingredients(id)
      )`);
    await dbRun(`
      CREATE TABLE IF NOT EXISTS finalized_days (
        date TEXT PRIMARY KEY,
        finalized INTEGER DEFAULT 0
      )`);

    const ingCols = await dbAll('PRAGMA table_info(ingredients)');
    if (!ingCols.some((col) => col.name === 'critical_threshold')) {
      await dbRun('ALTER TABLE ingredients ADD COLUMN critical_threshold REAL DEFAULT 0');
    }

    const expCols = await dbAll('PRAGMA table_info(expenditures)');
    if (!expCols.some((col) => col.name === 'notes')) {
      await dbRun("ALTER TABLE expenditures ADD COLUMN notes TEXT DEFAULT ''");
    }
  }

  await initDatabase();

  async function ensureDayNotFinalized(date) {
    const row = await dbGet(
      'SELECT finalized FROM finalized_days WHERE date = ? AND finalized = 1',
      [date]
    );
    if (row) {
      throw new HttpError(409, `Day ${date} is finalized. Reopen it before making changes.`);
    }
  }

  const asyncHandler = (handler) => (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);

  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Ingredients
  app.get(
    '/ingredients',
    asyncHandler(async (_req, res) => {
      const rows = await dbAll('SELECT * FROM ingredients ORDER BY name COLLATE NOCASE');
      res.json({ data: rows });
    })
  );

  app.post(
    '/ingredients',
    asyncHandler(async (req, res) => {
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      const unit = typeof req.body.unit === 'string' ? req.body.unit.trim() : '';
      const pricePerUnit = parseFiniteNumber(req.body.price_per_unit);
      const availableQuantity = parseFiniteNumber(req.body.available_quantity);
      const rawThreshold = req.body.critical_threshold;
      const criticalThreshold =
        rawThreshold === '' || rawThreshold === undefined || rawThreshold === null
          ? 0
          : parseFiniteNumber(rawThreshold);

      if (!name) throw new HttpError(400, 'Ingredient name is required');
      if (!unit) throw new HttpError(400, 'Unit is required');
      if (!Number.isFinite(pricePerUnit) || pricePerUnit <= 0) {
        throw new HttpError(400, 'Valid positive price_per_unit is required');
      }
      if (!Number.isFinite(availableQuantity) || availableQuantity < 0) {
        throw new HttpError(400, 'Valid non-negative available_quantity is required');
      }
      if (!Number.isFinite(criticalThreshold) || criticalThreshold < 0) {
        throw new HttpError(400, 'Valid non-negative critical_threshold is required');
      }

      const result = await dbRun(
        `INSERT INTO ingredients (name, price_per_unit, available_quantity, unit, critical_threshold)
         VALUES (?, ?, ?, ?, ?)`,
        [name, pricePerUnit, availableQuantity, unit, criticalThreshold]
      );
      const created = await dbGet('SELECT * FROM ingredients WHERE id = ?', [result.lastID]);
      res.status(201).json({ id: result.lastID, data: created });
    })
  );

  app.put(
    '/ingredients/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid ingredient id');

      const existing = await dbGet('SELECT * FROM ingredients WHERE id = ?', [id]);
      if (!existing) throw new HttpError(404, 'Ingredient not found');

      const name = typeof req.body.name === 'string' ? req.body.name.trim() : existing.name;
      const unit = typeof req.body.unit === 'string' ? req.body.unit.trim() : existing.unit;
      const pricePerUnit =
        req.body.price_per_unit !== undefined
          ? parseFiniteNumber(req.body.price_per_unit)
          : existing.price_per_unit;
      const availableQuantity =
        req.body.available_quantity !== undefined
          ? parseFiniteNumber(req.body.available_quantity)
          : existing.available_quantity;
      const criticalThreshold =
        req.body.critical_threshold !== undefined && req.body.critical_threshold !== ''
          ? parseFiniteNumber(req.body.critical_threshold)
          : existing.critical_threshold ?? 0;

      if (!name || !unit) throw new HttpError(400, 'Name and unit are required');
      if (!Number.isFinite(pricePerUnit) || pricePerUnit <= 0) {
        throw new HttpError(400, 'Valid positive price_per_unit is required');
      }
      if (!Number.isFinite(availableQuantity) || availableQuantity < 0) {
        throw new HttpError(400, 'Valid non-negative available_quantity is required');
      }
      if (!Number.isFinite(criticalThreshold) || criticalThreshold < 0) {
        throw new HttpError(400, 'Valid non-negative critical_threshold is required');
      }

      const result = await dbRun(
        `UPDATE ingredients
         SET name = ?, price_per_unit = ?, available_quantity = ?, unit = ?, critical_threshold = ?
         WHERE id = ?`,
        [name, pricePerUnit, availableQuantity, unit, criticalThreshold, id]
      );
      const updated = await dbGet('SELECT * FROM ingredients WHERE id = ?', [id]);
      res.json({ changes: result.changes, data: updated });
    })
  );

  app.delete(
    '/ingredients/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid ingredient id');
      try {
        const result = await dbRun('DELETE FROM ingredients WHERE id = ?', [id]);
        if (result.changes === 0) throw new HttpError(404, 'Ingredient not found');
        res.json({ changes: result.changes });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (err.message && err.message.includes('FOREIGN KEY')) {
          throw new HttpError(409, 'Ingredient is referenced by menu items or usage records');
        }
        throw err;
      }
    })
  );

  app.get(
    '/ingredients/check/:name',
    asyncHandler(async (req, res) => {
      const row = await dbGet(
        'SELECT id FROM ingredients WHERE LOWER(name) = LOWER(?)',
        [req.params.name]
      );
      res.json({ exists: Boolean(row), id: row ? row.id : null });
    })
  );

  // Menu Items
  app.get(
    '/menu_items',
    asyncHandler(async (req, res) => {
      const nameFilter = typeof req.query.name === 'string' ? req.query.name.trim() : '';
      const items = nameFilter
        ? await dbAll(
            'SELECT * FROM menu_items WHERE LOWER(name) LIKE LOWER(?) ORDER BY name COLLATE NOCASE',
            [`%${nameFilter}%`]
          )
        : await dbAll('SELECT * FROM menu_items ORDER BY name COLLATE NOCASE');

      const recipeRows = await dbAll(
        `SELECT mi.menu_item_id, mi.ingredient_id, mi.quantity_per_serving,
                i.name, i.unit, i.price_per_unit
         FROM menu_item_ingredients mi
         JOIN ingredients i ON mi.ingredient_id = i.id
         ORDER BY i.name COLLATE NOCASE`
      );

      const recipeByMenuId = new Map();
      for (const row of recipeRows) {
        if (!recipeByMenuId.has(row.menu_item_id)) {
          recipeByMenuId.set(row.menu_item_id, []);
        }
        recipeByMenuId.get(row.menu_item_id).push({
          id: row.ingredient_id,
          ingredient_id: row.ingredient_id,
          name: row.name,
          unit: row.unit,
          price_per_unit: row.price_per_unit,
          quantity_per_serving: row.quantity_per_serving,
        });
      }

      const data = items.map((item) => ({
        ...item,
        ingredients: recipeByMenuId.get(item.id) || [],
      }));

      res.json({ data });
    })
  );

  app.post(
    '/menu_items',
    asyncHandler(async (req, res) => {
      const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
      const baseCost =
        req.body.base_cost === undefined || req.body.base_cost === ''
          ? 0
          : parseFiniteNumber(req.body.base_cost);

      if (!name) throw new HttpError(400, 'Menu item name is required');
      if (!Number.isFinite(baseCost) || baseCost < 0) {
        throw new HttpError(400, 'Valid non-negative base_cost is required');
      }

      const result = await dbRun(
        'INSERT INTO menu_items (name, description, base_cost) VALUES (?, ?, ?)',
        [name, description, baseCost]
      );
      const created = await dbGet('SELECT * FROM menu_items WHERE id = ?', [result.lastID]);
      res.status(201).json({ id: result.lastID, data: { ...created, ingredients: [] } });
    })
  );

  app.put(
    '/menu_items/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid menu item id');
      const existing = await dbGet('SELECT * FROM menu_items WHERE id = ?', [id]);
      if (!existing) throw new HttpError(404, 'Menu item not found');

      const name = typeof req.body.name === 'string' ? req.body.name.trim() : existing.name;
      const description =
        typeof req.body.description === 'string' ? req.body.description.trim() : existing.description;
      const baseCost =
        req.body.base_cost !== undefined ? parseFiniteNumber(req.body.base_cost) : existing.base_cost;

      if (!name) throw new HttpError(400, 'Menu item name is required');
      if (!Number.isFinite(baseCost) || baseCost < 0) {
        throw new HttpError(400, 'Valid non-negative base_cost is required');
      }

      const result = await dbRun(
        'UPDATE menu_items SET name = ?, description = ?, base_cost = ? WHERE id = ?',
        [name, description, baseCost, id]
      );
      res.json({ changes: result.changes });
    })
  );

  app.delete(
    '/menu_items/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid menu item id');
      try {
        const result = await dbRun('DELETE FROM menu_items WHERE id = ?', [id]);
        if (result.changes === 0) throw new HttpError(404, 'Menu item not found');
        res.json({ changes: result.changes });
      } catch (err) {
        if (err instanceof HttpError) throw err;
        if (err.message && err.message.includes('FOREIGN KEY')) {
          throw new HttpError(409, 'Menu item has recorded usage entries');
        }
        throw err;
      }
    })
  );

  app.post(
    '/menu_items/:id/ingredients',
    asyncHandler(async (req, res) => {
      const menuItemId = Number(req.params.id);
      const ingredientId = Number(req.body.ingredient_id);
      const qtyPerServing = parseFiniteNumber(req.body.quantity_per_serving);

      if (!Number.isInteger(menuItemId) || menuItemId <= 0) {
        throw new HttpError(400, 'Invalid menu item id');
      }
      if (!Number.isInteger(ingredientId) || ingredientId <= 0) {
        throw new HttpError(400, 'Valid ingredient_id is required');
      }
      if (!Number.isFinite(qtyPerServing) || qtyPerServing <= 0) {
        throw new HttpError(400, 'Valid positive quantity_per_serving is required');
      }

      const menuExists = await dbGet('SELECT id FROM menu_items WHERE id = ?', [menuItemId]);
      if (!menuExists) throw new HttpError(404, 'Menu item not found');

      const ingExists = await dbGet('SELECT id FROM ingredients WHERE id = ?', [ingredientId]);
      if (!ingExists) throw new HttpError(404, 'Ingredient not found');

      const result = await dbRun(
        `INSERT INTO menu_item_ingredients (menu_item_id, ingredient_id, quantity_per_serving)
         VALUES (?, ?, ?)
         ON CONFLICT(menu_item_id, ingredient_id)
         DO UPDATE SET quantity_per_serving = excluded.quantity_per_serving`,
        [menuItemId, ingredientId, qtyPerServing]
      );
      res.status(201).json({ id: result.lastID });
    })
  );

  app.get(
    '/menu_items/:id/ingredients',
    asyncHandler(async (req, res) => {
      const rows = await dbAll(
        `SELECT mi.*, i.name AS ingredient_name, i.unit, i.price_per_unit
         FROM menu_item_ingredients mi
         JOIN ingredients i ON mi.ingredient_id = i.id
         WHERE mi.menu_item_id = ?`,
        [req.params.id]
      );
      res.json({ data: rows });
    })
  );

  app.get(
    '/menu_items/check/:name',
    asyncHandler(async (req, res) => {
      const row = await dbGet(
        'SELECT id FROM menu_items WHERE LOWER(name) = LOWER(?)',
        [req.params.name]
      );
      res.json({ exists: Boolean(row), id: row ? row.id : null });
    })
  );

  // Daily Usage (menu items)
  app.post(
    '/daily_usage',
    asyncHandler(async (req, res) => {
      const { date } = req.body;
      const menuItemId = Number(req.body.menu_item_id);
      const quantityUsed = parseFiniteNumber(req.body.quantity_used ?? 1);

      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      if (!Number.isInteger(menuItemId) || menuItemId <= 0) {
        throw new HttpError(400, 'Valid menu_item_id is required');
      }
      if (!Number.isFinite(quantityUsed) || quantityUsed <= 0) {
        throw new HttpError(400, 'Valid positive quantity_used is required');
      }

      const payload = await withTransaction(async () => {
        await ensureDayNotFinalized(date);
        const menuItem = await dbGet('SELECT * FROM menu_items WHERE id = ?', [menuItemId]);
        if (!menuItem) throw new HttpError(404, 'Menu item not found');

        const recipe = await dbAll(
          `SELECT mi.ingredient_id, mi.quantity_per_serving, i.name, i.available_quantity
           FROM menu_item_ingredients mi
           JOIN ingredients i ON mi.ingredient_id = i.id
           WHERE mi.menu_item_id = ?`,
          [menuItemId]
        );

        for (const item of recipe) {
          const needed = item.quantity_per_serving * quantityUsed;
          if (item.available_quantity + 1e-9 < needed) {
            throw new HttpError(
              400,
              `Insufficient stock for ${item.name}: need ${needed}, available ${item.available_quantity}`
            );
          }
        }

        for (const item of recipe) {
          const needed = item.quantity_per_serving * quantityUsed;
          await dbRun(
            'UPDATE ingredients SET available_quantity = MAX(0, available_quantity - ?) WHERE id = ?',
            [needed, item.ingredient_id]
          );
        }

        const insertRes = await dbRun(
          'INSERT INTO daily_usage (date, menu_item_id, quantity_used) VALUES (?, ?, ?)',
          [date, menuItemId, quantityUsed]
        );
        const created = await dbGet(
          `SELECT du.*, mi.name AS menu_item_name
           FROM daily_usage du
           JOIN menu_items mi ON du.menu_item_id = mi.id
           WHERE du.id = ?`,
          [insertRes.lastID]
        );
        return { success: true, id: insertRes.lastID, data: created };
      });

      res.status(201).json(payload);
    })
  );

  app.get(
    '/daily_usage/:date',
    asyncHandler(async (req, res) => {
      const { date } = req.params;
      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      const rows = await dbAll(
        `SELECT du.*, mi.name AS menu_item_name
         FROM daily_usage du
         JOIN menu_items mi ON du.menu_item_id = mi.id
         WHERE du.date = ?
         ORDER BY du.id DESC`,
        [date]
      );
      res.json({ data: rows });
    })
  );

  // Daily Direct Ingredient Usage
  app.post(
    '/daily_ingredient_usage',
    asyncHandler(async (req, res) => {
      const { date } = req.body;
      const rawName = req.body.name ?? req.body.ingredient_name;
      const name = typeof rawName === 'string' ? rawName.trim() : '';
      const quantityUsed = parseFiniteNumber(req.body.quantity_used);

      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      if (!name) throw new HttpError(400, 'Ingredient name is required');
      if (!Number.isFinite(quantityUsed) || quantityUsed <= 0) {
        throw new HttpError(400, 'Valid positive quantity_used is required');
      }

      const payload = await withTransaction(async () => {
        await ensureDayNotFinalized(date);
        const ingredient = await dbGet(
          'SELECT id, name, unit, price_per_unit, available_quantity FROM ingredients WHERE LOWER(name) = LOWER(?)',
          [name]
        );
        if (!ingredient) throw new HttpError(400, 'Ingredient not found');
        if (ingredient.available_quantity + 1e-9 < quantityUsed) {
          throw new HttpError(400, 'Insufficient stock');
        }

        const insertRes = await dbRun(
          'INSERT INTO daily_ingredient_usage (date, ingredient_id, quantity_used) VALUES (?, ?, ?)',
          [date, ingredient.id, quantityUsed]
        );
        await dbRun(
          'UPDATE ingredients SET available_quantity = MAX(0, available_quantity - ?) WHERE id = ?',
          [quantityUsed, ingredient.id]
        );

        const created = await dbGet(
          `SELECT du.*, i.name, i.unit, i.price_per_unit
           FROM daily_ingredient_usage du
           JOIN ingredients i ON du.ingredient_id = i.id
           WHERE du.id = ?`,
          [insertRes.lastID]
        );
        return { id: insertRes.lastID, data: created };
      });

      res.status(201).json(payload);
    })
  );

  app.get(
    '/daily_ingredient_usage/:date',
    asyncHandler(async (req, res) => {
      const { date } = req.params;
      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      const rows = await dbAll(
        `SELECT du.*, i.name, i.unit, i.price_per_unit
         FROM daily_ingredient_usage du
         JOIN ingredients i ON du.ingredient_id = i.id
         WHERE du.date = ?
         ORDER BY du.id DESC`,
        [date]
      );
      res.json({ data: rows });
    })
  );

  // Expenditures
  app.get(
    '/expenditures',
    asyncHandler(async (_req, res) => {
      const rows = await dbAll('SELECT * FROM expenditures ORDER BY date DESC, id DESC');
      res.json({ data: rows });
    })
  );

  app.post(
    '/expenditures',
    asyncHandler(async (req, res) => {
      const { date } = req.body;
      const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
      const amount = parseFiniteNumber(req.body.amount);
      const notes = typeof req.body.notes === 'string' ? req.body.notes.trim() : '';

      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      if (!description) throw new HttpError(400, 'Expenditure description is required');
      if (!Number.isFinite(amount) || amount < 0) {
        throw new HttpError(400, 'Valid non-negative amount is required');
      }

      await ensureDayNotFinalized(date);
      const result = await dbRun(
        'INSERT INTO expenditures (date, description, amount, notes) VALUES (?, ?, ?, ?)',
        [date, description, amount, notes]
      );
      const created = await dbGet('SELECT * FROM expenditures WHERE id = ?', [result.lastID]);
      res.status(201).json({ id: result.lastID, data: created });
    })
  );

  app.put(
    '/expenditures/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid expenditure id');

      const existing = await dbGet('SELECT * FROM expenditures WHERE id = ?', [id]);
      if (!existing) throw new HttpError(404, 'Expenditure not found');

      const date = req.body.date !== undefined ? req.body.date : existing.date;
      const description =
        typeof req.body.description === 'string' ? req.body.description.trim() : existing.description;
      const amount =
        req.body.amount !== undefined ? parseFiniteNumber(req.body.amount) : existing.amount;
      const notes =
        typeof req.body.notes === 'string' ? req.body.notes.trim() : existing.notes ?? '';

      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      if (!description) throw new HttpError(400, 'Expenditure description is required');
      if (!Number.isFinite(amount) || amount < 0) {
        throw new HttpError(400, 'Valid non-negative amount is required');
      }

      await ensureDayNotFinalized(existing.date);
      if (date !== existing.date) await ensureDayNotFinalized(date);

      const result = await dbRun(
        'UPDATE expenditures SET date = ?, description = ?, amount = ?, notes = ? WHERE id = ?',
        [date, description, amount, notes, id]
      );
      const updated = await dbGet('SELECT * FROM expenditures WHERE id = ?', [id]);
      res.json({ changes: result.changes, data: updated });
    })
  );

  app.delete(
    '/expenditures/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, 'Invalid expenditure id');

      const existing = await dbGet('SELECT * FROM expenditures WHERE id = ?', [id]);
      if (!existing) throw new HttpError(404, 'Expenditure not found');

      await ensureDayNotFinalized(existing.date);
      const result = await dbRun('DELETE FROM expenditures WHERE id = ?', [id]);
      res.json({ changes: result.changes });
    })
  );

  app.get(
    '/expenditures/check/:description',
    asyncHandler(async (req, res) => {
      const row = await dbGet(
        'SELECT id FROM expenditures WHERE LOWER(description) = LOWER(?)',
        [req.params.description]
      );
      res.json({ exists: Boolean(row), id: row ? row.id : null });
    })
  );

  // Weekly Budget
  app.get(
    '/budget/:week_start_date',
    asyncHandler(async (req, res) => {
      const weekStart = req.params.week_start_date;
      if (!isValidDateString(weekStart)) {
        throw new HttpError(400, 'Valid YYYY-MM-DD week_start_date is required');
      }
      const row = await dbGet(
        'SELECT id, week_start_date, budget_amount FROM budget WHERE week_start_date = ? ORDER BY id DESC LIMIT 1',
        [weekStart]
      );
      res.json({
        week_start_date: weekStart,
        budget_amount: row ? row.budget_amount : 0,
        exists: Boolean(row),
      });
    })
  );

  app.post(
    '/budget',
    asyncHandler(async (req, res) => {
      const { week_start_date: weekStart } = req.body;
      const budgetAmount = parseFiniteNumber(req.body.budget_amount);
      if (!isValidDateString(weekStart)) {
        throw new HttpError(400, 'Valid YYYY-MM-DD week_start_date is required');
      }
      if (!Number.isFinite(budgetAmount) || budgetAmount < 0) {
        throw new HttpError(400, 'Valid non-negative budget_amount is required');
      }

      const saved = await withTransaction(async () => {
        await dbRun('DELETE FROM budget WHERE week_start_date = ?', [weekStart]);
        const insertRes = await dbRun(
          'INSERT INTO budget (week_start_date, budget_amount) VALUES (?, ?)',
          [weekStart, budgetAmount]
        );
        return {
          id: insertRes.lastID,
          week_start_date: weekStart,
          budget_amount: budgetAmount,
        };
      });

      res.json(saved);
    })
  );

  // Reports
  app.get(
    '/reports/weekly/:week_start_date',
    asyncHandler(async (req, res) => {
      const weekStart = req.params.week_start_date;
      if (!isValidDateString(weekStart)) {
        throw new HttpError(400, 'Valid YYYY-MM-DD week_start_date is required');
      }
      const weekEnd = addDays(weekStart, 6);

      const ingredientRows = await dbAll(
        `SELECT date, ingredient_id, ingredient_name, unit,
                SUM(quantity_used) AS quantity_used,
                SUM(cost) AS cost
         FROM (
           SELECT du.date AS date,
                  i.id AS ingredient_id,
                  i.name AS ingredient_name,
                  i.unit AS unit,
                  du.quantity_used * mi.quantity_per_serving AS quantity_used,
                  du.quantity_used * mi.quantity_per_serving * i.price_per_unit AS cost
           FROM daily_usage du
           JOIN menu_item_ingredients mi ON du.menu_item_id = mi.menu_item_id
           JOIN ingredients i ON mi.ingredient_id = i.id
           WHERE du.date >= ? AND du.date <= ?
           UNION ALL
           SELECT diu.date AS date,
                  i.id AS ingredient_id,
                  i.name AS ingredient_name,
                  i.unit AS unit,
                  diu.quantity_used AS quantity_used,
                  diu.quantity_used * i.price_per_unit AS cost
           FROM daily_ingredient_usage diu
           JOIN ingredients i ON diu.ingredient_id = i.id
           WHERE diu.date >= ? AND diu.date <= ?
         ) combined
         GROUP BY date, ingredient_id, ingredient_name, unit
         ORDER BY date ASC, ingredient_name COLLATE NOCASE ASC`,
        [weekStart, weekEnd, weekStart, weekEnd]
      );

      const expenditures = await dbAll(
        `SELECT id, date, description, amount, notes
         FROM expenditures
         WHERE date >= ? AND date <= ?
         ORDER BY date ASC, id ASC`,
        [weekStart, weekEnd]
      );

      const ingredientCost = ingredientRows.reduce((sum, row) => sum + Number(row.cost || 0), 0);
      const otherExpendituresCost = expenditures.reduce(
        (sum, row) => sum + Number(row.amount || 0),
        0
      );

      res.json({
        week_start_date: weekStart,
        week_end_date: weekEnd,
        data: ingredientRows,
        expenditures,
        summary: {
          ingredientCost,
          otherExpendituresCost,
          totalSpent: ingredientCost + otherExpendituresCost,
        },
      });
    })
  );

  app.get(
    '/reports/daily_expenditures/:date',
    asyncHandler(async (req, res) => {
      const { date } = req.params;
      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      const rows = await dbAll(
        `SELECT id, date, description, amount, notes
         FROM expenditures
         WHERE date = ?
         ORDER BY id DESC`,
        [date]
      );
      res.json({
        data: rows,
        total: rows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
      });
    })
  );

  // Finalize Day
  app.get(
    '/finalize_day/:date',
    asyncHandler(async (req, res) => {
      const { date } = req.params;
      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      const row = await dbGet('SELECT finalized FROM finalized_days WHERE date = ?', [date]);
      res.json({ date, finalized: Boolean(row && row.finalized === 1) });
    })
  );

  app.post(
    '/finalize_day',
    asyncHandler(async (req, res) => {
      const { date } = req.body;
      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      await dbRun('INSERT OR REPLACE INTO finalized_days (date, finalized) VALUES (?, ?)', [
        date,
        1,
      ]);
      res.json({ date, finalized: true });
    })
  );

  app.delete(
    '/finalize_day/:date',
    asyncHandler(async (req, res) => {
      const { date } = req.params;
      if (!isValidDateString(date)) throw new HttpError(400, 'Valid YYYY-MM-DD date is required');
      await dbRun('INSERT OR REPLACE INTO finalized_days (date, finalized) VALUES (?, ?)', [
        date,
        0,
      ]);
      res.json({ date, finalized: false });
    })
  );

  app.use((err, _req, res, _next) => {
    const status = err instanceof HttpError ? err.status : 500;
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  const close = () =>
    new Promise((resolve, reject) => {
      db.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

  return { app, db, close };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(
      [
        'Kitchen Ledger API Server',
        '',
        'Usage: node server.js [--help]',
        '',
        'Environment variables:',
        '  PORT     HTTP listening port (default: 5000)',
        '  DB_PATH  Path to SQLite database file (default: backend/restaurant.db)',
      ].join('\n')
    );
    process.exit(0);
  }
  const port = Number(process.env.PORT) || 5000;
  const { app } = await createApp();
  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
}
