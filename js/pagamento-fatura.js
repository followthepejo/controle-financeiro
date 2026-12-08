// Pagamento da fatura do cartão (pode ser em partes): Total · Pago · Falta pagar. Usado nas abas Cartão e Mês.
import { html, brl, dataBR, hojeISO, lerValor, avisar, confirmar, novoId, nomeMes } from './comum/util.js';
import { situacaoFatura } from './comum/calculos.js';
import { barra, I } from './ui.js';

export function blocoPagamento(est, mesId) {
  const mes = est.dados.meses.find((m) => m.id === mesId);
  if (!mes) return html`<section class="cartao pag-fatura"><h3>Pagamento da fatura</h3><p class="sutil pequeno">Crie o mês de ${nomeMes(mesId)} para lançar o pagamento desta fatura.</p></section>`;
  const s = situacaoFatura(est.dados, mes);
  return html`<section class="cartao pag-fatura ${s.quitada ? 'quitada' : ''}" data-pag-mes="${mes.id}">
    <div class="cartao-topo"><h3>Pagamento da fatura</h3>${s.quitada ? html`<span class="etiqueta novo">${I.check} Paga</span>` : s.pago > 0 ? html`<span class="etiqueta aviso">Paga em parte</span>` : html`<span class="etiqueta">Em aberto</span>`}</div>
    <div class="pag-numeros">
      <div><span class="rotulo">Total</span><b>${brl(s.total)}</b></div>
      <div><span class="rotulo">Pago</span><b class="pos">${brl(s.pago)}</b></div>
      <div><span class="rotulo">${s.sobra > 0 ? 'Pago a mais' : 'Falta pagar'}</span><b class="${s.falta > 0 ? 'neg' : ''}">${brl(s.sobra > 0 ? s.sobra : s.falta)}</b></div>
    </div>
    ${barra(s.total ? s.pago / s.total : 0, false)}
    ${s.pagamentos.length ? html`<ul class="lista-gastos">${s.pagamentos.map((p) => html`<li><span class="data">${dataBR(p.data).slice(0, 5)}</span><span class="desc">Pagamento</span><b>${brl(p.valor)}</b><button class="icone-btn pequeno" data-pag-apagar="${p.id}" aria-label="Apagar pagamento">${I.lixo}</button></li>`)}</ul>` : ''}
    <form class="pag-form" autocomplete="off">
      <input name="valor" inputmode="numeric" data-moeda placeholder="Valor" value="${s.falta > 0 ? s.falta.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''}" aria-label="Valor pago">
      <input name="data" type="date" value="${hojeISO()}" aria-label="Data do pagamento">
      <button class="btn primario" type="submit">${I.check} Lançar</button>
    </form>
  </section>`;
}

// liga os botões do quadro (chamar depois de desenhar a tela)
export function ligarPagamento(raiz, est, ctx) {
  const caixa = raiz.querySelector('[data-pag-mes]');
  if (!caixa) return;
  const mes = est.dados.meses.find((m) => m.id === caixa.dataset.pagMes);
  caixa.querySelector('.pag-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const valor = lerValor(f.valor.value);
    if (!Number.isFinite(valor) || valor <= 0) return avisar('Digite o valor pago.', 'erro');
    if (!f.data.value) return avisar('Escolha a data do pagamento.', 'erro');
    mes.pagamentos = mes.pagamentos || [];
    mes.pagamentos.push({ id: novoId(), data: f.data.value, valor });
    await ctx.salvar();
    const s = situacaoFatura(est.dados, mes);
    avisar(s.quitada ? `Fatura de ${nomeMes(mes.id)} paga.` : `Pagamento lançado. Falta ${brl(s.falta)}.`);
    ctx.redesenhar();
  });
  caixa.querySelectorAll('[data-pag-apagar]').forEach((b) => b.addEventListener('click', async () => {
    const p = (mes.pagamentos || []).find((x) => x.id === b.dataset.pagApagar);
    if (!p || !(await confirmar('Apagar pagamento?', `${brl(p.valor)} em ${dataBR(p.data)}.`, 'Apagar', true))) return;
    mes.pagamentos = mes.pagamentos.filter((x) => x !== p);
    if (!mes.pagamentos.length) delete mes.pagamentos;
    await ctx.salvar(); avisar('Pagamento apagado.'); ctx.redesenhar();
  }));
}
