// Runs the real apps-script/Code.gs inside Node with small stand-ins for the Google services it uses.
// Used by the tests and by the local dev server. Nothing here is deployed.
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CODE = fs.readFileSync(path.join(ROOT, 'apps-script', 'Code.gs'), 'utf8');

const signed = buf => Array.from(buf, b => (b > 127 ? b - 256 : b));
const toBuf = v => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(v.map(b => b & 255)));

/** A dev sign-in token: what Google's tokeninfo would say, base64url-encoded. Only the fake below accepts it. */
export function devToken(email, extra = {}) {
  return 'dev.' + Buffer.from(JSON.stringify({ email, ...extra })).toString('base64url');
}

export function createGas({ developer = 'dev@demo.test', clientId = 'test-client', timeZone = 'Asia/Kolkata', state = null } = {}) {
  let sheets = new Map(); // name -> 2D array of strings
  const props = new Map([['DEVELOPER', developer], ['CLIENT_ID', clientId]]);
  const cache = new Map();
  const outbox = [];
  let fetchCount = 0;

  const makeSheet = name => {
    const sh = {
      getName: () => name,
      getDataRange: () => ({ getValues: () => { const d = sheets.get(name); return d.length ? d.map(r => r.slice()) : [['']]; } }),
      clearContents: () => { sheets.set(name, []); },
      appendRow: row => { sheets.get(name).push(row.map(v => String(v ?? ''))); },
      setFrozenRows: () => {},
      getRange: (r, c, nr, nc) => ({
        setNumberFormat: () => {},
        setValues: vals => {
          if (typeof r === 'string') return;
          const d = sheets.get(name);
          for (let i = 0; i < nr; i++) {
            while (d.length < r + i) d.push([]);
            const row = d[r - 1 + i];
            for (let j = 0; j < nc; j++) row[c - 1 + j] = String(vals[i][j] ?? '');
          }
        }
      })
    };
    return sh;
  };
  const ss = {
    getSheetByName: n => (sheets.has(n) ? makeSheet(n) : null),
    insertSheet: n => { sheets.set(n, []); return makeSheet(n); },
    getSheets: () => [...sheets.keys()].map(makeSheet)
  };

  const Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' },
    computeDigest: (alg, v) => signed(crypto.createHash('sha256').update(toBuf(v)).digest()),
    computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', toBuf(k)).update(toBuf(v)).digest()),
    base64Encode: b => toBuf(b).toString('base64'),
    base64Decode: s => signed(Buffer.from(s, 'base64')),
    getUuid: () => crypto.randomUUID(),
    newBlob: v => ({ getBytes: () => signed(toBuf(v)), getDataAsString: () => toBuf(v).toString('utf8') }),
    formatDate: (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  };
  const ctx = {
    console, JSON, Math, Date, Object, Array, String, Number, Error, encodeURIComponent, parseInt,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    Utilities,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => developer }), getScriptTimeZone: () => timeZone },
    MailApp: { sendEmail: o => outbox.push({ via: 'script', at: new Date().toISOString(), ...o }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: s => ({ setMimeType: () => ({ getContent: () => s }) })
    },
    UrlFetchApp: {
      fetch: url => {
        fetchCount++;
        const tok = decodeURIComponent(String(url).split('id_token=')[1] || '');
        const bad = { getResponseCode: () => 400, getContentText: () => '{"error":"invalid_token"}' };
        if (!tok.startsWith('dev.')) return bad;
        let p;
        try { p = JSON.parse(Buffer.from(tok.slice(4), 'base64url').toString('utf8')); } catch { return bad; }
        const body = {
          aud: p.aud ?? clientId, iss: p.iss ?? 'https://accounts.google.com', email: p.email,
          email_verified: String(p.email_verified ?? true), exp: String(p.exp ?? Math.floor(Date.now() / 1000) + 3600)
        };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(body) };
      }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'Code.gs' });

  if (state) {
    sheets = new Map(Object.entries(state.sheets));
    for (const [k, v] of Object.entries(state.props || {})) props.set(k, v);
  } else {
    ctx.setup();
  }

  const doPost = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  return {
    ctx, outbox, props,
    doPost,
    call: (action, email, data) => doPost({ action, token: email ? devToken(email) : '', data }),
    tab: name => sheets.get(name).slice(1).map(r => r.slice()),
    setRaw: (name, rows) => { sheets.set(name, rows.map(r => r.map(String))); },
    relay: (action, email, data, relayKey = props.get('RELAY_KEY')) => doPost({ action, token: email ? devToken(email) : '', relayKey, data }),
    setTab: (name, rows) => { sheets.set(name, [sheets.get(name)[0], ...rows.map(r => r.map(String))]); },
    setSetting: (k, v) => ctx.setSetting_(k, v),
    fetchCount: () => fetchCount,
    clearCache: () => cache.clear(),
    dump: () => ({ sheets: Object.fromEntries(sheets), props: Object.fromEntries(props) })
  };
}
