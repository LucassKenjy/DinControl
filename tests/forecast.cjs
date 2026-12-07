// Testes da previsão do próximo mês (frontend/src/utils/forecast.ts).
// Rode com: node --test tests/
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('../frontend/node_modules/typescript');

function carregar(arquivo) {
  const fonte = fs.readFileSync(arquivo, 'utf8');
  const { outputText } = ts.transpileModule(fonte, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const modulo = { exports: {} };
  vm.runInNewContext(outputText, { exports: modulo.exports, module: modulo, require: () => ({}) });
  return modulo.exports;
}

const { calcularPrevisao, diasDaRegraNoMes, mesSeguinte } = carregar('frontend/src/utils/forecast.ts');

// Meio-dia local, como o app grava as datas
const tx = (dia, tipo, valor, extra = {}) => ({ data: new Date(`${dia}T12:00:00`).toISOString(), tipo, valor, categoria: 'Outros', ...extra });
const regra = (extra) => ({ id: 1, descricao: 'Salário', carteira: 'DINHEIRO', valor: '3000.00', frequencia: 'MENSAL', dia: 5, data_inicio: '2026-01-01', ativa: true, ...extra });

test('mês seguinte vira o ano em dezembro', () => {
  assert.equal(mesSeguinte('2026-12'), '2027-01');
  assert.equal(mesSeguinte('2026-01'), '2026-02');
});

test('dia 31 cai no último dia de meses curtos; semanal conta cada semana', () => {
  assert.deepEqual([...diasDaRegraNoMes(regra({ dia: 31 }), '2027-02')], ['2027-02-28']);
  // Janeiro de 2027 tem 4 segundas: 4, 11, 18, 25
  assert.equal(diasDaRegraNoMes(regra({ frequencia: 'SEMANAL', dia: 1 }), '2027-01').length, 4);
  // Regra pausada ou que começa depois não entra
  assert.equal(diasDaRegraNoMes(regra({ ativa: false }), '2027-01').length, 0);
  assert.equal(diasDaRegraNoMes(regra({ data_inicio: '2027-01-06' }), '2027-01').length, 0);
});

test('previsão soma entradas automáticas e parcelas da conta no mês', () => {
  const transacoes = [
    tx('2027-01-10', 'SAIDA', '400.00', { parcelamento_id: 7, parcelamento_descricao: 'Geladeira', numero_parcela: 2, quantidade_parcelas: 3 }),
    tx('2027-01-15', 'SAIDA', '100.00', { parcelamento_id: 8, parcelamento_descricao: 'Curso', numero_parcela: 1, quantidade_parcelas: 2 }),
    tx('2027-01-20', 'SAIDA', '50.00'),
    tx('2027-02-10', 'SAIDA', '400.00', { parcelamento_id: 7 }), // outro mês
    tx('2027-01-10', 'SAIDA', '999.00', { carteira: 'VA_VR' }), // outro saldo
  ];
  const regras = [regra(), regra({ id: 2, descricao: 'VA', carteira: 'VA_VR', valor: '800' })];
  const p = calcularPrevisao(transacoes, regras, '2027-01');

  assert.equal(p.entradas, 3000);
  assert.equal(p.saidas, 550);
  assert.equal(p.parcelas, 500);
  assert.equal(p.quantidadeParcelas, 2);
  assert.equal(p.saldo, 2450);
  assert.equal(p.itens[0].descricao, 'Salário');
  assert.equal(p.itens[1].descricao, 'Geladeira (2/3)');
});

test('entrada automática já criada no mês não conta duas vezes', () => {
  const transacoes = [tx('2027-01-05', 'ENTRADA', '3000.00', { entrada_automatica_id: 1, entrada_automatica_descricao: 'Salário' })];
  const p = calcularPrevisao(transacoes, [regra()], '2027-01');
  assert.equal(p.entradas, 3000);
  assert.equal(p.itens.length, 1);
});
