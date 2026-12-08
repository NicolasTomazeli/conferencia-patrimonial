'use strict';
// Painel (PC): importa os arquivos dos coletores e cruza com a base do sistema.

let baseLinhas = [];               // todas as linhas da base
const basePorNumero = new Map();   // patrimônio -> linha
const basePorFilial = new Map();   // filial -> linhas
let baseInfo = null;
let selecionada = null;            // código da conferência aberta
let dados = null;                  // resultado do cruzamento da conferência aberta
let abaAtual = 'localizados';

const ABAS = [
  { id: 'localizados', nome: 'Localizados' },
  { id: 'aLocalizar', nome: 'A localizar' },
  { id: 'transferir', nome: 'Transferir' },
  { id: 'naoCadastrados', nome: 'Não cadastrados' }
];

const COLUNAS = {
  localizados: ['Patrimônio', 'Descrição', 'Filial Base', 'Filial Atual', 'Situação', 'Setor', 'Usuário', 'Primeira Leitura', 'Última Leitura', 'Qtd Leituras', 'Origem'],
  transferir: ['Patrimônio', 'Descrição', 'Filial Base (origem)', 'Filial Atual (destino)', 'Setor', 'Usuário', 'Primeira Leitura', 'Última Leitura'],
  naoCadastrados: ['Patrimônio', 'Filial Atual', 'Setor', 'Usuário', 'Primeira Leitura', 'Última Leitura', 'Origem'],
  aLocalizar: ['Patrimônio', 'Descrição', 'Filial Base', 'Data Aquisição', 'Valor Base', 'Código do Bem', 'Tipo Ocorrência', 'Lido em outra conferência']
};

// ---------- Base ----------
function montarBase(linhas) {
  baseLinhas = linhas;
  basePorNumero.clear(); basePorFilial.clear();
  for (const l of linhas) {
    if (l.p && !basePorNumero.has(l.p)) basePorNumero.set(l.p, l);
    if (!basePorFilial.has(l.f)) basePorFilial.set(l.f, []);
    basePorFilial.get(l.f).push(l);
  }
}

function mostrarBaseInfo() {
  $('btnPacote').disabled = !baseLinhas.length;
  mostrarPacote();
  if (!baseLinhas.length) {
    $('basePonto').className = 'ponto aviso';
    $('baseResumo').textContent = 'Ainda não carregada';
    $('baseInfo').textContent = 'Carregue o Excel exportado do sistema, com as colunas PATRIMONIO, DESCRICAO e CODFILIAL.';
    $('baseDetalhes').open = true;
    return;
  }
  const semNumero = baseLinhas.length - baseLinhas.filter(l => l.p).length;
  $('basePonto').className = 'ponto bom';
  $('baseResumo').textContent = basePorNumero.size.toLocaleString('pt-BR') + ' ativos com plaqueta, ' + basePorFilial.size + ' filiais';
  $('baseInfo').textContent = baseLinhas.length.toLocaleString('pt-BR') + ' linhas no arquivo, ' + semNumero.toLocaleString('pt-BR') +
    ' sem número de patrimônio. Arquivo: ' + baseInfo.arquivo + ', carregado em ' + dataHora(baseInfo.em) + '.';
}

$('arqBase').addEventListener('change', async ev => {
  const arq = ev.target.files[0];
  ev.target.value = '';
  if (!arq) return;
  $('baseResumo').textContent = 'Carregando, aguarde...';
  await new Promise(r => setTimeout(r, 30));
  try {
    const linhas = await lerArquivoBase(arq);
    montarBase(linhas);
    baseInfo = { arquivo: arq.name, em: Date.now() };
    await kvGravar('base', linhas);
    await kvGravar('baseInfo', baseInfo);
    registrarEvento('Base carregada', arq.name + ' (' + linhas.length.toLocaleString('pt-BR') + ' linhas)');
    mostrarBaseInfo();
    if (selecionada) abrir(selecionada);
  } catch (e) {
    mostrarBaseInfo();
    $('baseDetalhes').open = true;
    $('baseInfo').innerHTML = '<span class="erro">Não foi possível ler o arquivo: ' + escapar(e.message) + '</span>';
    registrarEvento('Base recusada', arq.name + ': ' + e.message);
  }
});

// ---------- Pacote para os celulares ----------
// Arquivo .json com a base (patrimônio, descrição, filial), o nome e a regional de cada filial e o nome
// dos operadores. Vai para as filiais por e-mail ou Teams; nada é publicado na internet.
async function mostrarPacote() {
  const u = await kvLer('ultimoPacote');
  $('pacPonto').className = 'ponto ' + (u ? 'bom' : '');
  $('pacResumo').textContent = u ? 'Último gerado em ' + dataHora(u.em).slice(0, 16) : 'Nenhum gerado ainda';
  $('pacInfo').textContent = !baseLinhas.length ? 'Para gerar o pacote, carregue primeiro o Excel em "Base de ativos".' :
    'O pacote leva ' + basePorNumero.size.toLocaleString('pt-BR') + ' ativos com plaqueta' +
    (filiais.size ? ', o nome das filiais' : '') + (Object.keys(estrutura.filiais).length ? ', as regionais' : '') +
    (usuarios.length ? ' e o nome dos operadores' : '') + '. Não leva valores nem e-mails.' +
    (u ? ' Último: versão ' + u.versao + ', ' + u.ativos.toLocaleString('pt-BR') + ' ativos.' : '');
}

function conteudoPacote() {
  const lista = new Set([...basePorFilial.keys(), ...filiais.keys(), ...Object.keys(estrutura.filiais)]);
  const fil = {};
  for (const f of lista) {
    const nome = nomeFilial(f), regional = (estrutura.filiais[f] || {}).regional || '';
    if (nome || regional) fil[f] = [nome, regional];
  }
  const operadores = {};
  for (const u of usuarios) {
    if (!u.regional) continue;
    (operadores[u.regional] = operadores[u.regional] || []).push(u.nome);
  }
  return { ativos: Array.from(basePorNumero, ([p, l]) => [p, l.d, l.f]), filiais: fil, operadores };
}

$('btnPacote').addEventListener('click', async () => {
  if (!baseLinhas.length) return;
  const pacote = await montarPacote(conteudoPacote());
  const nome = 'Pacote_Conferencia_' + pacote.versao + '.json';
  baixarArquivo(new Blob([JSON.stringify(pacote)], { type: 'application/json' }), nome);
  await kvGravar('ultimoPacote', { versao: pacote.versao, em: pacote.geradoEm, ativos: pacote.conteudo.ativos.length, sha256: pacote.sha256 });
  registrarEvento('Pacote gerado', nome + ' (' + pacote.conteudo.ativos.length.toLocaleString('pt-BR') + ' ativos, SHA-256 ' + pacote.sha256.slice(0, 16) + '...)');
  $('pacMsg').className = 'nota bom';
  $('pacMsg').textContent = 'Pacote salvo em Downloads: ' + nome + '. Envie às filiais; no celular, elas tocam em "Importar pacote de dados".';
  mostrarPacote();
});

