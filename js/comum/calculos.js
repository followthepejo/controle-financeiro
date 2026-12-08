// GERADO por scripts/montar-celular.js a partir de app/renderer/js — não edite aqui.
// Regras de negócio (as mesmas da planilha), sem mexer na tela.
import { somarMes, novoId, norm } from './util.js';

export function operacaoDe(dados, tipo) {
  const c = dados.categorias.find((k) => k.nome === tipo);
  // "Sem operação" (-) não é cartão: conta como Débito (antes caía no crédito por engano)
  if (c) return c.operacao === 'Débito' || c.operacao === '-' ? 'Débito' : 'Crédito';
  return /[a-zà-ú]D$/.test(tipo || '') ? 'Débito' : 'Crédito';
}

// Crédito ou Débito de UM gasto: o que foi marcado nele; gasto antigo sem marca segue a categoria
export function opGasto(dados, g) {
  if (g && (g.op === 'Crédito' || g.op === 'Débito')) return g.op;
  return operacaoDe(dados, g ? g.tipo : '');
}
// Padrão sugerido ao lançar com essa categoria (o gasto pode trocar)
export const opPadrao = (dados, tipo) => (tipo ? operacaoDe(dados, tipo) : 'Crédito');

// ---------- feriados (nacionais + estado do RJ + cidade do Rio de Janeiro) e dias úteis ----------
function pascoa(ano) { // algoritmo de Meeus/Jones/Butcher
  const a = ano % 19; const b = Math.floor(ano / 100); const c = ano % 100;
  const d = Math.floor(b / 4); const e = b % 4; const f = Math.floor((b + 8) / 25); const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30; const i = Math.floor(c / 4); const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7; const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31); const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}
const isoUTC = (dt) => dt.toISOString().slice(0, 10);
export function feriadosRJ(ano) {
  const p = pascoa(ano);
  const rel = (dias) => isoUTC(new Date(p.getTime() + dias * 86400000));
  const lista = [
    [`${ano}-01-01`, 'Confraternização Universal'], [`${ano}-01-20`, 'São Sebastião (Rio)'],
    [rel(-48), 'Carnaval (segunda)'], [rel(-47), 'Carnaval (terça)'], [rel(-2), 'Sexta-feira Santa'],
    [`${ano}-04-21`, 'Tiradentes'], [`${ano}-04-23`, 'São Jorge (RJ)'], [`${ano}-05-01`, 'Dia do Trabalho'],
    [rel(60), 'Corpus Christi (Rio)'], [`${ano}-09-07`, 'Independência'], [`${ano}-10-12`, 'Nossa Senhora Aparecida'],
    [`${ano}-11-02`, 'Finados'], [`${ano}-11-15`, 'Proclamação da República'], [`${ano}-11-20`, 'Consciência Negra'],
    [`${ano}-12-25`, 'Natal'],
  ];
  return new Map(lista);
}
// Dias de semana (seg–sex) do mês, sem os feriados que caem em dia de semana
export function diasUteis(mesId) {
  const [ano, m] = mesId.split('-').map(Number);
  const fer = feriadosRJ(ano);
  const total = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  let dias = 0; const feriados = [];
  for (let dia = 1; dia <= total; dia++) {
    const dt = new Date(Date.UTC(ano, m - 1, dia));
    const sem = dt.getUTCDay();
    if (sem === 0 || sem === 6) continue;
    const iso = isoUTC(dt);
    if (fer.has(iso)) { feriados.push({ data: iso, nome: fer.get(iso) }); continue; }
    dias++;
  }
  return { dias, feriados };
}
// Vale refeição do mês: valor por dia × dias úteis do mês SEGUINTE (em dezembro recebe o de janeiro).
// Os dias podem ser editados (faltas, férias…); vazio = automático.
export function valeRefeicao(mes) {
  const r = mes.receitas || {};
  const porDia = Number(r.vrDia) || 0;
  const ref = somarMes(mes.id, 1);
  const calc = diasUteis(ref);
  const manual = Number.isInteger(r.vrDias) && r.vrDias >= 0;
  const dias = manual ? r.vrDias : calc.dias;
  return { porDia, ref, dias, automatico: calc.dias, manual, feriados: calc.feriados, valor: Math.round(porDia * dias * 100) / 100 };
}

