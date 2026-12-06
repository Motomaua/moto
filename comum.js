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

// ---------- Mapa em tempo real (Leaflet + OpenStreetMap)
// Para muito movimento, troque TILES por um serviço com chave (ex.: MapTiler)
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
function distanciaM(a, b, c, d) {
  const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
function textoDistancia(m) { return m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km'; }
function minutosAte(m) { return Math.max(1, Math.round(m / 300)); } // ~18 km/h no bairro
// id: elemento do mapa; devolve null se a biblioteca não carregou (a tela segue sem mapa)
function criarMapa(id, emojiAlvo, emojiMoto) {
  const el = document.getElementById(id);
  if (!window.L || !el) return null;
  const mapa = L.map(el, { zoomControl: false, attributionControl: true }).setView([-3.13, -59.94], 16);
  L.tileLayer(TILES, { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
  const pino = (classe, emoji) => L.divIcon({ html: '<div class="pino ' + classe + '">' + emoji + '</div>', className: '', iconSize: [38, 38], iconAnchor: [19, 19] });
  let alvo = null, moto = null;
  return {
    atualizar(a, m) { // a e m: {lat, lng} ou null
      if (a && !alvo) alvo = L.marker([a.lat, a.lng], { icon: pino('pessoa', emojiAlvo) }).addTo(mapa);
      else if (a) alvo.setLatLng([a.lat, a.lng]);
      if (m && !moto) moto = L.marker([m.lat, m.lng], { icon: pino('moto', emojiMoto) }).addTo(mapa);
      else if (m) moto.setLatLng([m.lat, m.lng]);
      else if (moto) { mapa.removeLayer(moto); moto = null; }
      mapa.invalidateSize();
      const pts = [a, m].filter(Boolean).map(p => [p.lat, p.lng]);
      if (pts.length > 1) mapa.fitBounds(pts, { padding: [46, 46], maxZoom: 17, animate: false });
      else if (pts.length) mapa.setView(pts[0], 16, { animate: false });
    }
  };
}
