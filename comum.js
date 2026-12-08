'use strict';
// Funções compartilhadas entre o coletor (celular) e o painel (PC).

// Ao mudar a versão, mude também o "?v=" dos arquivos em index.html e painel.html e o nome do cache em sw.js.
// O "?v=" garante que a página e os scripts sejam sempre da mesma versão.
const VERSAO_APP = '2.2.0';
const ABA_LEITURAS = 'Conferencia';
const ABA_INFO = 'Info';
const COLUNAS_LEITURA = [
  'Código da Conferência', 'Patrimônio', 'Descrição', 'Filial Base', 'Filial Atual',
  'Setor', 'Usuário', 'Primeira Leitura', 'Última Leitura', 'Qtd Leituras', 'Origem', 'Situação'
];

const $ = id => document.getElementById(id);

// Se algum script falhar ao carregar, a tela não fica parada em "Verificando...".
window.addEventListener('error', () => {
  const el = document.getElementById('baseResumo');
  if (el && el.textContent === 'Verificando...') el.textContent = 'O app não carregou por completo. Feche e abra de novo, com internet.';
});

// Não funciona dentro de moldura (iframe) de outro site: evita clique induzido (clickjacking).
// O GitHub Pages não permite o cabeçalho frame-ancestors, então a proteção fica aqui.
if (window.top !== window.self) {
  document.documentElement.textContent = '';
  throw new Error('O app não pode ser aberto dentro de outra página.');
}

// ---------- Banco local (IndexedDB) ----------
let db = null;

function abrirBanco(nome) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(nome, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore('kv');
      d.createObjectStore('conferencias', { keyPath: 'codigo' });
      const s = d.createObjectStore('leituras', { keyPath: ['codigo', 'patrimonio'] });
      s.createIndex('porCodigo', 'codigo');
    };
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}

function operar(loja, modo, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(loja, modo);
    const req = fn(t.objectStore(loja));
    let resultado;
    if (req) req.onsuccess = () => { resultado = req.result; };
    t.oncomplete = () => resolve(resultado);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const kvLer = chave => operar('kv', 'readonly', s => s.get(chave));
const kvGravar = (chave, valor) => operar('kv', 'readwrite', s => s.put(valor, chave));
const confListar = () => operar('conferencias', 'readonly', s => s.getAll());
const confLer = codigo => operar('conferencias', 'readonly', s => s.get(codigo));
const confGravar = c => operar('conferencias', 'readwrite', s => s.put(c));
const leiturasDe = codigo => operar('leituras', 'readonly', s => s.index('porCodigo').getAll(codigo));
const leituraLer = (codigo, patrimonio) => operar('leituras', 'readonly', s => s.get([codigo, patrimonio]));
const leituraGravar = l => operar('leituras', 'readwrite', s => s.put(l));
const leituraApagar = (codigo, patrimonio) => operar('leituras', 'readwrite', s => s.delete([codigo, patrimonio]));

function apagarConferencia(codigo) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(['conferencias', 'leituras'], 'readwrite');
    t.objectStore('conferencias').delete(codigo);
    const cursor = t.objectStore('leituras').index('porCodigo').openKeyCursor(IDBKeyRange.only(codigo));
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (c) { t.objectStore('leituras').delete(c.primaryKey); c.continue(); }
    };
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

// ---------- Utilidades ----------
const doisDigitos = n => String(n).padStart(2, '0');

function dataHora(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return doisDigitos(d.getDate()) + '/' + doisDigitos(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' +
    doisDigitos(d.getHours()) + ':' + doisDigitos(d.getMinutes()) + ':' + doisDigitos(d.getSeconds());
}

// Converte "23/11/2026 17:02:11" de volta para milissegundos.
function lerDataHora(texto) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(texto || '').trim());
  if (!m) return 0;
  return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)).getTime();
}

