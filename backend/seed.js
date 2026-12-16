import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp, resolveDbPath } from './server.js';

const __filename = fileURLToPath(import.meta.url);

function getLocalMonday(baseDate = new Date()) {
  const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const day = dt.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return formatLocalDate(dt);
}

function formatLocalDate(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function seedDatabase(options = {}) {
  const dbPath = resolveDbPath(options.dbPath);
  const { db, close } = await createApp({ dbPath });

  const dbGet = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });
  const dbRun = (sql, params = []) =>
    new Promise((resolve, reject) => {
      db.run(sql, params, function onRun(err) {
        if (err) reject(err);
        else resolve({ lastID: this.lastID, changes: this.changes });
      });
    });

  try {
    const existing = await dbGet('SELECT COUNT(*) AS count FROM ingredients');
    if (existing.count > 0 && !options.reset) {
      return { seeded: false, reason: 'Database already contains data (pass --reset to overwrite).' };
    }

    if (options.reset) {
      await dbRun('DELETE FROM daily_usage');
      await dbRun('DELETE FROM daily_ingredient_usage');
      await dbRun('DELETE FROM menu_item_ingredients');
      await dbRun('DELETE FROM menu_items');
      await dbRun('DELETE FROM ingredients');
      await dbRun('DELETE FROM expenditures');
      await dbRun('DELETE FROM budget');
      await dbRun('DELETE FROM finalized_days');
    }

    const baseDate = options.referenceDate ? new Date(`${options.referenceDate}T12:00:00`) : new Date();
    const today = formatLocalDate(baseDate);
    const weekStart = getLocalMonday(baseDate);

    const ingredients = [
      ['Basmati Rice', 95, 24, 'kg', 8],
      ['Paneer', 380, 3.5, 'kg', 4],
      ['Tomatoes', 48, 14, 'kg', 5],
      ['Cooking Oil', 155, 18, 'L', 5],
      ['Whole Wheat Flour', 46, 22, 'kg', 6],
      ['Garam Masala', 620, 1.2, 'kg', 1.5],
    ];

    const ingIds = {};
    for (const [name, price, qty, unit, threshold] of ingredients) {
      const res = await dbRun(
        `INSERT INTO ingredients (name, price_per_unit, available_quantity, unit, critical_threshold)
         VALUES (?, ?, ?, ?, ?)`,
        [name, price, qty, unit, threshold]
      );
      ingIds[name] = res.lastID;
    }

    const menus = [
      {
        name: 'Paneer Tikka Bowl',
        description: 'Spiced paneer served over steamed basmati rice',
        base_cost: 25,
        recipe: [
          ['Paneer', 0.2],
          ['Basmati Rice', 0.18],
          ['Tomatoes', 0.12],
          ['Cooking Oil', 0.04],
        ],
      },
      {
        name: 'Masala Tomato Soup',
        description: 'Slow-simmered spiced tomato soup with whole wheat croutons',
        base_cost: 15,
        recipe: [
          ['Tomatoes', 0.25],
          ['Whole Wheat Flour', 0.05],
          ['Garam Masala', 0.01],
        ],
      },
      {
        name: 'Butter Tandoori Roti',
        description: 'Whole wheat flatbread from the clay oven',
        base_cost: 6,
        recipe: [
          ['Whole Wheat Flour', 0.12],
          ['Cooking Oil', 0.01],
        ],
      },
    ];

    const menuIds = {};
    for (const item of menus) {
      const res = await dbRun(
        'INSERT INTO menu_items (name, description, base_cost) VALUES (?, ?, ?)',
        [item.name, item.description, item.base_cost]
      );
      menuIds[item.name] = res.lastID;
      for (const [ingName, qty] of item.recipe) {
        await dbRun(
          'INSERT INTO menu_item_ingredients (menu_item_id, ingredient_id, quantity_per_serving) VALUES (?, ?, ?)',
          [res.lastID, ingIds[ingName], qty]
        );
      }
    }

    await dbRun('INSERT INTO daily_usage (date, menu_item_id, quantity_used) VALUES (?, ?, ?)', [
      today,
      menuIds['Paneer Tikka Bowl'],
      12,
    ]);
    await dbRun('INSERT INTO daily_usage (date, menu_item_id, quantity_used) VALUES (?, ?, ?)', [
      today,
      menuIds['Masala Tomato Soup'],
      8,
    ]);
    await dbRun(
      'INSERT INTO daily_ingredient_usage (date, ingredient_id, quantity_used) VALUES (?, ?, ?)',
      [today, ingIds['Cooking Oil'], 1.5]
    );
    await dbRun(
      'INSERT INTO expenditures (date, description, amount, notes) VALUES (?, ?, ?, ?)',
      [today, 'Commercial LPG Refill', 1850, 'Main kitchen line']
    );
    await dbRun(
      'INSERT INTO expenditures (date, description, amount, notes) VALUES (?, ?, ?, ?)',
      [weekStart, 'Takeaway Kraft Containers', 740, 'Weekly packaging restock']
    );
    await dbRun('INSERT INTO budget (week_start_date, budget_amount) VALUES (?, ?)', [
      weekStart,
      15000,
    ]);

    return { seeded: true, weekStart, today };
  } finally {
    await close();
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(
      [
        'Kitchen Ledger Deterministic Database Seeder',
        '',
        'Usage: node seed.js [--reset] [--help]',
        '',
        'Options:',
        '  --reset  Clear existing tables before inserting sample kitchen data',
        '  --help   Show this help message',
      ].join('\n')
    );
    process.exit(0);
  }
  const reset = process.argv.includes('--reset');
  const result = await seedDatabase({ reset });
  console.log(JSON.stringify(result));
}
