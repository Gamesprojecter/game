(() => {
  const links = [...document.querySelectorAll('a[href]')];
  const ids = links.map(a => {
    try { return new URL(a.href).pathname.match(/\/dl\/([a-f0-9]{8,64})/i)?.[1]; }
    catch { return null; }
  }).filter(Boolean);
  if (!ids.length || document.getElementById('fly-world-bridge-note')) return;
  const note = document.createElement('div');
  note.id = 'fly-world-bridge-note';
  note.textContent = 'Fly World Bridge is ready. Use RenderHub’s normal Download action for a model you are authorized to access, then open the extension popup to import that download.';
  Object.assign(note.style, { position:'fixed', zIndex:'2147483647', right:'16px', bottom:'16px', maxWidth:'360px', padding:'12px 16px', borderRadius:'12px', background:'#102238', color:'#eaf5ff', font:'13px/1.45 system-ui', border:'1px solid #4bd5c6', boxShadow:'0 8px 32px #0008' });
  document.documentElement.appendChild(note);
})();