export function resumoMes(dados, mes) {
  const r = mes.receitas;
  const descontos = r.descontos.reduce((s, d) => s + d.valor, 0);
  const liquido = r.salarioBruto - descontos;
  const outras = (r.outras || []).reduce((s, x) => s + x.valor, 0);
  const vr = valeRefeicao(mes).valor;
  const salarioTotal = liquido + r.alimentacao + r.valeCombustivel + vr + outras;
  const ganho = salarioTotal + r.extra;
  let credito = 0; let debito = 0; let assinaturas = 0; let parcelados = 0; let avista = 0;
  const porCat = new Map();
  for (const g of mes.gastos) {
    if (g.oculto) continue; // oculto não pesa
    const op = opGasto(dados, g);
    if (op === 'Débito') debito += g.valor; else credito += g.valor;
    const k = `${op}|${g.tipo || 'Sem categoria'}`; // a mesma categoria pode ter gastos no crédito e no débito
    porCat.set(k, (porCat.get(k) || 0) + g.valor);
    const p = (g.parcela || '').trim();
    if (/^fixo$/i.test(p)) assinaturas += g.valor;
    else if (p === '1/1' || !p) avista += g.valor;
    else parcelados += g.valor;
  }
  const gasto = credito + debito;
  const categorias = [...porCat.entries()].map(([k, valor]) => { const i = k.indexOf('|'); return { nome: k.slice(i + 1), valor, operacao: k.slice(0, i) }; }).sort((a, b) => b.valor - a.valor);
  return {
    liquido, descontos, outras, vr, salarioTotal, ganho, credito, debito, gasto, saldo: ganho - gasto,
    tetoCredito: mes.tetos.credito, tetoDebito: mes.tetos.debito,
    usoCredito: mes.tetos.credito ? credito / mes.tetos.credito : 0,
    usoDebito: mes.tetos.debito ? debito / mes.tetos.debito : 0,
    assinaturas, parcelados, avista, proximoMes: assinaturas + parcelados, categorias,
  };
}

export function diasRestantes(mes) {
  if (!mes.proximaRef) return null;
  const alvo = new Date(mes.proximaRef + 'T00:00:00');
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return Math.round((alvo - hoje) / 86400000);
}

export function lerParcela(txt) {
  const m = String(txt || '').replace(/\s/g, '').match(/^(\d{1,4})\/(\d{1,4})$/);
  return m ? { atual: Number(m[1]), total: Number(m[2]) } : null;
}

// Mesma lógica da macro "Criar próximo mês".
export function criarProximoMes(origem) {
  const id = somarMes(origem.id, 1);
  const erros = [];
  const gastos = [];
  for (const g of origem.gastos) {
    const p = (g.parcela || '').trim();
    if (/^fixo$/i.test(p)) { gastos.push({ ...g, id: novoId(), data: '', origem: 'automatico' }); continue; }
    const pp = lerParcela(p);
    if (!pp) { if (p) erros.push(`"${g.descricao}": parcela "${p}" inválida`); continue; }
    if (pp.atual > pp.total) { erros.push(`"${g.descricao}": parcela ${p} maior que o total`); continue; }
    if (pp.atual < pp.total) gastos.push({ ...g, id: novoId(), parcela: `${pp.atual + 1}/${pp.total}`, data: '', origem: 'automatico' });
  }
  let proximaRef = '';
  if (origem.proximaRef) {
    const d = new Date(origem.proximaRef + 'T00:00:00');
    d.setMonth(d.getMonth() + 1);
    proximaRef = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return {
    erros,
    mes: {
      id, proximaRef, tetos: { ...origem.tetos },
      receitas: { ...origem.receitas, extra: 0, vrDias: null, descontos: origem.receitas.descontos.map((x) => ({ ...x })), outras: (origem.receitas.outras || []).map((x) => ({ ...x })) },
      gastos,
    },
  };
}

// Aprende "descrição → categoria" com o histórico (para sugerir no print e no lançamento rápido).
export function mapaAprendido(dados) {
  const contagem = new Map();
  for (const m of dados.meses) for (const g of m.gastos) {
    if (!g.tipo || !g.descricao) continue;
    const k = chaveDescricao(g.descricao);
    if (!k) continue;
    const c = contagem.get(k) || new Map();
    c.set(g.tipo, (c.get(g.tipo) || 0) + 1);
    contagem.set(k, c);
  }
  const mapa = new Map();
  for (const [k, c] of contagem) mapa.set(k, [...c.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  return mapa;
}
export const chaveDescricao = (d) => norm(d).replace(/\d+\/\d+/g, '').replace(/[^a-z ]/g, '').split(' ').filter((w) => w.length > 2).slice(0, 3).join(' ');

export function sugerirCategoria(dados, mapa, descricao) {
  const k = chaveDescricao(descricao);
  if (mapa.has(k)) return mapa.get(k);
  const primeira = k.split(' ')[0];
  if (primeira) for (const [kk, v] of mapa) if (kk.split(' ')[0] === primeira) return v;
  const n = norm(descricao);
  const regras = [[/posto|shell|ipiranga|petrobras|combust/, 'CombustívelC'], [/uber|99 ?app|taxi/, 'TransporteC'], [/mercado|supermerc|atacad|assai|carrefour/, 'Mercado'],
    [/ifood|burger|mcdonald|lanche|padaria|cafe|coffee|sorvet|pizza/, 'LancheC'], [/farmac|drogar|venancio|raia|pacheco/, 'Médics'], [/igreja|ebm/, 'Curso Igreja']];
  for (const [re, cat] of regras) if (re.test(n) && dados.categorias.some((c) => c.nome === cat)) return cat;
  return '';
}

export function resumoCripto(mesCripto, cotacaoPadrao) {
  const cot = mesCripto.cotacao || cotacaoPadrao || 0;
  const dias = mesCripto.dias.filter((d) => d.pnl != null);
  const total = dias.reduce((s, d) => s + d.pnl, 0);
  const ganhos = dias.filter((d) => d.pnl > 0).reduce((s, d) => s + d.pnl, 0);
  const perdas = dias.filter((d) => d.pnl < 0).reduce((s, d) => s + d.pnl, 0);
  const meta = mesCripto.dias.reduce((s, d) => s + (d.meta || 0), 0);
  return { cot, total, totalBRL: total * cot, ganhos, perdas, diasGanhando: dias.filter((d) => d.pnl > 0).length, diasPerdendo: dias.filter((d) => d.pnl < 0).length, meta };
}

export function diasNoMes(id) { return new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)), 0).getDate(); }