// Data de aquisição pode vir como número de série do Excel.
function dataExcel(v) {
  if (v instanceof Date) return doisDigitos(v.getDate()) + '/' + doisDigitos(v.getMonth() + 1) + '/' + v.getFullYear();
  if (typeof v === 'number' && v > 59) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return doisDigitos(d.getUTCDate()) + '/' + doisDigitos(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }
  return v == null ? '' : String(v);
}

// Normaliza número de patrimônio: só dígitos, sem zeros à esquerda. Retorna '' se inválido.
function normalizarPatrimonio(v) {
  if (v == null) return '';
  let s = String(v).trim();
  if (/^\d+\.0+$/.test(s)) s = s.split('.')[0];
  if (!/^\d{1,9}$/.test(s)) return '';
  return String(Number(s));
}

function normalizarFilial(v) {
  const s = String(v == null ? '' : v).trim();
  return /^\d{1,4}$/.test(s) ? String(Number(s)) : '';
}

function situacaoDe(leitura) {
  if (!leitura.cadastrado) return 'Não cadastrado';
  return String(leitura.filialBase) === String(leitura.filialAtual) ? 'OK' : 'Transferência';
}

function escapar(texto) {
  return String(texto == null ? '' : texto)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function semAcento(texto) {
  return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
}

// Lê um arquivo de base (Excel do sistema ou base_ativos.txt) e devolve linhas padronizadas.
// Cada linha: { p: patrimônio, d: descrição, f: filial, dt: aquisição, v: valor, to: tipo ocorrência, cb: código do bem }
async function lerArquivoBase(arquivo) {
  conferirTamanho(arquivo, LIMITE_PLANILHA);
  const nome = arquivo.name.toLowerCase();
  let matriz;
  if (nome.endsWith('.txt') || nome.endsWith('.tsv') || nome.endsWith('.csv')) {
    const texto = await arquivo.text();
    const sep = texto.indexOf('\t') >= 0 ? '\t' : ';';
    matriz = texto.split('\n').map(l => l.replace(/\r$/, '').split(sep));
  } else {
    const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array' });
    let melhor = null;
    for (const nomeAba of wb.SheetNames) {
      const m = XLSX.utils.sheet_to_json(wb.Sheets[nomeAba], { header: 1, defval: null, blankrows: false });
      if (m.length && m[0].some(c => semAcento(c) === 'PATRIMONIO') && (!melhor || m.length > melhor.length)) melhor = m;
    }
    if (!melhor) throw new Error('Não encontrei uma aba com a coluna PATRIMONIO.');
    matriz = melhor;
  }
  const cab = matriz[0].map(semAcento);
  const col = nomes => cab.findIndex(c => nomes.includes(c));
  const iP = col(['PATRIMONIO']), iD = col(['DESCRICAO']), iF = col(['CODFILIAL', 'FILIAL']);
  if (iP < 0 || iD < 0 || iF < 0) throw new Error('A base precisa das colunas PATRIMONIO, DESCRICAO e CODFILIAL.');
  const iDt = col(['DTAQUISICAO']), iV = col(['VRBASE']), iTo = col(['TIPOOCORRENCIA']), iCb = col(['CODBEM']);
  const linhas = [];
  for (let i = 1; i < matriz.length; i++) {
    const r = matriz[i];
    if (!r || r.length < 3) continue;
    const f = normalizarFilial(r[iF]);
    if (!f) continue;
    linhas.push({
      p: normalizarPatrimonio(r[iP]),
      d: limparTexto(r[iD], 300),
      f,
      dt: iDt >= 0 ? r[iDt] : null,
      v: iV >= 0 ? r[iV] : null,
      to: iTo >= 0 ? r[iTo] : null,
      cb: iCb >= 0 ? r[iCb] : null
    });
  }
  if (!linhas.length) throw new Error('O arquivo não tem nenhuma linha válida.');
  return linhas;
}

// Colunas a mais do CSV do coletor: os dados da conferência, repetidos em cada linha.
const COLUNAS_INFO_CSV = ['Status', 'Dispositivo', 'Início', 'Finalização', 'Versão do app'];

// Lê um CSV separado por ponto e vírgula, com aspas. Tira o apóstrofo de proteção posto por celulaCsv.
function lerCsv(texto) {
  const linhas = [];
  let linha = [], campo = '', aspas = false;
  texto = texto.replace(/^\uFEFF/, '');
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === ';') { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some(c => c !== '')) linhas.push(linha);
      linha = [];
    } else campo += ch;
  }
  linha.push(campo);
  if (linha.some(c => c !== '')) linhas.push(linha);
  return linhas.map(r => r.map(c => c.replace(/^'(?=[=+\-@])/, '')));
}

// Lê um arquivo gerado pelo coletor (CSV ou Excel). Devolve { info, porCodigo: Map(código -> leituras) }.
async function lerArquivoConferencia(arq) {
  conferirTamanho(arq, LIMITE_PLANILHA);
  const ehCsv = /\.csv$/i.test(arq.name);
  const info = {};
  let m;
  if (ehCsv) {
    m = lerCsv(await arq.text());
  } else {
    const wb = XLSX.read(await arq.arrayBuffer(), { type: 'array' });
    const ws = wb.Sheets[ABA_LEITURAS];
    if (!ws) throw new Error('não é um arquivo do coletor (falta a aba "' + ABA_LEITURAS + '").');
    m = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false });
    if (wb.Sheets[ABA_INFO]) {
      for (const r of XLSX.utils.sheet_to_json(wb.Sheets[ABA_INFO], { header: 1, defval: '' })) info[semAcento(r[0])] = r[1];
    }
  }
  const cab = (m[0] || []).map(semAcento);
  const idx = COLUNAS_LEITURA.map(c => cab.indexOf(semAcento(c)));
  if (idx[0] < 0 || idx[1] < 0) throw new Error('não é um arquivo do coletor (colunas de código da conferência ou patrimônio não encontradas).');
  if (ehCsv && m[1]) {
    for (const c of COLUNAS_INFO_CSV) { const i = cab.indexOf(semAcento(c)); if (i >= 0) info[semAcento(c)] = m[1][i]; }
    info[semAcento('Código da Conferência')] = m[1][idx[0]];
    if (idx[4] >= 0) info.FILIAL = m[1][idx[4]];
    if (idx[6] >= 0) info.USUARIO = m[1][idx[6]];
  }
  const pega = (r, i) => idx[i] >= 0 ? r[idx[i]] : '';

  const porCodigo = new Map();
  for (let i = 1; i < m.length; i++) {
    const r = m[i];
    const codigo = String(pega(r, 0)).trim();
    if (codigo && !/^\d{3,4}-\d{8}-\d{2,3}$/.test(codigo)) throw new Error('código de conferência inválido na linha ' + (i + 1) + '.');
    const p = normalizarPatrimonio(pega(r, 1));
    if (!codigo || !p) continue;
    if (!porCodigo.has(codigo)) porCodigo.set(codigo, []);
    const filialBase = normalizarFilial(pega(r, 3));
    porCodigo.get(codigo).push({
      codigo, patrimonio: p,
      descricao: limparTexto(pega(r, 2), 300), filialBase, filialAtual: normalizarFilial(pega(r, 4)),
      cadastrado: filialBase !== '',
      setor: limparTexto(pega(r, 5), 120), usuario: limparTexto(pega(r, 6), 120),
      primeira: lerDataHora(pega(r, 7)), ultima: lerDataHora(pega(r, 8)),
      qtd: Math.min(Number(pega(r, 9)) || 1, 100000), origem: limparTexto(pega(r, 10), 40)
    });
  }
  // arquivo sem leituras, mas com o código na aba Info
  const codInfo = String(info[semAcento('Código da Conferência')] || '').trim();
  if (!porCodigo.size && /^\d{3,4}-\d{8}-\d{2,3}$/.test(codInfo)) porCodigo.set(codInfo, []);
  if (!porCodigo.size) throw new Error('nenhuma leitura encontrada no arquivo.');
  return { info, porCodigo };
}

