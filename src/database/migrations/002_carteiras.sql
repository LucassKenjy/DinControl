-- =====================================================
-- DINCONTROL - CARTEIRAS (SALDOS SEPARADOS)
--
-- Cada transação passa a dizer de qual saldo ela é:
--   DINHEIRO   → conta / dinheiro (padrão)
--   VA_VR      → vale-alimentação / vale-refeição
--   TRANSPORTE → vale-transporte / vale-combustível
--
-- As transações que já existem ficam em DINHEIRO.
-- O script é idempotente.
-- =====================================================

ALTER TABLE Transac
    ADD COLUMN IF NOT EXISTS carteira VARCHAR(20) NOT NULL DEFAULT 'DINHEIRO';


DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'transac_carteira_check'
    ) THEN
        ALTER TABLE Transac
            ADD CONSTRAINT transac_carteira_check
            CHECK (carteira IN ('DINHEIRO', 'VA_VR', 'TRANSPORTE'));
    END IF;
END
$$;