// ---------- Registro de atividades (fica só neste computador) ----------
async function registrarEvento(acao, detalhe) {
  try {
    const reg = (await kvLer('registro')) || [];
    reg.unshift({ em: Date.now(), acao, detalhe: limparTexto(detalhe, 300) });
    await kvGravar('registro', reg.slice(0, 1000));
  } catch (e) {}
}

async function desenharRegistro() {
  const reg = ((await kvLer('registro')) || []).slice(0, 200);
  $('tabRegistro').innerHTML = '<thead><tr><th>Quando</th><th>O quê</th><th>Detalhe</th></tr></thead><tbody>' +
    (reg.length ? reg.map(r => '<tr><td>' + escapar(dataHora(r.em)) + '</td><td>' + escapar(r.acao) + '</td><td class="larga">' + escapar(r.detalhe) + '</td></tr>').join('') :
      '<tr><td colspan="3">Nada registrado ainda.</td></tr>') + '</tbody>';
}

// ---------- Filiais, cargos e termos de transferência ----------
let filiais = new Map();   // número -> { local, uf, completo }
let cargos = [], logoTermo = '', responsaveis = {};

const nomeFilial = f => { const x = filiais.get(String(f)); return x ? x.local + '/' + x.uf : ''; };
const proprio = t => String(t || '').toLowerCase().replace(/(^|[\s\-'])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());

function mostrarFiliais() {
  $('filPonto').className = 'ponto ' + (filiais.size ? 'bom' : 'aviso');
  $('filResumo').textContent = filiais.size ? filiais.size + ' filiais cadastradas' : 'Cadastro não carregado';
  $('filInfo').textContent = filiais.size ?
    'Nomes, endereços, CNPJ e cargos vieram da planilha de termos. Carregue de novo quando ela mudar.' :
    'Carregue a planilha "Termos de Transferência e Baixa". O painel usa dela a lista de filiais (aba cnpjs), os cargos e o logotipo.';
  $('listaCargos').innerHTML = cargos.map(c => '<option value="' + escapar(c) + '">').join('');
}

$('arqModelo').addEventListener('change', async ev => {
  const arq = ev.target.files[0];
  ev.target.value = '';
  if (!arq) return;
  $('filResumo').textContent = 'Carregando, aguarde...';
  await new Promise(r => setTimeout(r, 30));
  try {
    conferirTamanho(arq, LIMITE_PLANILHA);
    // lê só as abas necessárias: a planilha traz também a base inteira, que não interessa aqui
    const wb = XLSX.read(await arq.arrayBuffer(), { type: 'array', sheets: ['cnpjs', 'config'], bookFiles: true });
    if (!wb.Sheets.cnpjs) throw new Error('a planilha não tem a aba "cnpjs".');
    const novas = new Map();
    for (const r of XLSX.utils.sheet_to_json(wb.Sheets.cnpjs, { header: 1, defval: '' }).slice(1)) {
      const f = normalizarFilial(r[0]);
      if (f) novas.set(f, { local: limparTexto(r[1], 120), uf: limparTexto(r[2], 10), completo: limparTexto(r[3], 300) });
    }
    if (!novas.size) throw new Error('nenhuma filial encontrada na aba "cnpjs".');
    filiais = novas;
    cargos = wb.Sheets.config ? XLSX.utils.sheet_to_json(wb.Sheets.config, { header: 1, defval: '' }).map(r => limparTexto(r[2], 120)).filter(Boolean) : [];
    const img = wb.files && Object.keys(wb.files).find(k => /^xl\/media\/image1\.(jpe?g|png)$/i.test(k));
    if (img && wb.files[img].content && wb.files[img].content.length < 2 * 1048576) {
      logoTermo = 'data:image/' + (/png$/i.test(img) ? 'png' : 'jpeg') + ';base64,' + bytesParaBase64(new Uint8Array(wb.files[img].content));
    }
    await kvGravar('filiais', Array.from(filiais));
    await kvGravar('cargos', cargos);
    await kvGravar('logoTermo', logoTermo);
    mostrarFiliais();
    mostrarPacote();
    registrarEvento('Planilha de termos carregada', arq.name + ' (' + filiais.size + ' filiais)');
    await desenharConferencias();
    if (selecionada) abrir(selecionada);
  } catch (e) {
    mostrarFiliais();
    $('filDetalhes').open = true;
    $('filInfo').innerHTML = '<span class="erro">Não foi possível ler a planilha: ' + escapar(e.message) + '</span>';
  }
});

// Agrupa os itens a transferir pela filial de origem (a filial onde o bem está cadastrado).
function gruposDeTransferencia(d = dados) {
  const grupos = new Map();
  for (const l of d.transferir) {
    const origem = String(l.filialBase);
    if (!grupos.has(origem)) grupos.set(origem, []);
    grupos.get(origem).push(l);
  }
  return Array.from(grupos).sort((a, b) => Number(a[0]) - Number(b[0]));
}

function campoResp(prefixo, filial, rotulo) {
  const r = responsaveis[filial] || {};
  return '<div class="campos2"><label class="campo">' + escapar(rotulo) + '<input type="text" data-resp="' + prefixo + '-nome" data-filial="' + escapar(filial) +
    '" value="' + escapar(r.nome || '') + '" placeholder="Nome completo"></label><label class="campo">Cargo<input type="text" list="listaCargos" data-resp="' +
    prefixo + '-cargo" data-filial="' + escapar(filial) + '" value="' + escapar(r.cargo || '') + '" placeholder="Escolha ou digite"></label></div>';
}

$('btnTermos').addEventListener('click', () => {
  const grupos = gruposDeTransferencia();
  const destino = String(dados.conf.filial);
  const hoje = new Date();
  $('termoData').value = hoje.getFullYear() + '-' + doisDigitos(hoje.getMonth() + 1) + '-' + doisDigitos(hoje.getDate());
  $('termoInfo').className = 'info';
  $('termoInfo').textContent = !grupos.length ? 'Esta conferência não tem itens de outra filial, então não há termo a gerar.' :
    (grupos.length === 1 ? 'Será gerado 1 termo' : 'Serão gerados ' + grupos.length + ' termos, um por filial de origem') +
    ', com destino na filial ' + destino + (nomeFilial(destino) ? ' (' + nomeFilial(destino) + ')' : '') + '.' +
    (filiais.size ? '' : ' Sem o cadastro de filiais, os termos saem só com o número da filial: carregue a planilha em "Filiais e termo".');
  let html = grupos.length ? '<div class="grupo-termo"><h3>Destino: filial ' + escapar(destino) + (nomeFilial(destino) ? ', ' + escapar(nomeFilial(destino)) : '') +
    '</h3>' + campoResp('destino', destino, 'Responsável na filial destino') + '</div>' : '';
  for (const [origem, itens] of grupos) {
    html += '<div class="grupo-termo"><h3>Saída: filial ' + escapar(origem) + (nomeFilial(origem) ? ', ' + escapar(nomeFilial(origem)) : '') + ' (' +
      itens.length + (itens.length === 1 ? ' item' : ' itens') + ')</h3>' + campoResp('saida', origem, 'Responsável na filial de saída') + '</div>';
  }
  $('termoGrupos').innerHTML = html;
  $('btnTermoImprimir').disabled = $('btnTermoCsv').disabled = !grupos.length;
  $('termoBox').hidden = false;
  $('termoBox').scrollIntoView({ block: 'nearest' });
});
$('btnTermoCancelar').addEventListener('click', () => { $('termoBox').hidden = true; });

// Lê os campos do formulário e guarda os responsáveis para a próxima vez.
async function lerResponsaveis() {
  document.querySelectorAll('#termoGrupos input[data-resp]').forEach(i => {
    const f = i.dataset.filial, campo = i.dataset.resp.split('-')[1];
    responsaveis[f] = responsaveis[f] || {};
    responsaveis[f][campo] = limparTexto(i.value, 120);
  });
  await kvGravar('responsaveis', responsaveis);
}

function valorTermo(b) {
  if (!b) return '';
  if (Number(b.to) === 99 || Number(b.to) === 100) return 'Baixado';
  return typeof b.v === 'number' ? b.v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : (b.v == null ? '' : String(b.v));
}

$('btnTermoImprimir').addEventListener('click', async () => {
  await lerResponsaveis();
  const grupos = gruposDeTransferencia();
  const destino = String(dados.conf.filial);
  const faltando = [destino].concat(grupos.map(g => g[0])).filter(f => !(responsaveis[f] && responsaveis[f].nome && responsaveis[f].cargo));
  if (!$('termoData').value || faltando.length) {
    $('termoInfo').className = 'info erro';
    $('termoInfo').textContent = !$('termoData').value ? 'Informe a data do documento.' :
      'Preencha nome e cargo dos responsáveis das filiais: ' + faltando.join(', ') + '.';
    return;
  }
  const [ano, mes, dia] = $('termoData').value.split('-');
  const data = dia + '/' + mes + '/' + ano;
  const descricao = f => f + (filiais.get(f) ? ' - ' + filiais.get(f).completo : '');
  const assinatura = f => proprio(responsaveis[f].nome) + ' - ' + proprio(responsaveis[f].cargo);
  let html = '';
  for (const [origem, itens] of grupos) {
    const linhas = itens.map((l, i) => {
      const b = basePorNumero.get(l.patrimonio);
      return '<tr><td class="c">' + (i + 1) + '</td><td class="c">' + escapar(l.patrimonio) + '</td><td class="c">' + escapar(b && b.cb != null ? b.cb : '') +
        '</td><td>' + escapar(l.descricao) + '</td><td class="c">' + escapar(b ? dataExcel(b.dt) : '') + '</td><td class="d">' + escapar(valorTermo(b)) +
        '</td><td class="c">' + escapar(origem) + '</td></tr>';
    }).join('');
    html += '<section class="termo"><div class="cab">' + (logoTermo ? '<img src="' + logoTermo + '" alt="">' : '') +
      '<div>LEGIÃO DA BOA VONTADE</div><div>PRESIDENTE: FRANCISCO DE ASSIS PERIOTTO</div><div class="titulo">DECLARAÇÃO DE TRANSFERÊNCIA</div></div>' +
      '<div class="decl">Declaramos, para os devidos fins, que os bens móveis e/ou equipamentos relacionados abaixo foram transferidos da filial ' +
      escapar(descricao(origem)) + ', para a filial ' + escapar(descricao(destino)) + '</div>' +
      '<table><thead><tr><th class="c">N°</th><th class="c">Plaquinha</th><th class="c">Código do Bem</th><th>Descrição</th><th class="c">Data</th><th class="c">Valor</th><th class="c">Filial</th></tr></thead><tbody>' +
      linhas + '</tbody></table>' +
      '<div class="assina"><div>Por ser verdade, assino a presente declaração</div><div>' + escapar((nomeFilial(origem) || 'Filial ' + origem) + ' - ' + data) + '</div>' +
      '<div class="linha-ass">____________________________________________________</div><div>' + escapar(assinatura(origem)) + '</div>' +
      '<div class="linha-ass">____________________________________________________</div><div>' + escapar(assinatura(destino)) + '</div>' +
      '<div>Destino - ' + escapar(nomeFilial(destino) || 'Filial ' + destino) + '</div>' +
      '<div class="aprov">____________________________________________________</div><div>Aprovação</div></div></section>';
  }
  $('impressao').innerHTML = html;
  $('termoInfo').className = 'info';
  $('termoInfo').textContent = 'Na janela de impressão, escolha "Salvar como PDF" para guardar os termos.';
  document.title = 'Termos de Transferencia ' + dados.conf.codigo;
  window.print();
  document.title = 'Painel · Conferência Patrimonial';
});

function csvTransferencias(d) {
  const sep = ';';
  const campo = celulaCsv;
  const linhas = [['Conferencia', 'Patrimonio', 'Codigo do Bem', 'Descricao', 'Filial Origem', 'Filial Destino', 'Data Aquisicao', 'Valor Base', 'Setor', 'Lido em']];
  for (const [origem, itens] of gruposDeTransferencia(d)) {
    for (const l of itens) {
      const b = basePorNumero.get(l.patrimonio);
      linhas.push([d.conf.codigo, l.patrimonio, b && b.cb != null ? b.cb : '', l.descricao, origem, d.conf.filial,
        b ? dataExcel(b.dt) : '', b && typeof b.v === 'number' ? String(b.v).replace('.', ',') : '', l.setor, dataHora(l.ultima)]);
    }
  }
  // o BOM no início faz o Excel abrir os acentos corretamente
  return new Blob(['﻿' + linhas.map(r => r.map(campo).join(sep)).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
}
$('btnTermoCsv').addEventListener('click', () => baixarArquivo(csvTransferencias(dados), 'Transferencias_' + dados.conf.codigo + '.csv'));

// ---------- Importação ----------
$('arqConf').addEventListener('change', async ev => {
  const arquivos = Array.from(ev.target.files);
  ev.target.value = '';
  const msgs = [];
  for (const arq of arquivos) {
    try {
      msgs.push(await importar(arq));
      registrarEvento('Conferência importada', arq.name);
    } catch (e) {
      msgs.push('<span class="erro">' + escapar(arq.name) + ': ' + escapar(e.message) + '</span>');
      registrarEvento('Arquivo recusado', arq.name + ': ' + e.message);
    }
  }
  $('importMsg').innerHTML = msgs.join('<br>');
  await desenharConferencias();
  if (selecionada) abrir(selecionada);
});

async function importar(arq) {
  const { info, porCodigo } = await lerArquivoConferencia(arq);

  const partes = [];
  for (const [codigo, itens] of porCodigo) {
    let c = await confLer(codigo);
    if (c && c.status === 'finalizada') {
      partes.push('<span class="aviso">' + escapar(codigo) + ': já está finalizada no painel, arquivo ignorado.</span>');
      continue;
    }
    if (!c) {
      const filial = (itens[0] && itens[0].filialAtual) || normalizarFilial(info.FILIAL) || normalizarFilial(codigo.split('-')[0]);
      c = { codigo, filial, status: 'aberta', dispositivos: [], usuarios: [], arquivos: [], importadaEm: Date.now(), fechadaEm: 0, statusColetor: '' };
    }
    const acrescenta = (lista, v) => { v = String(v || '').trim(); if (v && !lista.includes(v)) lista.push(v); };
    acrescenta(c.dispositivos, info.DISPOSITIVO);
    acrescenta(c.arquivos, arq.name);
    itens.forEach(l => acrescenta(c.usuarios, l.usuario));
    if (info.STATUS) c.statusColetor = String(info.STATUS);
    c.importadaEm = Date.now();

    let novos = 0;
    for (const l of itens) {
      const antiga = await leituraLer(codigo, l.patrimonio);
      if (antiga) {
        // mesma plaqueta vinda de outro aparelho ou de um envio anterior: junta as datas
        juntarLeituras(l, antiga);
      } else novos++;
      await leituraGravar(l);
    }
    await confGravar(c);
    partes.push('<span class="bom">' + escapar(codigo) + ': ' + itens.length + ' leituras (' + novos + ' novas).</span>');
    if (!selecionada) selecionada = codigo;
  }
  return partes.join('<br>');
}

// ---------- Pasta de entrada ----------
// Pasta do OneDrive sincronizada neste computador, onde os celulares salvam as conferências.
// O painel importa sozinho os arquivos "Conferencia_*.csv" (ou .xlsx) que chegam e move cada um para "Processados".
const PASTA_PROCESSADOS = 'Processados';
let entradaHandle = null, entradaOcupada = false, entradaEm = 0;

async function mostrarEntrada() {
  const ok = await permissaoPasta(entradaHandle, false);
  $('entradaPonto').className = 'ponto ' + (!entradaHandle ? '' : ok ? 'bom' : 'aviso');
  $('entradaInfo').textContent = !entradaHandle ?
    'Escolha a pasta do OneDrive onde os celulares salvam as conferências. O painel importa sozinho o que chegar nela.' :
    !ok ? 'Pasta "' + entradaHandle.name + '": o navegador pede autorização de novo. Clique em "Reconectar".' :
    'Pasta "' + entradaHandle.name + '" conectada.' + (entradaEm ? ' Última verificação às ' + dataHora(entradaEm).slice(11, 19) + '.' : '');
  $('btnEntrada').textContent = entradaHandle ? 'Trocar pasta de entrada' : 'Escolher pasta de entrada';
  $('btnEntrada').className = entradaHandle ? 'texto' : 'sec mt12';
  $('btnEntradaReconectar').hidden = !entradaHandle || ok;
  $('btnEntradaAgora').hidden = !entradaHandle || !ok;
}

async function moverProcessado(arq, nome) {
  try {
    const dir = await entradaHandle.getDirectoryHandle(PASTA_PROCESSADOS, { create: true });
    const d = new Date();
    const carimbo = d.getFullYear() + doisDigitos(d.getMonth() + 1) + doisDigitos(d.getDate()) + '-' +
      doisDigitos(d.getHours()) + doisDigitos(d.getMinutes()) + doisDigitos(d.getSeconds());
    await gravarArquivo(dir, carimbo + '_' + nome, arq);
    await entradaHandle.removeEntry(nome);
    return true;
  } catch (e) { return false; }
}

async function verificarEntrada() {
  if (entradaOcupada || !entradaHandle || !(await permissaoPasta(entradaHandle, false))) return;
  entradaOcupada = true;
  try {
    const antes = (await kvLer('entradaVistos')) || {};
    const vistos = {}, msgs = [], achados = [];
    for await (const [nome, h] of entradaHandle.entries()) {
      if (h.kind === 'file' && /^Conferencia_[\w-]+( \(\d+\))?\.(csv|xlsx)$/i.test(nome)) achados.push([nome, await h.getFile()]);
    }
    // do mais antigo para o mais novo: o envio parcial entra antes do arquivo final
    achados.sort((a, b) => a[1].lastModified - b[1].lastModified);
    for (const [nome, arq] of achados) {
      const chave = arq.size + '|' + arq.lastModified;
      if (antes[nome] === chave) { vistos[nome] = chave; continue; }   // já tratado e não mudou
      if (Date.now() - arq.lastModified < 4000) continue;               // ainda pode estar sendo gravado
      try {
        msgs.push(await importar(arq));
        registrarEvento('Conferência importada da pasta', nome);
        if (!(await moverProcessado(arq, nome))) vistos[nome] = chave;
      } catch (e) {
        vistos[nome] = chave;
        msgs.push('<span class="erro">' + escapar(nome) + ': ' + escapar(e.message) + '</span>');
        registrarEvento('Arquivo recusado', nome + ': ' + e.message);
      }
    }
    await kvGravar('entradaVistos', vistos);
    entradaEm = Date.now();
    if (msgs.length) {
      $('importMsg').innerHTML = msgs.join('<br>');
      await desenharConferencias();
      if (selecionada) await abrir(selecionada);
    }
  } catch (e) {
    $('importMsg').innerHTML = '<span class="erro">Não foi possível ler a pasta de entrada: ' + escapar(e.message) + '</span>';
  } finally {
    entradaOcupada = false;
    mostrarEntrada();
  }
}

$('btnEntrada').addEventListener('click', async () => {
  if (!window.showDirectoryPicker) { $('entradaInfo').textContent = 'Este navegador não lê pastas. Use o Edge ou o Chrome no computador.'; return; }
  try {
    entradaHandle = await window.showDirectoryPicker({ id: 'entrada-conferencias', mode: 'readwrite' });
    await kvGravar('pastaEntrada', entradaHandle);
    await kvGravar('entradaVistos', {});
    registrarEvento('Pasta de entrada conectada', entradaHandle.name);
    await verificarEntrada();
  } catch (e) {
    if (e.name !== 'AbortError') $('entradaInfo').textContent = 'Não foi possível abrir a pasta (' + e.message + ').';
  }
  mostrarEntrada();
});
$('btnEntradaReconectar').addEventListener('click', async () => { if (await permissaoPasta(entradaHandle, true)) await verificarEntrada(); mostrarEntrada(); });
$('btnEntradaAgora').addEventListener('click', verificarEntrada);

// ---------- Lista de conferências ----------
async function desenharConferencias() {
  const todas = (await confListar()).sort((a, b) => a.codigo < b.codigo ? 1 : -1);
  $('confVazia').hidden = todas.length > 0;
  const ul = $('listaConfs');
  ul.innerHTML = '';
  for (const c of todas) {
    const li = document.createElement('li');
    if (c.codigo === selecionada) li.className = 'sel';
    li.innerHTML = '<div class="txt"><div class="t1">' + escapar(c.codigo) + '</div><div class="t2">Filial ' + escapar(c.filial) + (nomeFilial(c.filial) ? ', ' + escapar(nomeFilial(c.filial)) : '') +
      '</div></div><span class="estado' + (c.status === 'finalizada' ? ' fim">Finalizada' : '">Em aberto') + '</span>';
    li.addEventListener('click', () => abrir(c.codigo));
    ul.appendChild(li);
  }
  $('btnGeral').hidden = !todas.length || !selecionada;
  if (!selecionada) await desenharGeral(todas);
}

// ---------- Visão geral ----------

async function desenharGeral(todas) {
  todas = todas || await confListar();
  $('detalhe').hidden = true;
  $('semSelecao').hidden = todas.length > 0;
  $('geral').hidden = !todas.length;
  if (!todas.length) return;
  const linhas = [];
  for (const c of todas) {
    const lidos = await leiturasDe(c.codigo);
    let proprios = 0, transf = 0, nao = 0, ultima = 0;
    for (const l of lidos) {
      const b = baseLinhas.length ? basePorNumero.get(l.patrimonio) : (l.cadastrado ? { f: l.filialBase } : null);
      if (!b) nao++; else if (String(b.f) === String(c.filial)) proprios++; else transf++;
      if (l.ultima > ultima) ultima = l.ultima;
    }
    const total = (basePorFilial.get(String(c.filial)) || []).filter(b => b.p).length;
    const noCelular = /^FINALIZADA/.test(semAcento(c.statusColetor));
    linhas.push({ c, lidos: lidos.length, proprios, transf, nao, total, atividade: ultima, noCelular });
  }
  linhas.sort((a, b) => b.atividade - a.atividade);
  const abertas = linhas.filter(l => l.c.status !== 'finalizada').length;
  $('geralInfo').textContent = linhas.length + (linhas.length === 1 ? ' conferência importada, ' : ' conferências importadas, ') +
    abertas + ' em aberto no painel. Clique em uma linha para abrir.';
  let html = '<thead><tr><th>Conferência</th><th>Filial</th><th>Situação</th><th>Quem</th><th>Última leitura</th><th>Lidos</th><th>Da filial</th><th>A transferir</th><th>Não cadastrados</th></tr></thead><tbody>';
  for (const l of linhas) {
    const sit = l.c.status === 'finalizada' ? '<span class="estado fim">Finalizada no painel</span>' :
      l.noCelular ? 'Finalizada no celular' : 'Parcial';
    html += '<tr data-codigo="' + escapar(l.c.codigo) + '"><td>' + escapar(l.c.codigo) + '</td><td class="n">' + escapar(l.c.filial) + (nomeFilial(l.c.filial) ? ' <small>' + escapar(nomeFilial(l.c.filial)) + '</small>' : '') + '</td><td>' + sit +
      '</td><td>' + escapar(l.c.usuarios.join(', ')) + '</td><td>' + (l.atividade ? dataHora(l.atividade).slice(0, 16) : '') +
      '</td><td class="n">' + l.lidos.toLocaleString('pt-BR') + '</td><td class="n">' + l.proprios.toLocaleString('pt-BR') +
      (l.total ? ' de ' + l.total.toLocaleString('pt-BR') + ' (' + pct(l.proprios, l.total) + ')' : '') +
      '</td><td class="n">' + l.transf + '</td><td class="n">' + l.nao + '</td></tr>';
  }
  $('tabGeral').innerHTML = html + '</tbody>';
}
$('tabGeral').addEventListener('click', ev => {
  const tr = ev.target.closest('tr[data-codigo]');
  if (tr) abrir(tr.dataset.codigo);
});
$('btnGeral').addEventListener('click', () => { selecionada = null; dados = null; desenharConferencias(); });

// ---------- Arquivamento na pasta da filial ----------
function mostrarArquivo(c) {
  let texto = '', classe = '';
  if (c.arquivadoEm) { texto = 'Arquivos gravados em ' + c.pastaArquivo + ' em ' + dataHora(c.arquivadoEm).slice(0, 16) + '.'; classe = 'bom'; }
  else if (c.arquivoErro) { texto = c.arquivoErro; classe = 'aviso'; }
  else if (c.status === 'finalizada') texto = 'Para gravar os arquivos na pasta da filial, conecte a pasta na aba Acessos e clique em "Gravar na pasta".';
  $('arquivoInfo').className = 'nota ' + classe;
  $('arquivoInfo').textContent = texto;
  $('btnArquivar').hidden = c.status !== 'finalizada';
  $('btnArquivar').textContent = c.arquivadoEm ? 'Gravar na pasta de novo' : 'Gravar na pasta';
}

async function arquivar(codigo) {
  const c = await confLer(codigo);
  const destino = estrutura.filiais[String(c.filial)];
  if (!destino) {
    c.arquivoErro = 'A filial ' + c.filial + ' não tem pasta em nenhuma regional. Crie a pasta e clique em "Reler a pasta" na aba Acessos.';
    await confGravar(c);
    return false;
  }
  try {
    const d = await cruzar(codigo);
    let dir = await (await pastaHandle.getDirectoryHandle(destino.regional)).getDirectoryHandle(destino.pasta);
    dir = await (await dir.getDirectoryHandle(PASTA_TIPO.conferencia, { create: true })).getDirectoryHandle(codigo, { create: true });
    await gravarArquivo(dir, 'Relatorio_' + codigo + '.xlsx', relatorioBlob(d));
    await gravarArquivo(dir, 'Localizados_' + codigo + '.xlsx', planilhaUmaAba('localizados', d));
    await gravarArquivo(dir, 'Nao_localizados_' + codigo + '.xlsx', planilhaUmaAba('aLocalizar', d));
    if (d.transferir.length) await gravarArquivo(dir, 'Transferencias_' + codigo + '.csv', csvTransferencias(d));
    c.arquivadoEm = Date.now();
    c.pastaArquivo = [destino.regional, destino.pasta, PASTA_TIPO.conferencia, codigo].join('\\');
    delete c.arquivoErro;
    await confGravar(c);
    registrarEvento('Conferência arquivada', codigo + ' em ' + c.pastaArquivo);
    return true;
  } catch (e) {
    c.arquivoErro = 'Não foi possível gravar na pasta (' + e.message + ').';
    await confGravar(c);
    return false;
  }
}

// ---------- Aba Acessos: pasta, regionais e usuários ----------
let pastaHandle = null;
let estrutura = { filiais: {}, regionais: {}, lidaEm: 0 };   // filial -> { regional, pasta }
let usuarios = [];
let editandoId = null;

async function pastaPermitida(pedir) {
  if (!pastaHandle) return false;
  if (!pastaHandle.queryPermission) return true;
  const modo = { mode: 'readwrite' };
  let s = await pastaHandle.queryPermission(modo);
  if (s !== 'granted' && pedir) s = await pastaHandle.requestPermission(modo);
  return s === 'granted';
}

// A pasta escolhida tem uma subpasta por regional, e dentro dela uma subpasta por filial (o número).
async function lerEstrutura() {
  const nova = { filiais: {}, regionais: {}, lidaEm: Date.now() };
  const repetidas = [];
  for await (const [nome, h] of pastaHandle.entries()) {
    if (h.kind !== 'directory' || /^[._~$]/.test(nome) || /^\d+$/.test(nome)) continue;
    nova.regionais[nome] = [];
    for await (const [sub, hs] of h.entries()) {
      const f = hs.kind === 'directory' ? normalizarFilial(sub) : '';
      if (!f) continue;
      if (nova.filiais[f]) repetidas.push(f);
      nova.filiais[f] = { regional: nome, pasta: sub };
      nova.regionais[nome].push(f);
    }
    nova.regionais[nome].sort((a, b) => a - b);
  }
  estrutura = nova;
  await kvGravar('estrutura', estrutura);
  return repetidas;
}

async function mostrarPasta() {
  const ok = await pastaPermitida(false);
  const nReg = Object.keys(estrutura.regionais).length, nFil = Object.keys(estrutura.filiais).length;
  $('pastaInfo').textContent = !pastaHandle ? 'Escolha a pasta "01 - Controle de Ativos" no R:. O painel lê dela as regionais e filiais, e grava ali os arquivos das conferências finalizadas.' :
    'Pasta "' + pastaHandle.name + '": ' + nReg + ' regionais e ' + nFil + ' filiais, lida em ' + dataHora(estrutura.lidaEm).slice(0, 16) + '.' +
    (ok ? '' : ' O navegador pede autorização de novo a cada vez que o painel é aberto: clique em "Reconectar".');
  $('btnPasta').textContent = pastaHandle ? (ok ? 'Reler a pasta' : 'Escolher outra pasta') : 'Escolher pasta';
  $('btnPastaReconectar').hidden = !pastaHandle || ok;
}

$('btnPasta').addEventListener('click', async () => {
  const msg = (t, c) => { $('pastaMsg').className = 'nota ' + (c || ''); $('pastaMsg').textContent = t; };
  try {
    if (!(pastaHandle && await pastaPermitida(false))) {
      if (!window.showDirectoryPicker) return msg('Este navegador não grava em pastas. Use o Edge ou o Chrome no computador.', 'erro');
      pastaHandle = await window.showDirectoryPicker({ id: 'controle-ativos', mode: 'readwrite' });
      await kvGravar('pasta', pastaHandle);
    }
    const repetidas = await lerEstrutura();
    msg(repetidas.length ? 'Atenção: estas filiais aparecem em mais de uma regional: ' + repetidas.join(', ') + '. Vale a última encontrada.' : '', repetidas.length ? 'aviso' : '');
    await desenharAcessos();
    mostrarPacote();
  } catch (e) {
    if (e.name !== 'AbortError') msg('Não foi possível abrir a pasta (' + e.message + ').', 'erro');
  }
});

$('btnPastaReconectar').addEventListener('click', async () => {
  if (await pastaPermitida(true)) {
    await lerEstrutura().catch(() => {});
    await desenharAcessos();
  }
});

function preencherRegionais() {
  const atual = $('uRegional').value;
  const nomes = Object.keys(estrutura.regionais).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  $('uRegional').innerHTML = nomes.length ? nomes.map(n => '<option>' + escapar(n) + '</option>').join('') : '<option value="">Escolha a pasta primeiro</option>';
  if (nomes.includes(atual)) $('uRegional').value = atual;
}

async function desenharAcessos() {
  await mostrarPasta();
  preencherRegionais();
  const nomes = Object.keys(estrutura.regionais).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const semPasta = Array.from(basePorFilial.keys()).filter(f => !estrutura.filiais[f]).sort((a, b) => a - b);
  $('acessosInfo').textContent = !nomes.length ? 'As regionais aparecem aqui depois que a pasta é escolhida.' :
    nomes.length + ' regionais. ' + (semPasta.length ? semPasta.length + ' filiais da base ainda não têm pasta: ' + semPasta.slice(0, 15).join(', ') + (semPasta.length > 15 ? '...' : '') + '.' : 'Todas as filiais da base têm pasta.');
  let html = '<thead><tr><th>Regional</th><th>Filiais</th><th>Responsável</th><th>Operadores</th></tr></thead><tbody>';
  for (const n of nomes) {
    const resp = usuarios.find(u => u.perfil === 'Responsável' && u.regional === n);
    const ops = usuarios.filter(u => u.perfil === 'Operador' && u.regional === n);
    html += '<tr><td>' + escapar(n) + '</td><td class="larga">' + estrutura.regionais[n].map(f => escapar(f) + (nomeFilial(f) ? ' <small>' + escapar(nomeFilial(f)) + '</small>' : '')).join(', ') +
      '</td><td>' + (resp ? escapar(resp.nome) + '<br><small>' + escapar(resp.email) + '</small>' : '<span class="erro">Sem responsável</span>') + '</td><td>' + ops.length + '</td></tr>';
  }
  $('tabRegionais').innerHTML = html + '</tbody>';
  let hu = '<thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Regional</th><th></th></tr></thead><tbody>';
  for (const u of usuarios.slice().sort((a, b) => (a.regional + a.nome).localeCompare(b.regional + b.nome, 'pt-BR'))) {
    hu += '<tr><td>' + escapar(u.nome) + '</td><td>' + escapar(u.email) + '</td><td>' + escapar(u.perfil) + '</td><td>' + escapar(u.regional) +
      (estrutura.regionais[u.regional] ? '' : ' <small class="erro">não está na pasta</small>') + '</td><td class="acoes-linha"><button class="mini sec" data-editar="' +
      u.id + '">Editar</button> <button class="mini perigo" data-remover="' + u.id + '">Remover</button></td></tr>';
  }
  if (!usuarios.length) hu += '<tr><td colspan="5">Nenhum usuário cadastrado.</td></tr>';
  $('tabUsuarios').innerHTML = hu + '</tbody>';
}

function limparFormUsuario() {
  editandoId = null;
  $('uTitulo').textContent = 'Novo usuário';
  $('uNome').value = $('uEmail').value = '';
  $('uPerfil').value = 'Responsável';
  $('uErro').textContent = '';
  $('btnUCancelar').hidden = true;
}

$('btnUSalvar').addEventListener('click', async () => {
  const nome = limparTexto($('uNome').value, 120);
  const email = limparTexto($('uEmail').value, 160).toLowerCase();
  const perfil = $('uPerfil').value, regional = $('uRegional').value;
  const erro = t => { $('uErro').textContent = t; };
  if (!nome) return erro('Informe o nome.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return erro('Informe um e-mail válido.');
  if (!regional) return erro('Escolha a regional. Se a lista estiver vazia, escolha a pasta primeiro.');
  if (usuarios.some(u => u.email === email && u.id !== editandoId)) return erro('Já existe um usuário com este e-mail.');
  const outro = usuarios.find(u => u.perfil === 'Responsável' && u.regional === regional && u.id !== editandoId);
  if (perfil === 'Responsável' && outro) return erro('A regional ' + regional + ' já tem responsável: ' + outro.nome + '. Mude antes o perfil dessa pessoa para Operador.');
  if (editandoId) Object.assign(usuarios.find(u => u.id === editandoId), { nome, email, perfil, regional });
  else usuarios.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nome, email, perfil, regional });
  await kvGravar('usuarios', usuarios);
  registrarEvento(editandoId ? 'Usuário alterado' : 'Usuário cadastrado', nome + ' (' + perfil + ', ' + regional + ')');
  limparFormUsuario();
  await desenharAcessos();
});
$('btnUCancelar').addEventListener('click', limparFormUsuario);

$('tabUsuarios').addEventListener('click', async ev => {
  const ed = ev.target.closest('[data-editar]'), rm = ev.target.closest('[data-remover]');
  if (ed) {
    const u = usuarios.find(x => x.id === ed.dataset.editar);
    editandoId = u.id;
    $('uTitulo').textContent = 'Editar usuário';
    $('uNome').value = u.nome; $('uEmail').value = u.email; $('uPerfil').value = u.perfil;
    preencherRegionais();
    $('uRegional').value = u.regional;
    $('uErro').textContent = '';
    $('btnUCancelar').hidden = false;
    $('uNome').focus();
  } else if (rm) {
    const u = usuarios.find(x => x.id === rm.dataset.remover);
    if (!confirm('Remover ' + u.nome + '?')) return;
    usuarios = usuarios.filter(x => x.id !== u.id);
    await kvGravar('usuarios', usuarios);
    registrarEvento('Usuário removido', u.nome);
    await desenharAcessos();
  }
});

// ---------- Navegação entre abas ----------
document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', async () => {
  document.querySelectorAll('#nav button').forEach(x => x.classList.toggle('sel', x === b));
  ['abaConf', 'abaAcessos'].forEach(id => { $(id).hidden = id !== b.dataset.aba; });
  if (b.dataset.aba === 'abaAcessos') { await desenharAcessos(); await desenharRegistro(); }
}));

// ---------- Cruzamento ----------
async function cruzar(codigo) {
  const c = await confLer(codigo);
  const lidos = await leiturasDe(codigo);
  const temBase = baseLinhas.length > 0;

  // a base do PC é a referência: atualiza descrição e filial base de cada leitura
  for (const l of lidos) {
    if (!temBase) continue;
    const b = basePorNumero.get(l.patrimonio);
    l.cadastrado = !!b;
    l.descricao = b ? b.d : '';
    l.filialBase = b ? b.f : '';
    l.filialAtual = l.filialAtual || c.filial;
  }
  lidos.sort((a, b) => Number(a.patrimonio) - Number(b.patrimonio));

  const lidosSet = new Set(lidos.map(l => l.patrimonio));
  const localizados = lidos.filter(l => l.cadastrado);
  const transferir = localizados.filter(l => String(l.filialBase) !== String(c.filial));
  const naoCadastrados = lidos.filter(l => !l.cadastrado);

  // onde mais cada plaqueta foi lida (outras conferências importadas)
  const outras = new Map();
  const todas = await operar('leituras', 'readonly', s => s.getAll());
  for (const l of todas) {
    if (l.codigo === codigo) continue;
    if (!outras.has(l.patrimonio)) outras.set(l.patrimonio, []);
    if (!outras.get(l.patrimonio).includes(l.codigo)) outras.get(l.patrimonio).push(l.codigo);
  }

  const daFilial = basePorFilial.get(String(c.filial)) || [];
  const comPlaqueta = daFilial.filter(b => b.p);
  const aLocalizar = comPlaqueta.filter(b => !lidosSet.has(b.p))
    .map(b => Object.assign({ outra: (outras.get(b.p) || []).join(', ') }, b))
    .sort((a, b) => Number(a.p) - Number(b.p));
  const proprios = localizados.length - transferir.length;

  return {
    conf: c, temBase, lidos, localizados, transferir, naoCadastrados, aLocalizar,
    totalFilial: comPlaqueta.length, semPlaqueta: daFilial.length - comPlaqueta.length, proprios
  };
}

function linhasDaAba(id, d) {
  if (id === 'localizados') return d.localizados.map(l => [Number(l.patrimonio), l.descricao, Number(l.filialBase), Number(l.filialAtual), situacaoDe(l), l.setor, l.usuario, dataHora(l.primeira), dataHora(l.ultima), l.qtd, l.origem]);
  if (id === 'transferir') return d.transferir.map(l => [Number(l.patrimonio), l.descricao, Number(l.filialBase), Number(l.filialAtual), l.setor, l.usuario, dataHora(l.primeira), dataHora(l.ultima)]);
  if (id === 'naoCadastrados') return d.naoCadastrados.map(l => [Number(l.patrimonio), Number(l.filialAtual), l.setor, l.usuario, dataHora(l.primeira), dataHora(l.ultima), l.origem]);
  return d.aLocalizar.map(b => [Number(b.p), b.d, Number(b.f), dataExcel(b.dt), b.v == null ? '' : b.v, b.cb == null ? '' : b.cb, b.to == null ? '' : b.to, b.outra]);
}

const pct = (n, total) => total ? (100 * n / total).toFixed(1).replace('.', ',') + '%' : '—';

function linhasResumo(d) {
  const c = d.conf;
  return [
    ['Código da Conferência', c.codigo],
    ['Filial', Number(c.filial)],
    ['Situação no painel', c.status === 'finalizada' ? 'Finalizada' : 'Em aberto'],
    ['Situação no coletor', c.statusColetor || ''],
    ['Usuários', c.usuarios.join(', ')],
    ['Aparelhos', c.dispositivos.join(', ')],
    ['Arquivos importados', c.arquivos.join(', ')],
    ['Base utilizada', baseInfo ? baseInfo.arquivo : '(sem base)'],
    ['Relatório gerado em', dataHora(Date.now())],
    [],
    ['Indicador', 'Quantidade', '% da filial'],
    ['Ativos da filial no sistema (com plaqueta)', d.totalFilial, ''],
    ['Localizados da própria filial', d.proprios, pct(d.proprios, d.totalFilial)],
    ['A localizar', d.aLocalizar.length, pct(d.aLocalizar.length, d.totalFilial)],
    ['Lidos que pertencem a outra filial (transferir)', d.transferir.length, ''],
    ['Lidos não cadastrados na base', d.naoCadastrados.length, ''],
    ['Total de plaquetas lidas', d.lidos.length, ''],
    ['Ativos da filial sem número de patrimônio (fora da conferência)', d.semPlaqueta, '']
  ];
}

// ---------- Tela de detalhe ----------
async function abrir(codigo) {
  selecionada = codigo;
  dados = await cruzar(codigo);
  if (!dados.conf) { selecionada = null; dados = null; return desenharConferencias(); }
  const c = dados.conf;
  $('semSelecao').hidden = true;
  $('geral').hidden = true;
  $('detalhe').hidden = false;
  $('detTitulo').textContent = c.codigo;
  $('detInfo').textContent = 'Filial ' + c.filial + (nomeFilial(c.filial) ? ' (' + nomeFilial(c.filial) + ')' : '') + '. ' +
    (c.status === 'finalizada' ? 'Finalizada no painel em ' + dataHora(c.fechadaEm).slice(0, 16) + '. ' : 'Em aberto no painel. ') +
    'Conferida por ' + (c.usuarios.join(', ') || 'usuário não informado') +
    (c.statusColetor ? '. No celular: ' + c.statusColetor.toLowerCase() : '') + '.';
  $('detAviso').hidden = dados.temBase;
  $('detAviso').textContent = 'A base de ativos não está carregada. Sem ela, "A localizar" fica vazio e as descrições vêm só do arquivo do celular.';
  $('btnStatus').textContent = c.status === 'finalizada' ? 'Reabrir conferência' : 'Marcar como finalizada';
  mostrarArquivo(c);
  $('btnTermos').textContent = 'Termos de transferência' + (dados.transferir.length ? ' (' + dados.transferir.length + ')' : '');
  if (!$('termoBox').hidden && $('termoBox').dataset.codigo !== c.codigo) $('termoBox').hidden = true;
  $('termoBox').dataset.codigo = c.codigo;

  const cartoes = [
    [dados.totalFilial, 'ativos da filial no sistema', ''],
    [dados.proprios, 'localizados da filial (' + pct(dados.proprios, dados.totalFilial) + ')', 'r-ok'],
    [dados.aLocalizar.length, 'a localizar (' + pct(dados.aLocalizar.length, dados.totalFilial) + ')', ''],
    [dados.transferir.length, 'de outra filial, a transferir', 'r-transf'],
    [dados.naoCadastrados.length, 'não cadastrados na base', 'r-nao'],
    [dados.semPlaqueta, 'da filial sem nº de patrimônio', '']
  ];
  $('resumo').innerHTML = cartoes.map(([n, r, cl]) => '<div class="' + (n ? cl : '') + '"><b>' + Number(n).toLocaleString('pt-BR') + '</b><span>' + escapar(r) + '</span></div>').join('');

  const abas = $('abas');
  abas.innerHTML = '';
  for (const a of ABAS) {
    const b = document.createElement('button');
    b.textContent = a.nome + ' ' + dados[a.id].length.toLocaleString('pt-BR');
    if (a.id === abaAtual) b.className = 'sel';
    b.addEventListener('click', () => { abaAtual = a.id; abrirAba(); });
    b.dataset.aba = a.id;
    abas.appendChild(b);
  }
  desenharTabela();
  desenharConferencias();
}

function abrirAba() {
  document.querySelectorAll('#abas button').forEach(b => b.classList.toggle('sel', b.dataset.aba === abaAtual));
  desenharTabela();
}

function desenharTabela() {
  const filtro = semAcento($('busca').value);
  let linhas = linhasDaAba(abaAtual, dados);
  if (filtro) linhas = linhas.filter(r => semAcento(r.join(' ')).includes(filtro));
  const LIMITE = 1000;
  const cab = COLUNAS[abaAtual];
  const iDesc = cab.indexOf('Descrição');
  let html = '<thead><tr>' + cab.map(c => '<th>' + escapar(c) + '</th>').join('') + '</tr></thead><tbody>';
  for (const r of linhas.slice(0, LIMITE)) {
    html += '<tr>' + r.map((v, i) => '<td' + (i === iDesc ? ' class="larga"' : '') + '>' + escapar(v) + '</td>').join('') + '</tr>';
  }
  if (!linhas.length) html += '<tr><td colspan="' + cab.length + '">' + (filtro ? 'Nenhuma linha corresponde ao filtro.' : 'Nada nesta lista.') + '</td></tr>';
  $('tabela').innerHTML = html + '</tbody>';
  $('tabInfo').textContent = linhas.length.toLocaleString('pt-BR') + ' linhas' +
    (linhas.length > LIMITE ? ' (mostrando as primeiras ' + LIMITE + '; o Excel traz todas)' : '');
}
$('busca').addEventListener('input', () => { if (dados) desenharTabela(); });

// ---------- Ações ----------
const LARGURAS = { localizados: [12, 60, 11, 11, 15, 20, 18, 20, 20, 12, 10], aLocalizar: [12, 60, 11, 15, 13, 15, 15, 28], transferir: [12, 60, 20, 22, 20, 18, 20, 20], naoCadastrados: [12, 12, 20, 18, 20, 20, 10] };

function relatorioBlob(d) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, abaDeMatriz(linhasResumo(d), [58, 40, 14]), 'Resumo');
  for (const a of ABAS) XLSX.utils.book_append_sheet(wb, abaDeMatriz([COLUNAS[a.id]].concat(linhasDaAba(a.id, d)), LARGURAS[a.id]), a.nome);
  return planilhaParaBlob(wb);
}