// ---------- Ciclo da fatura ----------
// O mês do app é o mês da FATURA. O cartão fecha no dia "diaFechamento" (padrão 4):
// a fatura de Dezembro reúne as compras de 04/11 até 03/12 e fecha em 04/12.
// Compra feita no próprio dia do fechamento já entra na fatura seguinte.
const p2 = (n) => String(n).padStart(2, '0');
export const diaFech = (dados) => dados.config.diaFechamento || 4;
export const fechamentoDe = (dados, mesId) => `${mesId}-${p2(diaFech(dados))}`;
export function periodoFatura(dados, mes) {
  const fim = mes.proximaRef || fechamentoDe(dados, mes.id);           // data de fechamento (exclusiva)
  const inicio = `${somarMes(fim.slice(0, 7), -1)}-${fim.slice(8, 10)}`; // fechamento anterior (inclusivo)
  const ultimo = new Date(fim + 'T00:00:00'); ultimo.setDate(ultimo.getDate() - 1);
  return { inicio, fim, ultimoDia: `${ultimo.getFullYear()}-${p2(ultimo.getMonth() + 1)}-${p2(ultimo.getDate())}` };
}
export function faturaDaCompra(dados, dataISO) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataISO || '')) return null;
  const mesCompra = dataISO.slice(0, 7);
  return Number(dataISO.slice(8, 10)) >= diaFech(dados) ? somarMes(mesCompra, 1) : mesCompra;
}

// ---------- Ordem padrão dos gastos do mês (PC e celular) ----------
// 1º assinaturas (fixos), 2º parcelas (da que falta MAIS para a que falta MENOS), 3º o resto pela data (mais recente primeiro).
export const ehAssinaturaGasto = (g) => /^fixo$/i.test(String(g.parcela || '').trim()) || norm(g.tipo) === 'assinatura';
export function grupoGasto(g) {
  if (ehAssinaturaGasto(g)) return 0;
  const p = lerParcela(g.parcela);
  return p && p.total > 1 ? 1 : 2;
}
export function ordenarPadraoGastos(lista) {
  const falta = (g) => { const p = lerParcela(g.parcela); return p ? p.total - p.atual : 0; };
  const porData = (a, b) => (b.data || '').localeCompare(a.data || '') || norm(a.descricao).localeCompare(norm(b.descricao));
  return [...lista].sort((a, b) => {
    const ga = grupoGasto(a); const gb = grupoGasto(b);
    if (ga !== gb) return ga - gb;
    if (ga === 0) return norm(a.descricao).localeCompare(norm(b.descricao));
    if (ga === 1) return falta(b) - falta(a) || porData(a, b);
    return porData(a, b);
  });
}

// Cor do Saldo (PnL) — a MESMA regra da planilha (formatação condicional da linha "PnL (Sem Guardado)"):
// < 600 vermelho (negrito, itálico, riscado) · 600 a 1249,99 amarelo (riscado) · 1250 ou mais verde
export const classeSaldo = (saldo) => (saldo < 600 ? 'saldo-baixo' : saldo < 1250 ? 'saldo-medio' : 'saldo-bom');
// Cor do Total gasto — regra da planilha (linha "Total Gasto"): < 1200 verde · 1200 a 1599,99 amarelo · 1600 a 1999,99 laranja · 2000 ou mais vermelho
export const classeGasto = (total) => (total < 1200 ? 'gasto-ok' : total < 1600 ? 'gasto-atencao' : total < 2000 ? 'gasto-alto' : 'gasto-estourou');

// ---------- Pagamento da fatura do cartão ----------
// Total da fatura = tudo do cartão (todas as pessoas, sem os ocultos) que cai nesta fatura.
export function situacaoFatura(dados, mes) {
  const total = dados.cartao.filter((c) => !c.oculto && faturaDaCompra(dados, c.data) === mes.id).reduce((s, c) => s + (Number(c.valor) || 0), 0);
  const pagamentos = [...(mes.pagamentos || [])].sort((a, b) => (a.data || '').localeCompare(b.data || ''));
  const pago = pagamentos.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const r2 = (v) => Math.round(v * 100) / 100;
  return { total: r2(total), pago: r2(pago), falta: r2(Math.max(0, total - pago)), sobra: r2(Math.max(0, pago - total)), quitada: total > 0 && pago >= total - 0.005, pagamentos };
}