// Junta uma leitura recebida com a que já existe (mesma plaqueta, mesma conferência).
function juntarLeituras(nova, antiga) {
  const maisNova = nova.ultima >= antiga.ultima ? nova : antiga;
  nova.primeira = Math.min(nova.primeira || antiga.primeira, antiga.primeira || nova.primeira);
  nova.ultima = Math.max(nova.ultima, antiga.ultima);
  nova.qtd = Math.max(nova.qtd, antiga.qtd);
  nova.setor = maisNova.setor; nova.usuario = maisNova.usuario; nova.origem = maisNova.origem;
  return nova;
}

function baixarArquivo(blob, nome) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

function planilhaParaBlob(wb) {
  const bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function abaDeMatriz(matriz, larguras) {
  const ws = XLSX.utils.aoa_to_sheet(matriz);
  if (larguras) ws['!cols'] = larguras.map(w => ({ wch: w }));
  return ws;
}


// ---------- Segurança: limites e saneamento ----------
// O app não conversa com nenhum servidor: tudo entra e sai por arquivo. Por isso, todo arquivo
// importado é tratado como não confiável: tamanho limitado, formato conferido campo a campo e
// textos limpos antes de ir para a tela ou para planilhas.
const LIMITE_JSON = 60 * 1024 * 1024;     // pacote do celular
const LIMITE_PLANILHA = 40 * 1024 * 1024; // Excel da base, de conferência ou de termos
const LIMITE_ATIVOS = 500000;

function conferirTamanho(arquivo, limite) {
  if (!arquivo || !arquivo.size) throw new Error('o arquivo está vazio.');
  if (arquivo.size > limite) throw new Error('o arquivo tem ' + Math.round(arquivo.size / 1048576) + ' MB, acima do limite de ' + Math.round(limite / 1048576) + ' MB.');
}

// Remove caracteres de controle e corta no tamanho máximo.
function limparTexto(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 300);
}