function planilhaUmaAba(id, d) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, abaDeMatriz([COLUNAS[id]].concat(linhasDaAba(id, d)), LARGURAS[id]), ABAS.find(a => a.id === id).nome);
  return planilhaParaBlob(wb);
}

$('btnRelatorio').addEventListener('click', () => baixarArquivo(relatorioBlob(dados), 'Relatorio_Conferencia_' + dados.conf.codigo + '.xlsx'));

$('btnStatus').addEventListener('click', async () => {
  const c = await confLer(selecionada);
  if (c.status === 'finalizada') {
    c.status = 'aberta'; c.fechadaEm = 0;
  } else {
    if (!confirm('Marcar ' + c.codigo + ' como finalizada?\n\nNovos arquivos desta conferência serão recusados na importação.')) return;
    c.status = 'finalizada'; c.fechadaEm = Date.now();
  }
  await confGravar(c);
  registrarEvento(c.status === 'finalizada' ? 'Conferência finalizada' : 'Conferência reaberta', c.codigo);
  if (c.status === 'finalizada' && await pastaPermitida(false)) await arquivar(c.codigo);
  abrir(selecionada);
});

$('btnArquivar').addEventListener('click', async () => {
  if (!(await pastaPermitida(true))) {
    $('arquivoInfo').className = 'nota erro';
    $('arquivoInfo').textContent = pastaHandle ? 'O navegador não autorizou gravar na pasta.' : 'Escolha primeiro a pasta "01 - Controle de Ativos" na aba Acessos.';
    return;
  }
  await arquivar(selecionada);
  abrir(selecionada);
});

