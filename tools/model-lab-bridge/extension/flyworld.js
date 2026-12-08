(() => {
  const API = 'https://fly-world-api.onrender.com';
  let busy = false;
  async function connect() {
    if (busy) return;
    const session = localStorage.getItem('fly_world_token');
    if (!session) return;
    busy = true;
    try {
      const response = await fetch(API + '/api/models/bridge-token', { method: 'POST', headers: { Authorization: 'Bearer ' + session } });
      if (!response.ok) return;
      const data = await response.json();
      await chrome.runtime.sendMessage({ type: 'FLYWORLD_SET_BRIDGE_TOKEN', token: data.token, apiUrl: API });
    } catch { /* Reconnect on the next interval. */ }
    finally { busy = false; }
  }
  connect();
  window.addEventListener('storage', connect);
  window.setInterval(connect, 5 * 60 * 1000);
})();
