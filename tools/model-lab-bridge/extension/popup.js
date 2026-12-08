const API_DEFAULT = 'https://fly-world-api.onrender.com';
const CHUNK = 512 * 1024;
const statusEl = document.getElementById('status');
const importButton = document.getElementById('import');
const messageEl = document.getElementById('message');
let state = null;
function say(text, error = false) { messageEl.textContent = text; messageEl.className = error ? 'error' : ''; }
async function refresh() {
  state = await chrome.runtime.sendMessage({ type: 'FLYWORLD_GET_STATUS' });
  if (!state?.connected) { statusEl.textContent = 'Open Fly World in another tab and sign in to connect this bridge.'; importButton.disabled = true; return; }
  if (!state.pending) { statusEl.textContent = 'Connected. No RenderHub download detected yet. Open a model you can download and use its normal Download action.'; importButton.disabled = true; return; }
  const host = new URL(state.pending.redirectUrl).host;
  statusEl.textContent = 'Download detected from ' + host + '. Click Import to grant access to this download host and transfer the archive.';
  importButton.disabled = false;
}
async function importLatest() {
  if (!state?.pending || !state.token) return;
  importButton.disabled = true; say('Requesting permission for the temporary download host…');
  try {
    const downloadUrl = new URL(state.pending.redirectUrl);
    const granted = await chrome.permissions.request({ origins: [downloadUrl.origin + '/*'] });
    if (!granted) throw new Error('Permission was not granted for the download host.');
    say('Downloading the archive through your existing RenderHub session…');
    const response = await fetch(state.pending.sourceUrl, { credentials: 'include', redirect: 'follow' });
    if (!response.ok) throw new Error('RenderHub download returned HTTP ' + response.status + '. Check that your browser session still has access.');
    const blob = await response.blob();
    if (!blob.size || blob.size > 100 * 1024 * 1024) throw new Error('Archive is empty or larger than 100 MB.');
    const filename = (response.headers.get('content-disposition') || '').match(/filename\*?=(?:UTF-8''|")?([^";]+)/i)?.[1] || 'RenderHub-model.zip';
    const uploadId = crypto.randomUUID();
    const total = Math.ceil(blob.size / CHUNK);
    if (total > 200) throw new Error('Archive exceeds the supported chunk count.');
    const api = state.apiUrl || API_DEFAULT;
    for (let i = 0; i < total; i++) {
      const chunk = await blob.slice(i * CHUNK, Math.min(blob.size, (i + 1) * CHUNK)).arrayBuffer();
      const result = await fetch(api + '/api/models/import/chunks/' + uploadId + '/' + i + '/' + total, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + state.token, 'Content-Type': 'application/octet-stream', 'X-File-Name': filename },
        body: chunk
      });
      if (!result.ok) { const data = await result.json().catch(() => ({})); throw new Error(data.error || 'Chunk upload failed at ' + (i + 1)); }
      say('Uploading model archive: ' + Math.round((i + 1) / total * 100) + '%');
    }
    say('Extracting and validating the GLB model…');
    const completed = await fetch(api + '/api/models/import/chunks/' + uploadId + '/complete', {
      method: 'POST', headers: { Authorization: 'Bearer ' + state.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ filename })
    });
    const data = await completed.json();
    if (!completed.ok) throw new Error(data.error || 'Model import failed');
    await chrome.runtime.sendMessage({ type: 'FLYWORLD_CLEAR_PENDING' });
    say('Imported: ' + data.originalName + ' · Model ID: ' + data.modelId);
    statusEl.textContent = 'Model successfully added to your Fly World Model Lab.';
  } catch (error) {
    say(error instanceof Error ? error.message : 'Import failed', true);
  } finally { await refresh(); }
}
importButton.addEventListener('click', importLatest);
refresh().catch(e => say(e.message, true));
