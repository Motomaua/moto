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
function idadeEm(iso) {
  const [a, m, d] = iso.split('-').map(Number), h = new Date();
  let i = h.getFullYear() - a; if (h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) i--;
  return i;
}
// Quem se cadastrou antes de existir a data de nascimento precisa informar (uma vez só)
async function exigirNascimento(db, uid, tabela) {
  const r = await db.from(tabela).select('nascimento').eq('id', uid).maybeSingle();
  if (r.error || !r.data || r.data.nascimento) return;
  const tela = document.createElement('div');
  tela.style.cssText = 'position:fixed;inset:0;background:#fff;color:#17181a;z-index:9;padding:32px 20px;display:flex;flex-direction:column;gap:16px;font-size:18px';
  tela.innerHTML = '<h1 style="margin:0">Complete seu cadastro</h1><p>Informe sua data de nascimento, igual ao documento. Depois de salva, ela não pode ser alterada.</p>' +
    '<input type="date" aria-label="Data de nascimento" style="font:inherit;padding:10px"><button style="font:inherit;padding:12px">Salvar</button><p role="status"></p>';
  document.body.appendChild(tela);
  const campo = tela.querySelector('input'), aviso = tela.querySelector('[role=status]');
  await new Promise(pronto => tela.querySelector('button').onclick = async () => {
    if (!campo.value) return aviso.textContent = 'Informe a data.';
    const e = await db.rpc('completar_nascimento', { p_nasc: campo.value });
    if (e.error) return aviso.textContent = e.error.message;
    tela.remove(); pronto();
  });
}
// Meu perfil: nome, CPF e nascimento só leitura; troca de telefone e de foto
function montarPerfil(db, uid, tabela, alvo) {
  const box = document.getElementById(alvo); if (!box) return;
  box.innerHTML = '<details><summary>👤 Meu perfil</summary><div class="cartao form" id="perfil-corpo">' +
    '<img id="perfil-foto" alt="Minha foto" hidden style="width:120px;border-radius:12px">' +
    '<p id="perfil-dados" style="white-space:pre-line;margin:0"></p>' +
    '<label class="campo-data">Celular com DDD<input id="perfil-fone" inputmode="tel" autocomplete="tel"></label>' +
    '<button id="perfil-salvar" class="ok">Salvar telefone</button>' +
    '<label class="campo-data">Trocar foto (selfie)<input id="perfil-arq" type="file" accept="image/*" capture="user"></label>' +
    '<p id="perfil-msg" role="status"></p>' +
    '<small style="color:var(--suave)">Nome, CPF e data de nascimento não podem ser alterados. Em caso de erro, fale com o administrador.</small></div></details>';
  const q = id => box.querySelector('#' + id), msg = t => q('perfil-msg').textContent = t || '';
  const foto = async () => {
    const r = await db.storage.from('fotos').createSignedUrl(uid + '.jpg', 3600);
    if (r.data) { q('perfil-foto').src = r.data.signedUrl + '&t=' + Date.now(); q('perfil-foto').hidden = false; }
  };
  const carregar = async () => {
    const r = await db.from(tabela).select('nome,cpf,nascimento,telefone').eq('id', uid).maybeSingle();
    if (r.error || !r.data) return msg('Não foi possível carregar o perfil.');
    const d = r.data, c = d.cpf || '';
    q('perfil-dados').textContent = d.nome + '\nCPF: ***.' + c.slice(3, 6) + '.' + c.slice(6, 9) + '-**' +
      (d.nascimento ? '\nNascimento: ' + d.nascimento.split('-').reverse().join('/') : '');
    q('perfil-fone').value = d.telefone || '';
  };
  box.querySelector('details').addEventListener('toggle', e => { if (e.target.open) { carregar(); foto(); } });
  q('perfil-salvar').onclick = async () => {
    const t = q('perfil-fone').value.replace(/\D/g, '');
    if (!/^[1-9][1-9]9\d{8}$/.test(t.length > 11 && t.startsWith('55') ? t.slice(2) : t)) return msg('Celular inválido. Digite DDD + número.');
    const r = await db.rpc('atualizar_telefone', { p_telefone: t });
    if (r.error) return msg(r.error.message);
    msg('Telefone atualizado ✅'); carregar();
  };
  q('perfil-arq').onchange = async ev => {
    const arq = ev.target.files[0]; if (!arq) return;
    try {
      msg('Enviando foto…');
      const img = new Image(); img.src = URL.createObjectURL(arq); await img.decode();
      const k = Math.min(1, 600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.8));
      const e = await db.storage.from('fotos').upload(uid + '.jpg', blob, { upsert: true, contentType: 'image/jpeg' });
      if (e.error) throw e.error;
      const m = await db.rpc('marcar_foto'); if (m.error) throw m.error;
      msg('Foto atualizada ✅'); foto();
    } catch (x) { msg('Não deu certo: ' + x.message); }
    ev.target.value = '';
  };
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

// ---------- Avisos e campanhas do Adm
async function mostrarAvisos(db, publico, alvo) {
  try {
    const r = await db.rpc('avisos_ativos', { p_publico: publico });
    if (r.error || !r.data) return;
    let vistos = []; try { vistos = JSON.parse(localStorage.getItem('avisos') || '[]'); } catch {}
    const el = document.getElementById(alvo); el.replaceChildren();
    r.data.filter(a => !vistos.includes(a.id)).forEach(a => {
      const d = document.createElement('div'); d.className = 'aviso-campanha';
      const t = document.createElement('div'); t.innerHTML = '<strong></strong><span></span>';
      t.firstChild.textContent = a.titulo; t.lastChild.textContent = a.texto;
      const x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Fechar aviso');
      x.onclick = () => { try { localStorage.setItem('avisos', JSON.stringify([...vistos, a.id])); } catch {} d.remove(); };
      d.append(t, x); el.append(d);
    });
  } catch {}
}
function reais(n) { return 'R$ ' + Number(n || 0).toFixed(2).replace('.', ','); }
