'use strict';
// Optional, Claude Code only: reads `claude agents --json` to find background
// jobs that are blocked but have no open queue item. Read only. Without the
// claude CLI, or with DQ_NO_AGENTS set, it finds nothing.
const { execFile } = require('child_process');

function listAgents() {
  return new Promise((resolve) => {
    execFile('claude', ['agents', '--json'], { timeout: 8000, maxBuffer: 4 << 20 }, (err, stdout) => {
      if (err) return resolve([]);
      try { resolve(JSON.parse(stdout)); } catch (_) { resolve([]); }
    });
  });
}

async function blockedWithoutItem(openItems) {
  const jobs = new Set(openItems.map((i) => i.worker && i.worker.job).filter(Boolean));
  const names = new Set(openItems.map((i) => i.worker && i.worker.name).filter(Boolean));
  const agents = await listAgents();
  return agents
    .filter((a) => a.kind === 'background' && a.state === 'blocked' && !jobs.has(a.id) && !names.has(a.name))
    .map((a) => ({ name: a.name, job: a.id }));
}

module.exports = { listAgents, blockedWithoutItem };
