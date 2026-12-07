-- =====================================================
-- DINCONTROL - ENTRADAS AUTOMÁTICAS
--
-- Uma entrada automática (ex.: salário todo dia 5, VA todo
-- dia 1) é gravada em "entradas_automaticas". Em cada dia
-- programado, o servidor cria uma entrada comum em Transac,
-- ligada à regra. Assim ela entra no saldo, nos gráficos e
-- no histórico como qualquer outra entrada.
--
-- O mesmo SQL está em src/server.js (SQL_ENTRADAS_AUTOMATICAS),
-- para o servidor criar as tabelas se a migração não rodou.
--
-- O script é idempotente.
-- =====================================================

CREATE TABLE IF NOT EXISTS entradas_automaticas (
    id              SERIAL PRIMARY KEY,

    user_id         BIGINT NOT NULL
                    REFERENCES Users (id)
                    ON DELETE CASCADE,

    descricao       VARCHAR(120) NOT NULL,
    categoria       VARCHAR(50) NOT NULL,

    carteira        VARCHAR(20) NOT NULL DEFAULT 'DINHEIRO'
                    CHECK (carteira IN ('DINHEIRO', 'VA_VR', 'TRANSPORTE')),

    valor           NUMERIC(12, 2) NOT NULL
                    CHECK (valor > 0),

    -- MENSAL: "dia" é o dia do mês (1 a 31; em meses mais
    -- curtos vale o último dia). SEMANAL: "dia" é o dia da
    -- semana (0 = domingo ... 6 = sábado).
    frequencia      VARCHAR(10) NOT NULL
                    CHECK (frequencia IN ('MENSAL', 'SEMANAL')),

    dia             SMALLINT NOT NULL,

    data_inicio     DATE NOT NULL,

    -- Último dia já verificado. As próximas entradas são
    -- criadas a partir do dia seguinte.
    gerado_ate      DATE,

    ativa           BOOLEAN NOT NULL DEFAULT TRUE,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT entradas_automaticas_dia_check CHECK (
        (frequencia = 'MENSAL' AND dia BETWEEN 1 AND 31) OR
        (frequencia = 'SEMANAL' AND dia BETWEEN 0 AND 6)
    )
);


CREATE INDEX IF NOT EXISTS idx_entradas_automaticas_user_id
    ON entradas_automaticas (user_id);


-- Mesmo padrão das demais tabelas: a API pública do
-- Supabase fica bloqueada; o servidor acessa como dono.
ALTER TABLE entradas_automaticas ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- ENTRADAS GERADAS
-- Cada entrada gerada fica ligada à regra e ao dia em que
-- foi programada. Ao excluir a regra, as entradas que já
-- caíram continuam no histórico (ON DELETE SET NULL).
-- =====================================================

ALTER TABLE Transac
    ADD COLUMN IF NOT EXISTS entrada_automatica_id INTEGER
        REFERENCES entradas_automaticas (id)
        ON DELETE SET NULL;

ALTER TABLE Transac
    ADD COLUMN IF NOT EXISTS ocorrencia DATE;


-- Impede a mesma regra de gerar duas entradas no mesmo dia
CREATE UNIQUE INDEX IF NOT EXISTS idx_transac_entrada_automatica_ocorrencia
    ON Transac (entrada_automatica_id, ocorrencia)
    WHERE entrada_automatica_id IS NOT NULL;
