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

export function createGas({ developer = 'dev@demo.test', timeZone = 'Asia/Kolkata', state = null } = {}) {
  let sheets = new Map(); // name -> 2D array of strings
  const props = new Map([['DEVELOPER', developer]]);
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
    CacheService: { getScriptCache: () => ({ get: k => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: k => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => developer }), getScriptTimeZone: () => timeZone },
    MailApp: { sendEmail: o => outbox.push({ via: 'script', at: new Date().toISOString(), ...o }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: s => ({ setMimeType: () => ({ getContent: () => s }) })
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

  const tokenFor = (action, email, data) => ctx.session_(action.startsWith('me.') ? 'emp' : 'hr', email, action.startsWith('me.') ? String(data?.code || '') : '').token;
  const doPost = body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  return {
    ctx, outbox, props,
    doPost,
    /** Call as a logged-in person: me.* actions as that employee on data.code's link, everything else as HR. */
    call: (action, email, data) => doPost({ action, token: email ? tokenFor(action, email, data) : '', data }),
    token: (role, email, code) => ctx.session_(role, email, code).token,
    tab: name => sheets.get(name).slice(1).map(r => r.slice()),
    setRaw: (name, rows) => { sheets.set(name, rows.map(r => r.map(String))); },
    relay: (action, email, data, relayKey = props.get('RELAY_KEY')) => doPost({ action, token: email ? tokenFor(action, email, data) : '', relayKey, data }),
    setTab: (name, rows) => { sheets.set(name, [sheets.get(name)[0], ...rows.map(r => r.map(String))]); },
    setSetting: (k, v) => ctx.setSetting_(k, v),
    fetchCount: () => fetchCount,
    clearCache: () => cache.clear(),
    dump: () => ({ sheets: Object.fromEntries(sheets), props: Object.fromEntries(props) })
  };
}