// Célula de CSV que o Excel não executa como fórmula (= + - @ no início viram texto).
function celulaCsv(v) {
  v = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
  return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

async function sha256Hex(bytes) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(h, b => b.toString(16).padStart(2, '0')).join('');
}

function bytesParaBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const kvApagar = chave => operar('kv', 'readwrite', s => s.delete(chave));

// Chaves das versões com sincronização automática (senha, token, ao vivo). Apagadas ao abrir.
async function limparLegado(chaves) {
  for (const k of chaves) { try { await kvApagar(k); } catch (e) {} }
}

// ---------- Pacote para os celulares (arquivo .json) ----------
// Gerado pelo painel e importado no celular. Leva só o necessário para a leitura:
// patrimônio, descrição e filial de cada ativo, nome e regional de cada filial e o nome dos
// operadores (sem e-mail, sem valores). O campo sha256 detecta arquivo corrompido ou editado à mão.
const PACOTE_TIPO = 'conferencia-patrimonial/pacote';
const PACOTE_FORMATO = 1;

async function montarPacote(conteudo) {
  const d = new Date();
  const versao = d.getFullYear() + doisDigitos(d.getMonth() + 1) + doisDigitos(d.getDate()) + '-' +
    doisDigitos(d.getHours()) + doisDigitos(d.getMinutes()) + doisDigitos(d.getSeconds());
  const sha256 = await sha256Hex(new TextEncoder().encode(JSON.stringify(conteudo)));
  return { tipo: PACOTE_TIPO, formato: PACOTE_FORMATO, versao, geradoEm: d.getTime(), conteudo, sha256 };
}

const objetoSimples = o => o !== null && typeof o === 'object' && !Array.isArray(o);

