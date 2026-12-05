// Selfie obrigatória e exibição de fotos
async function exigirFoto(db, uid, tabela) {
  const r = await db.from(tabela).select('foto_em').eq('id', uid).maybeSingle();
  if (r.error || !r.data || r.data.foto_em) return;
  const tela = document.createElement('div');
  tela.style.cssText = 'position:fixed;inset:0;background:#fff;color:#17181a;z-index:9;padding:32px 20px;display:flex;flex-direction:column;gap:16px;font-size:18px';
  tela.innerHTML = '<h1 style="margin:0">Tire uma selfie</h1><p>Rosto bem iluminado, sem capacete e sem óculos escuros.</p>' +
    '<input type="file" accept="image/*" capture="user" aria-label="Tirar selfie" style="font:inherit"><p role="status"></p>';
  document.body.appendChild(tela);
  const campo = tela.querySelector('input'), aviso = tela.querySelector('[role=status]');
  await new Promise(pronto => campo.onchange = async () => {
    try {
      aviso.textContent = 'Enviando…';
      const img = new Image(); img.src = URL.createObjectURL(campo.files[0]); await img.decode();
      const k = Math.min(1, 600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.8));
      const e = await db.storage.from('fotos').upload(uid + '.jpg', blob, { upsert: true, contentType: 'image/jpeg' });
      if (e.error) throw e.error;
      const m = await db.rpc('marcar_foto'); if (m.error) throw m.error;
      tela.remove(); pronto();
    } catch (x) { aviso.textContent = 'Não deu certo: ' + x.message + '. Tente de novo.'; campo.value = ''; }
  });
}
const fotosVistas = {};
async function mostrarFoto(db, img, id) {
  if (img.dataset.id === id && img.src) return;
  img.dataset.id = id; img.removeAttribute('src'); img.hidden = true;
  const r = await db.storage.from('fotos').createSignedUrl(id + '.jpg', 3600);
  if (r.data && img.dataset.id === id) { img.src = r.data.signedUrl; img.hidden = false; }
}
function cpfValido(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  return [9, 10].every(n => {
    let s = 0; for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i);
    return (s * 10) % 11 % 10 === +c[n];
  });
}
