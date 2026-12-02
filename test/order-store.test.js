const test = require('node:test');
const assert = require('node:assert/strict');
const { createOrderStore } = require('../order-store');

function createFakePool() {
  let storedOrders = null;
  const statements = [];
  return {
    statements,
    async query(sql, params = []) {
      const normalizedSql = sql.replace(/\s+/g, ' ').trim();
      statements.push(normalizedSql);
      if (normalizedSql.startsWith('CREATE TABLE IF NOT EXISTS')) return { rows: [] };
      if (normalizedSql.startsWith('SELECT orders FROM')) {
        return { rows: storedOrders === null ? [] : [{ orders: storedOrders }] };
      }
      if (normalizedSql.startsWith('SELECT EXISTS')) {
        return { rows: [{ present: storedOrders !== null }] };
      }
      if (normalizedSql.startsWith('INSERT INTO')) {
        storedOrders = JSON.parse(params[0]);
        return { rows: [] };
      }
      throw new Error(`Consulta inesperada: ${normalizedSql}`);
    }
  };
}

test('almacenamiento PostgreSQL crea el esquema una vez y conserva las órdenes', async () => {
  const pool = createFakePool();
  const store = createOrderStore({ pool, filePath: 'unused' });
  const orders = [{ id: 'OT-1049', plate: 'ABCD12' }];

  assert.equal(await store.hasOrders(), false);
  await store.writeOrders(orders);
  assert.deepEqual(await store.readOrders(), orders);
  assert.equal(await store.hasOrders(), true);
  assert.equal(pool.statements.filter(sql => sql.startsWith('CREATE TABLE')).length, 1);
  assert.ok(pool.statements.some(sql => sql.includes('ON CONFLICT (singleton_id)')));
});

test('producción exige DATABASE_URL en lugar de guardar en el sistema efímero', () => {
  assert.throws(
    () => createOrderStore({ filePath: 'data/ordenes.json', requireDatabase: true }),
    /DATABASE_URL es obligatorio/
  );
});
