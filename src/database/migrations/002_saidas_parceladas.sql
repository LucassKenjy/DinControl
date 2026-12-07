-- =====================================================
-- DINCONTROL - SAÍDAS PARCELADAS
--
-- Uma compra parcelada (ex.: R$ 1.200 em 12x) vira um
-- registro em "parcelamentos" e uma saída em Transac para
-- cada parcela, uma por mês. Assim as parcelas entram no
-- saldo, nos gráficos e no histórico do mês em que vencem.
--
-- O script é idempotente: pode ser executado mais de uma
-- vez sem quebrar um banco que já tenha as tabelas.
--
-- Execute com:  npm run migrate
-- (ou cole o conteúdo no psql / console do provedor)
-- =====================================================


-- =====================================================
-- PARCELAMENTOS
-- Um parcelamento pertence a um usuário.
-- =====================================================

CREATE TABLE IF NOT EXISTS parcelamentos (
    id                      SERIAL PRIMARY KEY,

    user_id                 BIGINT NOT NULL
                            REFERENCES Users (id)
                            ON DELETE CASCADE,

    descricao               VARCHAR(120) NOT NULL,

    categoria               VARCHAR(50) NOT NULL,

    valor_total             NUMERIC(12, 2) NOT NULL
                            CHECK (valor_total > 0),

    quantidade_parcelas     INTEGER NOT NULL
                            CHECK (quantidade_parcelas BETWEEN 2 AND 120),

    data_primeira_parcela   TIMESTAMPTZ NOT NULL,

    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE INDEX IF NOT EXISTS idx_parcelamentos_user_id
    ON parcelamentos (user_id);


-- Mesmo padrão das demais tabelas do projeto: o servidor acessa
-- como dono da tabela, e a API pública do Supabase fica bloqueada.
ALTER TABLE parcelamentos ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- PARCELAS
-- Cada parcela é uma saída comum em Transac, ligada ao
-- parcelamento. Ao excluir o parcelamento, as parcelas
-- são excluídas junto (ON DELETE CASCADE).
-- =====================================================

ALTER TABLE Transac
    ADD COLUMN IF NOT EXISTS parcelamento_id INTEGER
        REFERENCES parcelamentos (id)
        ON DELETE CASCADE;

ALTER TABLE Transac
    ADD COLUMN IF NOT EXISTS numero_parcela INTEGER;


CREATE INDEX IF NOT EXISTS idx_transac_parcelamento_id
    ON Transac (parcelamento_id);
