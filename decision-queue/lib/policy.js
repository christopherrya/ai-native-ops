'use strict';
// What the queue may approve. Defaults are narrow. To change them, the owner
// puts a policy.json in the pinned folder (see PINNED_DIR). Once that folder
// is owned by root or an administrator, agents cannot write there.
const fs = require('fs');
const path = require('path');

// Where pinned keys and policy.json live. Pinning is optional hardening: the
// folder only helps when your user account can't write to it.
function defaultPinnedDir(platform = process.platform) {
  if (platform === 'darwin') return '/Library/Application Support/decision-queue';
  if (platform === 'win32') return path.win32.join(process.env.ProgramData || 'C:\\ProgramData', 'decision-queue');
  return '/etc/decision-queue';
}
const PINNED_DIR = () => process.env.DQ_PINNED_DIR || defaultPinnedDir();
// The keys answers are checked against, by file name in PINNED_DIR. The
// passkey signs in the browser; the app key signs in the optional Mac app.
// Both stay trusted. The app key counts only when pinned.
const PINNED_KEYS = { passkey: 'passkey.json', app: 'app-key.json' };

// sealed:  a signed answer is the owner's approval, if the item shows exact text, target, cost and undo.
// touchid: like sealed, but only an answer signed with Touch ID in the Mac app
//          (the Secure Enclave app key) counts. macOS only; opt in with policy.json.
// attach:  listed in the queue so the owner sees it, but approved in the agent's own session.
// never:   dq ask refuses it.
const DEFAULT_POLICY = {
  approval_window_hours: 24,
  outward: {
    ticket: 'sealed',
    'chat-draft': 'sealed',
    'email-draft': 'sealed',
    'chat-send': 'never',
    'email-send': 'never',
    'crm-write': 'sealed',
    import: 'sealed',
    tool: 'sealed',
    other: 'sealed',
    spend: 'attach',
    launch: 'attach',
  },
};

const MODES = ['sealed', 'touchid', 'attach', 'never'];
const DRAFT_KINDS = ['chat-draft', 'email-draft'];
const RISKS = ['read-only', 'reversible', 'outward'];
const URGENCIES = ['now', 'today', 'week', 'whenever'];
// Areas are free text. This one is used when an item names none.
const DEFAULT_AREA = 'General';

function loadPolicy() {
  const p = JSON.parse(JSON.stringify(DEFAULT_POLICY));
  try {
    const over = JSON.parse(fs.readFileSync(path.join(PINNED_DIR(), 'policy.json'), 'utf8'));
    if (Number.isFinite(over.approval_window_hours)) p.approval_window_hours = over.approval_window_hours;
    for (const [k, v] of Object.entries(over.outward || {})) {
      if (MODES.includes(v)) p.outward[k] = v;
    }
  } catch (_) { /* no override */ }
  return p;
}

// How an item may be answered: 'queue' (plain), 'sealed', 'touchid', 'attach' or 'never'.
// A kind the policy doesn't name stays in the agent's session.
function modeFor(item, policy) {
  if (item.risk !== 'outward') return 'queue';
  return (policy || loadPolicy()).outward[item.kind] || 'attach';
}

function sealedMissing(item) {
  const need = ['text', 'target', 'cost', 'undo'];
  if (DRAFT_KINDS.includes(item.kind)) need.push('link');
  return need.filter((f) => !item[f] || !String(item[f]).trim());
}

// The command the owner runs, in their own terminal, to copy a public key
// into the pinned folder so only root or an administrator can change it.
// `content` is the JSON to write; it is embedded in the command so a file
// swapped in later can't be pinned by accident.
function pinCommand(fileName, content, { platform = process.platform, dir = PINNED_DIR() } = {}) {
  const json = JSON.stringify(content);
  if (platform === 'win32') {
    const dest = path.win32.join(dir, fileName);
    const lit = json.replace(/'/g, "''");
    return `# In PowerShell, run as Administrator:\nNew-Item -ItemType Directory -Force -Path '${dir}' | Out-Null; Set-Content -Path '${dest}' -Value '${lit}'; icacls '${dir}' /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX'`;
  }
  const group = platform === 'darwin' ? 'wheel' : 'root';
  const dest = dir + '/' + fileName;
  return `sudo mkdir -p "${dir}" && printf '%s\\n' '${json}' | sudo tee "${dest}" >/dev/null && sudo chown root:${group} "${dir}" "${dest}" && sudo chmod 755 "${dir}" && sudo chmod 644 "${dest}"`;
}

module.exports = { PINNED_DIR, defaultPinnedDir, PINNED_KEYS, DEFAULT_POLICY, MODES, DRAFT_KINDS, RISKS, URGENCIES, DEFAULT_AREA, loadPolicy, modeFor, sealedMissing, pinCommand };
