// Local dev server: serves web/ like Vercel does and runs the real guard script (apps-script/Code.gs)
// against an in-memory sheet. Sign-in and the mail server are stand-ins.  Run: npm run dev   (http://127.0.0.1:5173)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGas } from './gas.mjs';
import { runSend } from '../api/_relay.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..');
const WEB = path.join(ROOT, 'web');
const PORT = Number(process.env.PORT || 5173);
const DATA = path.join(DIR, '.data.json');
const HR = 'hr@demo.test', DEV = 'dev@demo.test';
const SEED = [
  ['Aarav Mehta', 'Finance'], ['Diya Sharma', 'HR'], ['Kabir Rao', 'Admin'], ['Meera Iyer', 'Academics'],
  ['Rohan Das', 'Transport'], ['Ananya Gupta', 'Academics'], ['Vihaan Singh', 'IT'], ['Ishita Verma', 'Sales'],
  ['Arjun Nair', 'Sports'], ['Sara Khan', 'Admissions'], ['Neha Joshi', 'Admissions'], ['Karan Malhotra', 'Finance']
].map(([name, dept]) => ({ name, dept, email: name.toLowerCase().replace(' ', '.') + '@demo.test' }));

let gas, outbox = [];
function seed() {
  gas = createGas({ developer: DEV, clientId: 'dev-client' });
  gas.setSetting('HR accounts', HR);
  gas.setSetting('App URL', `http://127.0.0.1:${PORT}`);
  // like a list typed straight into the sheet: Active left blank, so HR still has to pick the roster
  gas.setTab('Employees', SEED.map(p => [p.name, p.email, p.dept, '']));
  outbox = [];
  save();
}
function save() { fs.writeFileSync(DATA, JSON.stringify({ state: gas.dump(), outbox })); }
function load() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    gas = createGas({ developer: DEV, clientId: 'dev-client', state: d.state });
    outbox = d.outbox || [];
  } catch { seed(); }
}
load();

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.csv': 'text/csv; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const readBody = req => new Promise(r => { let b = ''; req.on('data', c => (b += c)); req.on('end', () => r(b)); });
function serveFile(res, file) {
  const full = path.resolve(file);
  if (!full.startsWith(WEB + path.sep) && !full.startsWith(DIR + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(full, (err, buf) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, buf, TYPES[path.extname(full)] || 'application/octet-stream'));
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = decodeURIComponent(url.pathname);
  try {
    if (req.method === 'POST' && p === '/api') {
      const out = gas.doPost(JSON.parse((await readBody(req)) || '{}'));
      for (const m of gas.outbox.splice(0)) outbox.unshift(m);
      save();
      return send(res, 200, out);
    }
    if (p === '/dev/accounts') {
      const emps = gas.tab('Employees').filter(r => r[3] !== 'Left').map(r => ({ email: r[1], name: r[0] }));
      return send(res, 200, [{ email: HR, name: 'HR Team', role: 'HR' }, { email: DEV, name: 'Developer', role: 'Developer' }, ...emps, { email: 'someone@elsewhere.test', name: 'Someone else', role: 'Not on the list' }]);
    }
    if (req.method === 'POST' && p === '/api/send') {
      // the real sending logic (api/_relay.js) with a stand-in mail server:
      // password "wrong" is refused like a bad login, bounce@demo.test is refused like an unknown address
      const out = await runSend(JSON.parse((await readBody(req)) || '{}'), {
        guard: async (action, token, data) => gas.doPost({ action, token, relayKey: gas.props.get('RELAY_KEY'), data }),
        transport: smtp => ({
          async sendMail(m) {
            if (smtp.pass === 'wrong') throw Object.assign(new Error('Invalid login'), { code: 'EAUTH' });
            if (m.to === 'bounce@demo.test') throw Object.assign(new Error('550 5.1.1 No such user'), { code: 'EENVELOPE', response: '550 5.1.1 No such user' });
            outbox.unshift({ via: 'smtp', from: `${m.from.name} <${m.from.address}>`, at: new Date().toISOString(), to: m.to, subject: m.subject, body: m.text, html: m.html });
          },
          close() {}
        })
      });
      for (const m of gas.outbox.splice(0)) outbox.unshift(m);
      save();
      return send(res, 200, out);
    }
    if (p === '/dev/outbox') return send(res, 200, outbox);
    if (p === '/dev/sheet') return send(res, 200, gas.dump().sheets);
    if (req.method === 'POST' && p === '/dev/reset') { seed(); return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && p === '/dev/setting') { const { k, v } = JSON.parse(await readBody(req)); gas.setSetting(k, v); save(); return send(res, 200, { ok: true }); }
    if (p === '/dev' || p === '/dev/') return serveFile(res, path.join(DIR, 'inbox.html'));
    // the same rewrites as vercel.json
    if (p === '/') return serveFile(res, path.join(WEB, 'index.html'));
    if (p === '/hr' || p === '/hr/') return serveFile(res, path.join(WEB, 'hr.html'));
    if (/^\/s\/[a-z0-9]+\/?$/i.test(p)) return serveFile(res, path.join(WEB, 's.html'));
    return serveFile(res, path.join(WEB, p));
  } catch (e) {
    console.error(e);
    send(res, 500, { ok: false, code: 'server', message: 'Dev server error' });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Secret Santa dev server: http://127.0.0.1:${PORT}  (dev inbox: /dev)`));
