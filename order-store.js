const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');

const CREATE_TABLE = `
  CREATE TABLE IF NOT EXISTS tallercontrol_order_store (
    singleton_id SMALLINT PRIMARY KEY CHECK (singleton_id = 1),
    orders JSONB NOT NULL CHECK (jsonb_typeof(orders) = 'array'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`;

function createOrderStore({ databaseUrl, filePath, pool: providedPool, requireDatabase = false } = {}) {
  const connectionString = typeof databaseUrl === 'string' ? databaseUrl.trim() : '';
  if (requireDatabase && !providedPool && !connectionString) {
    throw new Error('DATABASE_URL es obligatorio en producción para conservar las órdenes.');
  }
  const pool = providedPool || (connectionString
    ? new Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000
    })
    : null);
  if (!pool && !filePath) throw new Error('Se requiere una ruta local para guardar las órdenes.');

  let schemaPromise;

  async function ensureSchema() {
    if (!pool) return;
    if (!schemaPromise) {
      schemaPromise = pool.query(CREATE_TABLE).catch(error => {
        schemaPromise = undefined;
        throw error;
      });
    }
    await schemaPromise;
  }

  async function readOrders() {
    if (!pool) {
      let contents;
      try {
        contents = await fs.readFile(filePath, 'utf8');
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
      try {
        return JSON.parse(contents);
      } catch (error) {
        throw new Error('El archivo de órdenes no contiene JSON válido.');
      }
    }

    await ensureSchema();
    const result = await pool.query(
      'SELECT orders FROM tallercontrol_order_store WHERE singleton_id = 1'
    );
    return result.rows.length ? result.rows[0].orders : [];
  }

  async function writeOrders(orders) {
    if (!Array.isArray(orders)) throw new Error('Las órdenes deben ser una lista.');
    if (!pool) {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const temporaryFile = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      try {
        await fs.writeFile(temporaryFile, `${JSON.stringify(orders, null, 2)}\n`, { mode: 0o600 });
        await fs.rename(temporaryFile, filePath);
      } catch (error) {
        await fs.rm(temporaryFile, { force: true }).catch(() => {});
        throw error;
      }
      return;
    }

    await ensureSchema();
    await pool.query(`
      INSERT INTO tallercontrol_order_store (singleton_id, orders)
      VALUES (1, $1::jsonb)
      ON CONFLICT (singleton_id)
      DO UPDATE SET orders = EXCLUDED.orders, updated_at = CURRENT_TIMESTAMP
    `, [JSON.stringify(orders)]);
  }

  async function hasOrders() {
    if (!pool) {
      try {
        await fs.access(filePath);
        return true;
      } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
      }
    }

    await ensureSchema();
    const result = await pool.query(`
      SELECT EXISTS (
        SELECT 1 FROM tallercontrol_order_store WHERE singleton_id = 1
      ) AS present
    `);
    return result.rows[0].present;
  }

  return { readOrders, writeOrders, hasOrders };
}

module.exports = { createOrderStore };
