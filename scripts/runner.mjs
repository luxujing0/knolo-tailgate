// Launch the three published Knolo tools in an empty home. No global configuration.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const tools = resolve(process.env.TAILGATE_TOOLS || join(root, 'tools'));
const packages = join(tools, 'node_modules', '@knolo');
export const read = path => JSON.parse(readFileSync(path, 'utf8'));
export const write = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n', {flag: 'wx'});
export const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
export const chapters = ['01-access', '02-crossing', '03-depth', '04-replay', '05-summary'];
export const queries = {
  access: 'rear access', crossing: 'strict crossing', depth: 'lane depth overloaded',
  replay: 'plan replay', summary: 'volume screen',
};

export function sandbox() {
  for (const [name, version] of Object.entries({ cli:'6.2.11', mcp:'0.2.4', box:'0.1.2', core:'6.2.4' })) {
    const pkg = join(packages, name, 'package.json');
    if (!existsSync(pkg) || read(pkg).version !== version) {
      throw new Error('Install the pinned tools using npm ci --prefix tools --ignore-scripts.');
    }
  }
  mkdirSync(join(root,'.work'), {recursive:true});
  const dir = mkdtempSync(join(root, '.work', 'run-'));
  const home = join(dir, 'home');
  mkdirSync(home);
  const env = { HOME:home, USERPROFILE:home, TMPDIR:dir, TEMP:dir, TMP:dir, NO_COLOR:'1' };
  for (const k of ['SystemRoot', 'WINDIR','LANG']) {
    if (process.env[k]) env[k] = process.env[k];
  }
  const options = {cwd:dir, env, windowsHide:true};
  const command = (name, args) => {
    const bin = { box:'knolo-box', cli:'knolo', mcp:'knolo-mcp' }[name];
    return [join(packages, name, 'bin', bin + '.mjs'), ...args];
  };
  function run(name, args) {
    const p = spawnSync(process.execPath, command(name, args), {
      ...options, encoding:'utf8', timeout:30000, maxBuffer:2 ** 22,
    });
    if (p.error) throw p.error;
    if (p.status !== 0) throw new Error([name, args[0], p.stderr, p.stdout].join(' ').trim());
    return p.stdout.trim();
  }
  function client(config) {
    const child = spawn(process.execPath, command('mcp', ['--config', config]), {
      ...options, stdio:['pipe','pipe','pipe'],
    });
    const pending = new Map();
    let count = 0;
    let errorText = '';
    child.stderr.on('data', chunk => { errorText = (errorText + chunk).slice(-1000); });
    const stop = error => {
      for (const item of pending.values()) {
        clearTimeout(item.timer);
        item.reject(error);
      }
      pending.clear();
    };
    child.on('error', stop);
    child.stdin.on('error', stop);
    child.on('close', code => stop(new Error('MCP closed (' + code + ') ' + errorText)));
    createInterface({input:child.stdout}).on('line', line => {
      let msg;
      try { msg = JSON.parse(line); } catch { stop(new Error('Invalid MCP response')); return; }
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error || msg.result?.isError) entry.reject(new Error(JSON.stringify(msg.error || msg.result.content)));
      else entry.resolve(msg.result);
    });
    function send(body) { child.stdin.write(JSON.stringify({ jsonrpc:'2.0', ...body }) + '\n'); }
    function request(method, params) {
      return new Promise((resolve, reject) => {
        const id = ++count;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error('MCP timed out at ' + method));
        }, 20000);
        pending.set(id, { resolve, reject, timer });
        send({ id, method, params });
      });
    }
    return {
      async connect() {
        const init = await request('initialize', { protocolVersion:'2025-11-25', capabilities:{},
          clientInfo:{name:'tailgate',version:'1.0.0'} });
        if (!init?.capabilities?.tools) throw new Error('Expected an MCP tool server.');
        send({method:'notifications/initialized'});
      },
      async invoke(name, args) {
        const response = await request('tools/call', { name, arguments:args });
        return response.structuredContent || JSON.parse(response.content[0].text);
      },
      close() {
        child.stdin.end();
        const timeout = setTimeout(() => child.kill(), 2000);
        timeout.unref();
        child.once('close', () => clearTimeout(timeout));
      },
    };
  }
  return {dir, home, run, client};
}
