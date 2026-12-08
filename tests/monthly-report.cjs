// Testes do relatório do mês (frontend/src/utils/monthlyReport.ts).
// Rode com: node --test tests/
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('../frontend/node_modules/typescript');

function carregar(arquivo) {
  const { outputText } = ts.transpileModule(fs.readFileSync(arquivo, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const modulo = { exports: {} };
  vm.runInNewContext(outputText, { exports: modulo.exports, module: modulo, require: () => ({}) });
  return modulo.exports;
}

const { gerarRelatorioMensal, mesAnterior, variacao } = carregar('frontend/src/utils/monthlyReport.ts');

let proximoId = 1;
// Meio-dia local, como o app grava as datas
const tx = (dia, tipo, valor, categoria, extra = {}) =>
  ({ id: proximoId++, data: new Date(`${dia}T12:00:00`).toISOString(), tipo, valor, categoria, ...extra });

const transacoes = [
  tx('2026-11-30', 'ENTRADA', '2000.00', 'Salario'),
  tx('2026-11-15', 'SAIDA', '500.00', 'Lazer'),
  tx('2026-12-05', 'ENTRADA', '3000.00', 'Salario', { entrada_automatica_id: 1 }),
  tx('2026-12-01', 'ENTRADA', '800.00', 'Beneficio', { carteira: 'VA_VR' }),
  tx('2026-12-10', 'SAIDA', '400.00', 'Outros', { parcelamento_id: 7 }),
  tx('2026-12-02', 'SAIDA', '120.00', 'Alimentacao', { carteira: 'VA_VR' }),
  tx('2026-12-03', 'SAIDA', '80.00', 'Alimentacao'),
  tx('2027-01-10', 'SAIDA', '400.00', 'Outros', { parcelamento_id: 7 }),
];

test('mês anterior vira o ano em janeiro', () => {
  assert.equal(mesAnterior('2027-01'), '2026-12');
  assert.equal(mesAnterior('2026-12'), '2026-11');
});

test('variação em % e sem base', () => {
  assert.equal(variacao(150, 100), 50);
  assert.equal(variacao(50, 100), -50);
  assert.equal(variacao(10, 0), null);
});

test('totais, saldos por carteira e comparação com o mês anterior', () => {
  const r = gerarRelatorioMensal(transacoes, '2026-12', new Date('2026-12-08T12:00:00'));

  assert.deepEqual({ ...r.totais }, { entradas: 3800, saidas: 600, saldo: 3200 });
  assert.deepEqual({ ...r.anterior }, { entradas: 2000, saidas: 500, saldo: 1500 });
  assert.deepEqual({ ...r.porCarteira.DINHEIRO }, { entradas: 3000, saidas: 480, saldo: 2520 });
  assert.deepEqual({ ...r.porCarteira.VA_VR }, { entradas: 800, saidas: 120, saldo: 680 });
  assert.equal(r.quantidade, 5);
  // Ordem cronológica
  assert.equal(r.transacoes[0].categoria, 'Beneficio');
});

test('categorias ordenadas por valor, com porcentagem e quantidade', () => {
  const r = gerarRelatorioMensal(transacoes, '2026-12', new Date('2026-12-08T12:00:00'));
  const saidas = JSON.parse(JSON.stringify(r.saidasPorCategoria.map((l) => [l.categoria, l.valor, l.quantidade, l.porcentagem])));

  assert.deepEqual(saidas, [['Outros', 400, 1, 66.7], ['Alimentacao', 200, 2, 33.3]]);
  assert.equal(r.entradasPorCategoria[0].categoria, 'Salario');
});

test('destaques: parcelas, automáticas, maior saída e média diária', () => {
  const r = gerarRelatorioMensal(transacoes, '2026-12', new Date('2026-12-08T12:00:00'));

  assert.deepEqual({ ...r.parcelas }, { valor: 400, quantidade: 1 });
  assert.deepEqual({ ...r.automaticas }, { valor: 3000, quantidade: 1 });
  assert.equal(Number(r.maiorSaida.valor), 400);
  // Mês atual: média até hoje (dia 8)
  assert.equal(r.diasConsiderados, 8);
  assert.equal(r.mediaDiariaSaidas, 75);
  // Mês passado: o mês inteiro
  assert.equal(gerarRelatorioMensal(transacoes, '2026-11', new Date('2026-12-08T12:00:00')).diasConsiderados, 30);
});

test('mês sem transações', () => {
  const r = gerarRelatorioMensal(transacoes, '2025-06', new Date('2026-12-08T12:00:00'));
  assert.equal(r.quantidade, 0);
  assert.equal(r.maiorSaida, null);
  assert.equal(r.saidasPorCategoria.length, 0);
});