// Confere o pacote inteiro antes de usar qualquer parte dele. Lança erro com a explicação.
async function lerPacote(arquivo) {
  conferirTamanho(arquivo, LIMITE_JSON);
  let obj;
  try { obj = JSON.parse(await arquivo.text()); }
  catch (e) { throw new Error('o arquivo não é um JSON válido.'); }
  if (!objetoSimples(obj) || obj.tipo !== PACOTE_TIPO) throw new Error('este arquivo não é um pacote da Conferência Patrimonial.');
  if (obj.formato !== PACOTE_FORMATO) throw new Error('o pacote foi gerado por outra versão do painel. Atualize o app e gere de novo.');
  if (typeof obj.versao !== 'string' || !/^\d{8}-\d{6}$/.test(obj.versao) || typeof obj.geradoEm !== 'number') throw new Error('o pacote não tem versão válida.');
  const c = obj.conteudo;
  if (!objetoSimples(c) || !Array.isArray(c.ativos)) throw new Error('o pacote não tem a lista de ativos.');
  if (!/^[0-9a-f]{64}$/.test(obj.sha256 || '') || await sha256Hex(new TextEncoder().encode(JSON.stringify(c))) !== obj.sha256) {
    throw new Error('o conteúdo não confere com o código de verificação: o arquivo foi alterado ou chegou corrompido. Peça um novo ao Patrimônio.');
  }
  if (!c.ativos.length || c.ativos.length > LIMITE_ATIVOS) throw new Error('quantidade de ativos fora do esperado.');

  const linhas = [];
  for (const a of c.ativos) {
    if (!Array.isArray(a) || a.length !== 3) throw new Error('há um ativo em formato inválido.');
    const p = normalizarPatrimonio(a[0]), f = normalizarFilial(a[2]);
    if (!p || p !== String(a[0]) || !f) throw new Error('há um ativo com número ou filial inválidos (' + limparTexto(a[0], 20) + ').');
    linhas.push([p, limparTexto(a[1], 300), f]);
  }

  const nomes = {}, filialRegional = {}, usuarios = [];
  for (const [k, v] of Object.entries(objetoSimples(c.filiais) ? c.filiais : {})) {
    const f = normalizarFilial(k);
    if (!f || f !== k || !Array.isArray(v)) continue;
    if (v[0]) nomes[f] = limparTexto(v[0], 120);
    if (v[1]) filialRegional[f] = limparTexto(v[1], 120);
  }
  for (const [regional, lista] of Object.entries(objetoSimples(c.operadores) ? c.operadores : {})) {
    if (!Array.isArray(lista)) continue;
    for (const nome of lista.slice(0, 500)) {
      const n = limparTexto(nome, 120);
      if (n) usuarios.push({ nome: n, perfil: 'Operador', regional: limparTexto(regional, 120) });
    }
  }
  return { linhas, cadastro: { v: obj.geradoEm, nomes, filialRegional, usuarios }, versao: obj.versao, geradoEm: obj.geradoEm, sha256: obj.sha256 };
}

// ---------- Pastas do aparelho (escolhidas pela pessoa) ----------
// O navegador só deixa o app ler ou gravar na pasta que a pessoa escolheu, e pede a autorização dela.
async function permissaoPasta(handle, pedir) {
  if (!handle) return false;
  if (!handle.queryPermission) return true;
  const modo = { mode: 'readwrite' };
  let s = await handle.queryPermission(modo);
  if (s !== 'granted' && pedir) s = await handle.requestPermission(modo);
  return s === 'granted';
}

async function gravarArquivo(dir, nome, blob) {
  const arq = await dir.getFileHandle(nome, { create: true });
  const w = await arq.createWritable();
  await w.write(blob);
  await w.close();
}

// ---------- Pasta de arquivos do painel ----------
const PASTA_TIPO = { conferencia: 'Conferencias', transferencia: 'Transferencias', baixa: 'Baixas' };
