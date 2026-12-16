import express from 'express';
import sqlite3 from 'sqlite3';
import cors from 'cors';
const app = express();
const port = 5000;

app.use(cors());
app.use(express.json());

// Connect to SQLite database
const db = new sqlite3.Database('./restaurant.db', (err) => {
    if (err) console.error(`Error connecting to the SQLite database: ${err.message}`);
    console.log('Connected to the restaurant database.');
});

// Create tables
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      price_per_unit REAL NOT NULL,
      available_quantity REAL NOT NULL,
      unit TEXT NOT NULL
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      base_cost REAL NOT NULL
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS menu_item_ingredients (
      menu_item_id INTEGER,
      ingredient_id INTEGER,
      quantity_per_serving REAL NOT NULL,
      FOREIGN KEY(menu_item_id) REFERENCES menu_items(id),
      FOREIGN KEY(ingredient_id) REFERENCES ingredients(id),
      PRIMARY KEY(menu_item_id, ingredient_id)
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS daily_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      menu_item_id INTEGER,
      quantity_used REAL NOT NULL,
      FOREIGN KEY(menu_item_id) REFERENCES menu_items(id)
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS expenditures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS budget (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      week_start_date TEXT NOT NULL,
      budget_amount REAL NOT NULL
    )`);
  db.run(`
    CREATE TABLE IF NOT EXISTS daily_ingredient_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      ingredient_id INTEGER,
      quantity_used REAL NOT NULL,
      FOREIGN KEY(ingredient_id) REFERENCES ingredients(id)
    )`);
  // New: Create table for finalized days
  db.run(`CREATE TABLE IF NOT EXISTS finalized_days (
      date TEXT PRIMARY KEY,
      finalized INTEGER DEFAULT 0
    )`);
});

const dbAll = (query) => {
  return new Promise((resolve, reject) => {
    db.all(query, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
};


const dbRun = (query) => {
  return new Promise((resolve, reject) => {
    db.run(query, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
};

(async () => {
  try {
    let rows = await dbAll("PRAGMA table_info(ingredients)");
    if (!rows.some(row => row.name === 'critical_threshold')) {
      await dbRun("ALTER TABLE ingredients ADD COLUMN critical_threshold REAL DEFAULT 0");
    }
    rows = await dbAll("PRAGMA table_info(expenditures)");
    if (!rows.some(row => row.name === 'notes')) {
      await dbRun("ALTER TABLE expenditures ADD COLUMN notes TEXT DEFAULT ''");
    }
  } catch (err) {
    console.error(err.message);
  }
})();
// API Routes

app.get('/ingredients', (_req, res) => {
  db.all('SELECT * FROM ingredients', [], (err, rows) => {
    if (err) return res.status(400).json({ error: err.message });
    res.json({ data: rows });
  });
});

app.post('/ingredients', (req, res) => {
  const { name, price_per_unit, available_quantity, unit, critical_threshold = 0 } = req.body;
  db.run(
    'INSERT INTO ingredients (name, price_per_unit, available_quantity, unit, critical_threshold) VALUES (?, ?, ?, ?, ?)',
    [name, price_per_unit, available_quantity, unit, critical_threshold],
    function (err) {
      if (err) {
        res.status(400).json({ error: err.message });
      } else {
        res.json({ id: this.lastID });
      }
    }
  );
});

app.put('/ingredients/:id', (req, res) => {
  const { name, price_per_unit, available_quantity, unit } = req.body;
  db.run(
    'UPDATE ingredients SET name = ?, price_per_unit = ?, available_quantity = ?, unit = ? WHERE id = ?',
    [name, price_per_unit, available_quantity, unit, req.params.id],
    function (err) {
      if (err) {
        res.status(400).json({ error: err.message });
      } else {
        res.json({ changes: this.changes });
      }
    }
  );
});


app.delete('/ingredients/:id', (req, res) => {
  db.run('DELETE FROM ingredients WHERE id = ?', [req.params.id], function (err) {
    if (err) return res.status(400).json({ error: err.message });
    res.json({ changes: this.changes });
  });
});

app.get('/menu_items', (_req, res) => {
  db.all('SELECT * FROM menu_items', [], (err, rows) => {
    if (err) return res.status(400).json({ error: err.message });
    res.json({ data: rows });
  });
});

app.post('/menu_items', (req, res) => {
  const { name, description, base_cost } = req.body;
  db.run(
    'INSERT INTO menu_items (name, description, base_cost) VALUES (?, ?, ?)',
    [name, description, base_cost],
    function (err) {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ id: this.lastID });
    }
  );
});

app.put('/menu_items/:id', (req, res) => {
  const { name, description, base_cost } = req.body;
  db.run(
    'UPDATE menu_items SET name = ?, description = ?, base_cost = ? WHERE id = ?',
    [name, description, base_cost, req.params.id],
    function (err) {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ changes: this.changes });
    }
  );
});

app.delete('/menu_items/:id', (req, res) => {
  db.run('DELETE FROM menu_items WHERE id = ?', [req.params.id], function (err) {
    if (err) return res.status(400).json({ error: err.message });
    res.json({ changes: this.changes });
  });
});

app.post('/menu_items/:id/ingredients', (req, res) => {
  const { ingredient_id, quantity_per_serving } = req.body;
  db.run(
    'INSERT INTO menu_item_ingredients (menu_item_id, ingredient_id, quantity_per_serving) VALUES (?, ?, ?)',
    [req.params.id, ingredient_id, quantity_per_serving],
    function (err) {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ id: this.lastID });
    }
  );
});

app.get('/menu_items/:id/ingredients', (req, res) => {
  db.all(
    `SELECT mi.*, i.name AS ingredient_name, i.unit FROM menu_item_ingredients mi
     JOIN ingredients i ON mi.ingredient_id = i.id
     WHERE mi.menu_item_id = ?`,
    [req.params.id],
    (err, rows) => {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ data: rows });
    }
  );
});

// Daily Usage
app.post('/daily_usage', async (req, res) => {
  try {
    const { date, menu_item_id, quantity_used } = req.body;
    await dbRun(
      'INSERT INTO daily_usage (date, menu_item_id, quantity_used) VALUES (?, ?, ?)',
      [date, menu_item_id, quantity_used]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/daily_usage/:date', (req, res) => {
  db.all(
    'SELECT du.*, mi.name AS menu_item_name FROM daily_usage du JOIN menu_items mi ON du.menu_item_id = mi.id WHERE date = ?',
    [req.params.date],
    (err, rows) => {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ data: rows });
    }
  );
});

app.post('/daily_ingredient_usage', (req, res) => {
  const { date, name, quantity_used } = req.body;
  // Look up the ingredient in the inventory
  db.get('SELECT id, available_quantity, price_per_unit FROM ingredients WHERE name = ?', [name], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(400).json({ error: 'Ingredient not found' });
    if (row.available_quantity < quantity_used) return res.status(400).json({ error: 'Insufficient stock' });
    
    // Begin transaction for atomic update
    db.run('BEGIN TRANSACTION', (err) => {
      if (err) return res.status(500).json({ error: err.message });
      
      // Insert usage record within transaction
      db.run(
        'INSERT INTO daily_ingredient_usage (date, ingredient_id, quantity_used) VALUES (?, ?, ?)',
        [date, row.id, quantity_used],
        function(err) {
          if (err) {
            return db.run('ROLLBACK', () => res.status(500).json({ error: err.message }));
          }
          // Update inventory within transaction
          db.run(
            'UPDATE ingredients SET available_quantity = available_quantity - ? WHERE id = ?',
            [quantity_used, row.id],
            function(err) {
              if (err) {
                return db.run('ROLLBACK', () => res.status(500).json({ error: err.message }));
              }
              // Commit transaction after successful operations
              db.run('COMMIT', (err) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json({ id: this.lastID });
              });
            }
          );
        }
      );
    });
  });
});

// Add new endpoint for daily ingredient usage
app.get('/daily_ingredient_usage/:date', (req, res) => {
  const date = req.params.date;
  db.all(
    `SELECT du.*, i.name, i.unit, i.price_per_unit 
     FROM daily_ingredient_usage du
     JOIN ingredients i ON du.ingredient_id = i.id
     WHERE du.date = ?`,
    [date],
    (err, rows) => {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ data: rows });
    }
  );
});

app.post('/expenditures', (req, res) => {
  const { date, description, amount, notes = '' } = req.body;
  db.run(
    'INSERT INTO expenditures (date, description, amount, notes) VALUES (?, ?, ?, ?)',
    [date, description, amount, notes],
    function (err) {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ id: this.lastID });
    }
  );
});

app.get('/expenditures', (_req, res) => {
  db.all('SELECT * FROM expenditures', [], (err, rows) => {
    if (err) return res.status(400).json({ error: err.message });
    res.json({ data: rows });
  });
});

app.post('/budget', (req, res) => {
  const { week_start_date, budget_amount } = req.body;
  if (!week_start_date || isNaN(Date.parse(week_start_date)) || isNaN(parseFloat(budget_amount))) {
    return res.status(400).json({ error: 'Invalid week_start_date or budget_amount' });
  }
  db.run(
    'INSERT INTO budget (week_start_date, budget_amount) VALUES (?, ?)',
    [week_start_date, parseFloat(budget_amount)],
    function (err) {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ id: this.lastID });
    }
  );
});

// API Endpoints for Database Verification

app.get('/menu_items/check/:name', (req, res) => {
  db.get('SELECT id FROM menu_items WHERE name = ?', [req.params.name], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ exists: !!row });
  });
});

app.get('/ingredients/check/:name', (req, res) => {
  db.get('SELECT id FROM ingredients WHERE name = ?', [req.params.name], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ exists: !!row });
  });
});

app.get('/expenditures/check/:description', (req, res) => {
  db.get('SELECT id FROM expenditures WHERE description = ?', [req.params.description], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ exists: !!row });
  });
});

// Reports
app.get('/reports/weekly/:week_start_date', (req, res) => {
  const weekStart = req.params.week_start_date;
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  db.all(
    `SELECT du.date, i.name AS ingredient_name, i.unit, SUM(du.quantity_used * mi.quantity_per_serving) AS quantity_used,
            SUM(du.quantity_used * mi.quantity_per_serving * i.price_per_unit) AS cost
     FROM daily_usage du
     JOIN menu_item_ingredients mi ON du.menu_item_id = mi.menu_item_id
     JOIN ingredients i ON mi.ingredient_id = i.id
     WHERE du.date >= ? AND du.date < ?
     GROUP BY du.date, i.id, i.name, i.unit`,
    [weekStart, weekEnd.toISOString().split('T')[0]],
    (err, rows) => {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ data: rows });
    }
  );
});

// Daily Expenditures Report
app.get('/reports/daily_expenditures/:date', (req, res) => {
  const date = req.params.date;
  db.all(
    `SELECT date, description, amount, notes 
     FROM expenditures 
     WHERE date = ?
     ORDER BY date`,
    [date],
    (err, rows) => {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ 
        data: rows,
        total: rows.reduce((sum, row) => sum + row.amount, 0)
      });
    }
  );
});

// New: Finalize day endpoint
app.post('/finalize_day', (req, res) => {
  const { date } = req.body;
  db.run(
    'INSERT OR REPLACE INTO finalized_days (date, finalized) VALUES (?, ?)',
    [date, 1],
    function (err) {
      if (err) return res.status(400).json({ error: err.message });
      res.json({ finalized: true });
    }
  );
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});