$('btnExcluir').addEventListener('click', async () => {
  if (!confirm('Excluir a conferência ' + selecionada + ' e todas as leituras dela deste painel?')) return;
  await apagarConferencia(selecionada);
  registrarEvento('Conferência excluída', selecionada);
  selecionada = null; dados = null;
  desenharConferencias();
});

// ---------- Início ----------
(async function iniciar() {
  await abrirBanco('conferencia-patrimonial-painel');
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  $('versao').textContent = 'versão ' + VERSAO_APP;
  const salva = await kvLer('base');
  baseInfo = await kvLer('baseInfo');
  if (salva && baseInfo) montarBase(salva);
  // apaga senha, token do GitHub e controles do "ao vivo" guardados pelas versões anteriores
  await limparLegado(['chaveBase', 'chaveVivo', 'token', 'publicacao', 'vivoVistos']);
  filiais = new Map((await kvLer('filiais')) || []);
  cargos = (await kvLer('cargos')) || [];
  logoTermo = (await kvLer('logoTermo')) || '';
  responsaveis = (await kvLer('responsaveis')) || {};
  pastaHandle = (await kvLer('pasta')) || null;
  estrutura = (await kvLer('estrutura')) || estrutura;
  usuarios = (await kvLer('usuarios')) || [];
  mostrarFiliais();
  mostrarBaseInfo();
  await desenharConferencias();
  entradaHandle = (await kvLer('pastaEntrada')) || null;
  await mostrarEntrada();
  verificarEntrada();
  setInterval(verificarEntrada, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verificarEntrada(); });
})();
