'use strict';
document.getElementById('restart').addEventListener('click', async () => {
  const msg = document.getElementById('msg');
  msg.textContent = 'Restarting.';
  const r = await window.dqApp.restartServer();
  if (!r.ok) { msg.textContent = 'Restart failed: ' + r.error; return; }
  setTimeout(() => { location.href = 'http://localhost:4747/'; }, 1500);
});
