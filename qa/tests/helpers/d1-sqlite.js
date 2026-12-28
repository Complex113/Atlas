// Zero-dependency Cloudflare D1 SQLite adapter for automated QA tests.
// Uses built-in `node:sqlite` on Node 22+ when available, and falls back seamlessly
// to a persistent `python3` sqlite3 worker over stdio on Node 18/20.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_DIR = path.resolve(__dirname, '../../../worker/migrations');
// Every migration in order, so the test database matches what the Worker expects after a deploy.
const MIGRATION_PATHS = fs.readdirSync(MIGRATION_DIR).filter((f) => f.endsWith('.sql')).sort()
  .map((f) => path.join(MIGRATION_DIR, f));

const PYTHON_SQLITE_DRIVER = `
import json, sqlite3, sys

conn = sqlite3.connect(":memory:")
conn.row_factory = sqlite3.Row
conn.execute("PRAGMA foreign_keys = ON;")

def run_stmt(sql, params):
    cur = conn.execute(sql, params)
    cols = [d[0] for d in cur.description] if cur.description else None
    rows = [dict(zip(cols, r)) for r in cur.fetchall()] if cols is not None else []
    changes = cur.rowcount if cur.rowcount is not None and cur.rowcount >= 0 else 0
    last_id = cur.lastrowid
    return {"rows": rows, "changes": changes, "last_row_id": last_id}

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req = json.loads(line)
    rid = req.get("id")
    op = req.get("op")
    try:
        if op == "exec":
            conn.executescript(req["sql"])
            conn.commit()
            resp = {"id": rid, "ok": True, "result": {"ok": True}}
        elif op == "stmt":
            res = run_stmt(req["sql"], req.get("params") or [])
            conn.commit()
            resp = {"id": rid, "ok": True, "result": res}
        elif op == "batch":
            out = []
            try:
                conn.execute("BEGIN")
                for item in req.get("items") or []:
                    out.append(run_stmt(item["sql"], item.get("params") or []))
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            resp = {"id": rid, "ok": True, "result": out}
        elif op == "close":
            conn.close()
            resp = {"id": rid, "ok": True, "result": True}
            sys.stdout.write(json.dumps(resp) + "\\n")
            sys.stdout.flush()
            break
        else:
            raise ValueError("Unknown op: " + str(op))
    except Exception as exc:
        resp = {"id": rid, "ok": False, "error": str(exc)}
    sys.stdout.write(json.dumps(resp) + "\\n")
    sys.stdout.flush()
`;

function createPythonSqliteBackend() {
  const proc = spawn('python3', ['-u', '-c', PYTHON_SQLITE_DRIVER], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let seq = 0;
  let buffer = '';
  const pending = new Map();

  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch (e) { continue; }
      const entry = pending.get(msg.id);
      if (!entry) continue;
      pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new Error(msg.error || 'D1 SQLite error'));
    }
  });

  proc.on('exit', (code) => {
    for (const [, entry] of pending) {
      entry.reject(new Error(`Python SQLite driver exited (${code})`));
    }
    pending.clear();
  });

  const send = (payload) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      proc.stdin.write(JSON.stringify({ id, ...payload }) + '\n');
    });

  return {
    exec: (sql) => send({ op: 'exec', sql }),
    stmt: (sql, params) => send({ op: 'stmt', sql, params }),
    batch: (items) => send({ op: 'batch', items }),
    close: async () => {
      try { await send({ op: 'close' }); } catch (e) {}
      try { proc.kill(); } catch (e) {}
    },
  };
}

async function createNodeSqliteBackendIfAvailable() {
  try {
    const mod = await import('node:sqlite');
    if (!mod || !mod.DatabaseSync) return null;
    const db = new mod.DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    const runStmtSync = (sql, params) => {
      const stmt = db.prepare(sql);
      const trimmed = sql.trim().toUpperCase();
      if (trimmed.startsWith('SELECT') || trimmed.startsWith('PRAGMA') || /\bRETURNING\b/i.test(sql)) {
        const rows = stmt.all(...params).map((r) => ({ ...r }));
        return { rows, changes: 0, last_row_id: 0 };
      }
      const info = stmt.run(...params);
      return {
        rows: [],
        changes: Number(info?.changes ?? 0),
        last_row_id: Number(info?.lastInsertRowid ?? 0),
      };
    };
    return {
      exec: async (sql) => { db.exec(sql); },
      stmt: async (sql, params) => runStmtSync(sql, params),
      batch: async (items) => {
        db.exec('BEGIN');
        try {
          const out = items.map((it) => runStmtSync(it.sql, it.params));
          db.exec('COMMIT');
          return out;
        } catch (err) {
          try { db.exec('ROLLBACK'); } catch (e) {}
          throw err;
        }
      },
      close: async () => { try { db.close(); } catch (e) {} },
    };
  } catch (e) {
    return null;
  }
}

export async function createInMemoryD1({ migrationPath = MIGRATION_PATHS } = {}) {
  const backend = (await createNodeSqliteBackendIfAvailable()) || createPythonSqliteBackend();
  const paths = Array.isArray(migrationPath) ? migrationPath : [migrationPath];
  const schemaSql = paths.map((p) => fs.readFileSync(p, 'utf8')).join('\n');
  await backend.exec('PRAGMA foreign_keys = ON;\n' + schemaSql);

  function makeBoundStatement(sql, params = []) {
    const normParams = params.map((v) => (v === undefined ? null : v));
    return {
      _sql: sql,
      _params: normParams,
      bind(...nextParams) {
        return makeBoundStatement(sql, nextParams);
      },
      async first(colName) {
        const res = await backend.stmt(sql, normParams);
        const row = res.rows && res.rows.length > 0 ? res.rows[0] : null;
        if (!row) return null;
        return colName ? row[colName] : row;
      },
      async all() {
        const res = await backend.stmt(sql, normParams);
        return {
          success: true,
          results: res.rows || [],
          meta: { changes: res.changes || 0, last_row_id: res.last_row_id || 0 },
        };
      },
      async run() {
        const res = await backend.stmt(sql, normParams);
        return {
          success: true,
          results: res.rows || [],
          meta: { changes: res.changes || 0, last_row_id: res.last_row_id || 0 },
        };
      },
    };
  }

  return {
    prepare(sql) {
      return makeBoundStatement(sql, []);
    },
    async batch(statements) {
      const items = statements.map((s) => ({ sql: s._sql, params: s._params }));
      const results = await backend.batch(items);
      return results.map((res) => ({
        success: true,
        results: res.rows || [],
        meta: { changes: res.changes || 0, last_row_id: res.last_row_id || 0 },
      }));
    },
    async exec(sql) {
      await backend.exec(sql);
      return { count: 1, duration: 0 };
    },
    async close() {
      await backend.close();
    },
  };
}
