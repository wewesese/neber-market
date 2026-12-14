const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.static(__dirname)); // دا index.html ژی راستەخۆ ڤەبیت

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('localhost')
    ? { rejectUnauthorized: false }
    : false
});

// چێکرنا خشتەیێ مەوادان ب شێوەیەکێ ئۆتۆماتیکی
async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      barcode TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'گشتی',
      unit TEXT DEFAULT 'pcs 1',
      cost_price NUMERIC DEFAULT 0,
      sell_price NUMERIC DEFAULT 0,
      wholesale_price NUMERIC DEFAULT 0,
      stock NUMERIC DEFAULT 0,
      mfg_date TEXT DEFAULT '',
      exp_date TEXT DEFAULT ''
    );
  `);
}
initDB().catch(console.error);

// ١. وەرگرتنا هەموو مەوادان بۆ PC و موبایلێ
app.get('/api/products', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM products ORDER BY name ASC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ٢. هاوکێشکرن و خەزنکرنا مەوادان ژ index.html بۆ PostgreSQL
app.post('/api/products/sync', async (req, res) => {
  const products = req.body.products || [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const p of products) {
      if (!p.barcode) continue;
      await client.query(`
        INSERT INTO products (id, barcode, name, category, unit, cost_price, sell_price, wholesale_price, stock, mfg_date, exp_date)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (barcode) DO UPDATE SET
          name = EXCLUDED.name,
          category = EXCLUDED.category,
          unit = EXCLUDED.unit,
          cost_price = EXCLUDED.cost_price,
          sell_price = EXCLUDED.sell_price,
          wholesale_price = EXCLUDED.wholesale_price,
          stock = EXCLUDED.stock,
          mfg_date = EXCLUDED.mfg_date,
          exp_date = EXCLUDED.exp_date
      `, [
        String(p.id || 'pg_' + Date.now()),
        String(p.barcode).trim(),
        String(p.name || '').trim(),
        p.category || 'گشتی',
        p.unit || 'pcs 1',
        Number(p.costPrice || 0),
        Number(p.sellPrice || 0),
        Number(p.wholesalePrice || 0),
        Number(p.stock || 0),
        p.mfgDate || '',
        p.expDate || ''
      ]);
    }
    await client.query('COMMIT');
    res.json({ ok: true, count: products.length });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ٣. ژێبرنا مەوادەکی ب بارکۆدی
app.delete('/api/products/:barcode', async (req, res) => {
  try {
    await pool.query('DELETE FROM products WHERE barcode = $1', [req.params.barcode]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Neber Market API running on port ' + PORT));
