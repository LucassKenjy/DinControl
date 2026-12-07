const express = require("express");
const pool = require("./database/db");
const dns = require("dns").promises;
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");
const path = require("path");
const { readFile } = require("fs/promises");
const app = express();
const pastaFrontend = path.join(__dirname, "..", "frontend", "dist");

async function servirFrontend(req, res) {
    // O HTML referencia arquivos com hash que mudam a cada build.
    // res.send gera o ETag pelo conteúdo, em vez do tamanho e da data do arquivo.
    const html = await readFile(path.join(pastaFrontend, "index.html"));
    res.set("Cache-Control", "no-store");
    res.type("html").send(html);
}


// =====================================================
// CONFIGURAÇÕES
// =====================================================

const COOKIE_NAME = "dincontrol_token";
const TEMPO_TOKEN = "7d";
const TEMPO_COOKIE = 7 * 24 * 60 * 60 * 1000;


// =====================================================
// MIDDLEWARES
// =====================================================

app.use(express.json());
app.use(cookieParser());
app.get(["/", "/index.html"], servirFrontend);
app.use(express.static(pastaFrontend, { index: false }));
app.use("/assets", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.status(404).type("text").send("Arquivo não encontrado.");
});


// =====================================================
// FUNÇÕES AUXILIARES
// =====================================================

function escaparHtml(texto) {
    return String(texto)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}


function normalizarEmail(email) {
    return String(email)
        .trim()
        .toLowerCase();
}


async function validarEmail(email) {
    const regexEmail =
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!regexEmail.test(email)) {
        return false;
    }

    const dominio =
        email.split("@")[1];

    if (!dominio) {
        return false;
    }

    try {
        const registrosMX =
            await dns.resolveMx(dominio);

        return registrosMX.length > 0;

    } catch (erro) {
        console.log(
            "Domínio de email inválido:",
            dominio
        );

        return false;
    }
}


function possuiSequenciaNumerica(senha) {
    const digitos =
        senha.split("").map(Number);

    for (
        let i = 0;
        i <= digitos.length - 3;
        i++
    ) {
        const a = digitos[i];
        const b = digitos[i + 1];
        const c = digitos[i + 2];

        const crescente =
            b === a + 1 &&
            c === b + 1;

        const decrescente =
            b === a - 1 &&
            c === b - 1;

        if (crescente || decrescente) {
            return true;
        }
    }

    return false;
}


const TIPOS_TRANSACAO = ["ENTRADA", "SAIDA"];

// Saldos separados: conta, VA/VR e vale-transporte/combustível.
const CARTEIRAS = ["DINHEIRO", "VA_VR", "TRANSPORTE"];

function validarDadosTransacao(tipo, valor, categoria, carteira) {
    if (
        !tipo ||
        valor === undefined ||
        !categoria
    ) {
        return "Dados da transação incompletos";
    }

    if (!TIPOS_TRANSACAO.includes(tipo)) {
        return "Tipo de transação inválido";
    }

    const numero = Number(valor);

    if (!Number.isFinite(numero) || numero <= 0) {
        return "Valor da transação inválido";
    }

    if (String(categoria).trim().length > 50) {
        return "Categoria inválida";
    }

    if (
        carteira !== undefined &&
        !CARTEIRAS.includes(carteira)
    ) {
        return "Saldo da transação inválido";
    }

    return null;
}


function obterJwtSecret() {
    if (!process.env.JWT_SECRET) {
        throw new Error(
            "JWT_SECRET não configurado no ambiente."
        );
    }

    return process.env.JWT_SECRET;
}


function opcoesCookie() {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: TEMPO_COOKIE
    };
}


function opcoesLimparCookie() {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/"
    };
}


function criarToken(usuarioId) {
    return jwt.sign(
        {
            usuarioId: Number(usuarioId)
        },
        obterJwtSecret(),
        {
            expiresIn: TEMPO_TOKEN
        }
    );
}


function autenticarUsuario(req, res, next) {
    const token =
        req.cookies[COOKIE_NAME];

    if (!token) {
        return res.status(401).json({
            erro: "Usuário não autenticado."
        });
    }

    try {
        const payload =
            jwt.verify(
                token,
                obterJwtSecret()
            );

        req.usuarioId =
            Number(payload.usuarioId);

        return next();

    } catch (erro) {
        res.clearCookie(
            COOKIE_NAME,
            opcoesLimparCookie()
        );

        return res.status(401).json({
            erro: "Sessão inválida ou expirada."
        });
    }
}


// =====================================================
// CADASTRAR USUÁRIO
// =====================================================

app.post("/users", async (req, res) => {
    try {
        const {
            nome,
            email,
            senha
        } = req.body;

        if (!nome || !email || !senha) {
            return res.status(400).json({
                erro:
                    "Nome, email e senha são obrigatórios"
            });
        }

        if (!/^\d+$/.test(senha)) {
            return res.status(400).json({
                erro:
                    "A senha deve conter somente números."
            });
        }

        if (senha.length < 5) {
            return res.status(400).json({
                erro:
                    "A senha deve conter no mínimo 5 números."
            });
        }

        if (possuiSequenciaNumerica(senha)) {
            return res.status(400).json({
                erro:
                    "A senha não pode conter sequências numéricas óbvias (ex: 1234, 4321)."
            });
        }

        const emailNormalizado =
            normalizarEmail(email);

        const emailValido =
            await validarEmail(
                emailNormalizado
            );

        if (!emailValido) {
            return res.status(400).json({
                erro:
                    "Digite um endereço de e-mail válido"
            });
        }

        const usuarioExistente =
            await pool.query(
                `
                SELECT id

                FROM Users

                WHERE LOWER(email) = $1
                `,
                [
                    emailNormalizado
                ]
            );

        if (
            usuarioExistente.rowCount > 0
        ) {
            return res.status(409).json({
                erro:
                    "Este e-mail já está cadastrado"
            });
        }

        const senhaHash =
            await bcrypt.hash(
                senha,
                12
            );

        const resultado =
            await pool.query(
                `
                INSERT INTO Users
                (
                    nome,
                    email,
                    senha
                )

                VALUES
                ($1, $2, $3)

                RETURNING
                    id,
                    nome,
                    email
                `,
                [
                    nome.trim(),
                    emailNormalizado,
                    senhaHash
                ]
            );

        return res.status(201).json({
            mensagem:
                "Usuário cadastrado com sucesso",

            usuario:
                resultado.rows[0]
        });

    } catch (error) {
        console.error(
            "Erro ao cadastrar usuário:",
            error
        );

        return res.status(500).json({
            erro:
                "Erro ao cadastrar usuário"
        });
    }
});


// =====================================================
// LOGIN
// =====================================================

app.post("/login", async (req, res) => {
    try {
        const {
            email,
            senha
        } = req.body;

        if (!email || !senha) {
            return res.status(400).json({
                erro:
                    "Email e senha são obrigatórios"
            });
        }

        const emailNormalizado =
            normalizarEmail(email);

        const resultado =
            await pool.query(
                `
                SELECT
                    id,
                    nome,
                    email,
                    senha

                FROM Users

                WHERE LOWER(email) = $1
                `,
                [
                    emailNormalizado
                ]
            );

        if (
            resultado.rowCount === 0
        ) {
            return res.status(401).json({
                erro:
                    "E-mail ou senha incorretos"
            });
        }

        const usuario =
            resultado.rows[0];

        let senhaCorreta = false;

        const senhaJaCriptografada =
            String(usuario.senha)
                .startsWith("$2");

        if (senhaJaCriptografada) {
            senhaCorreta =
                await bcrypt.compare(
                    senha,
                    usuario.senha
                );

        } else {
            // Compatibilidade temporária
            // com contas antigas.
            senhaCorreta =
                usuario.senha === senha;

            if (senhaCorreta) {
                const senhaHash =
                    await bcrypt.hash(
                        senha,
                        12
                    );

                await pool.query(
                    `
                    UPDATE Users

                    SET senha = $1

                    WHERE id = $2
                    `,
                    [
                        senhaHash,
                        usuario.id
                    ]
                );
            }
        }

        if (!senhaCorreta) {
            return res.status(401).json({
                erro:
                    "E-mail ou senha incorretos"
            });
        }

        const token =
            criarToken(usuario.id);

        res.cookie(
            COOKIE_NAME,
            token,
            opcoesCookie()
        );

        return res.status(200).json({
            mensagem:
                "Login realizado com sucesso",

            usuario: {
                id: usuario.id,
                nome: usuario.nome,
                email: usuario.email
            }
        });

    } catch (error) {
        console.error(
            "Erro ao realizar login:",
            error
        );

        return res.status(500).json({
            erro:
                "Erro ao realizar login"
        });
    }
});


// =====================================================
// LOGOUT
// =====================================================

app.post("/logout", (req, res) => {
    res.clearCookie(
        COOKIE_NAME,
        opcoesLimparCookie()
    );

    return res.status(200).json({
        mensagem:
            "Logout realizado com sucesso."
    });
});


// =====================================================
// USUÁRIO LOGADO
// =====================================================

app.get(
    "/me",
    autenticarUsuario,
    async (req, res) => {
        try {
            const resultado =
                await pool.query(
                    `
                    SELECT
                        id,
                        nome,
                        email

                    FROM Users

                    WHERE id = $1
                    `,
                    [
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                res.clearCookie(
                    COOKIE_NAME,
                    opcoesLimparCookie()
                );

                return res.status(401).json({
                    erro:
                        "Usuário não encontrado."
                });
            }

            return res.status(200).json({
                usuario:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao buscar usuário logado:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar usuário."
            });
        }
    }
);


// =====================================================
// ATUALIZAR USUÁRIO LOGADO
// =====================================================

app.put(
    "/me",
    autenticarUsuario,
    async (req, res) => {
        try {
            const {
                nome,
                email,
                senha
            } = req.body;

            if (
                !nome ||
                !email ||
                !senha
            ) {
                return res.status(400).json({
                    erro:
                        "Nome, email e senha são obrigatórios"
                });
            }

            const novoEmailNormalizado =
                normalizarEmail(email);

            const emailValido =
                await validarEmail(
                    novoEmailNormalizado
                );

            if (!emailValido) {
                return res.status(400).json({
                    erro:
                        "Digite um endereço de e-mail válido"
                });
            }

            const usuarioAtual =
                await pool.query(
                    `
                    SELECT
                        id,
                        senha

                    FROM Users

                    WHERE id = $1
                    `,
                    [
                        req.usuarioId
                    ]
                );

            if (
                usuarioAtual.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Usuário não encontrado"
                });
            }

            const senhaSalva =
                usuarioAtual.rows[0].senha;

            let senhaCorreta = false;

            if (
                String(senhaSalva)
                    .startsWith("$2")
            ) {
                senhaCorreta =
                    await bcrypt.compare(
                        senha,
                        senhaSalva
                    );
            } else {
                senhaCorreta =
                    senhaSalva === senha;
            }

            if (!senhaCorreta) {
                return res.status(401).json({
                    erro:
                        "Senha incorreta."
                });
            }

            const emailExistente =
                await pool.query(
                    `
                    SELECT id

                    FROM Users

                    WHERE LOWER(email) = $1
                    AND id <> $2
                    `,
                    [
                        novoEmailNormalizado,
                        req.usuarioId
                    ]
                );

            if (
                emailExistente.rowCount > 0
            ) {
                return res.status(409).json({
                    erro:
                        "Este e-mail já está cadastrado"
                });
            }

            const resultado =
                await pool.query(
                    `
                    UPDATE Users

                    SET
                        nome = $1,
                        email = $2

                    WHERE id = $3

                    RETURNING
                        id,
                        nome,
                        email
                    `,
                    [
                        nome.trim(),
                        novoEmailNormalizado,
                        req.usuarioId
                    ]
                );

            return res.status(200).json({
                mensagem:
                    "Usuário atualizado com sucesso",

                usuario:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao atualizar usuário:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao atualizar usuário"
            });
        }
    }
);


// =====================================================
// TRANSAÇÕES
// =====================================================


// =====================================================
// ESQUEMA DO BANCO CRIADO AUTOMATICAMENTE
//
// Garante as colunas e tabelas mais novas antes das rotas
// que dependem delas, para o site não quebrar se o deploy
// chegar antes de alguém rodar "npm run migrate". Cada etapa
// usa o mesmo SQL do arquivo de migração indicado. As etapas
// rodam uma vez por processo; se falharem, tentam de novo na
// próxima requisição.
// =====================================================

// migrations/003_carteiras.sql
const SQL_COLUNA_CARTEIRA = `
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
`;

// migrations/004_entradas_automaticas.sql
const SQL_ENTRADAS_AUTOMATICAS = `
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
        frequencia      VARCHAR(10) NOT NULL
                        CHECK (frequencia IN ('MENSAL', 'SEMANAL')),
        dia             SMALLINT NOT NULL,
        data_inicio     DATE NOT NULL,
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

    ALTER TABLE entradas_automaticas ENABLE ROW LEVEL SECURITY;

    ALTER TABLE Transac
        ADD COLUMN IF NOT EXISTS entrada_automatica_id INTEGER
            REFERENCES entradas_automaticas (id)
            ON DELETE SET NULL;

    ALTER TABLE Transac
        ADD COLUMN IF NOT EXISTS ocorrencia DATE;

    CREATE UNIQUE INDEX IF NOT EXISTS idx_transac_entrada_automatica_ocorrencia
        ON Transac (entrada_automatica_id, ocorrencia)
        WHERE entrada_automatica_id IS NOT NULL;
`;

// Em ordem. "tabela" e "coluna" dizem como saber se a etapa
// já foi aplicada, sem travar a tabela à toa.
const ETAPAS_ESQUEMA = [
    {
        nome: "coluna carteira",
        tabela: "transac",
        coluna: "carteira",
        sql: SQL_COLUNA_CARTEIRA
    },
    {
        nome: "entradas automáticas",
        tabela: "transac",
        coluna: "ocorrencia",
        sql: SQL_ENTRADAS_AUTOMATICAS
    }
];

async function etapaAplicada(etapa) {
    const resultado =
        await pool.query(
            `
            SELECT 1

            FROM information_schema.columns

            WHERE table_schema = current_schema()
            AND table_name = $1
            AND column_name = $2
            `,
            [
                etapa.tabela,
                etapa.coluna
            ]
        );

    return resultado.rowCount > 0;
}

async function aplicarEsquema() {
    for (const etapa of ETAPAS_ESQUEMA) {
        if (await etapaAplicada(etapa)) {
            continue;
        }

        const cliente =
            await pool.connect();

        try {
            await cliente.query("BEGIN");

            // Evita duas instâncias alterando o banco ao mesmo tempo
            await cliente.query(
                "SELECT pg_advisory_xact_lock(732001)"
            );

            await cliente.query(etapa.sql);
            await cliente.query("COMMIT");

            console.log(
                `Esquema atualizado: ${etapa.nome}.`
            );

        } catch (erro) {
            await cliente.query("ROLLBACK").catch(() => {});
            throw erro;

        } finally {
            cliente.release();
        }
    }
}

let esquemaPronto = null;

function garantirEsquema(req, res, next) {
    if (!esquemaPronto) {
        esquemaPronto =
            aplicarEsquema().catch((erro) => {
                esquemaPronto = null;

                console.error(
                    "Erro ao atualizar o esquema do banco:",
                    erro
                );
            });
    }

    esquemaPronto.then(() => next());
}

app.use(
    ["/transactions", "/recurring-incomes"],
    garantirEsquema
);


// =====================================================
// BUSCAR TRANSAÇÕES DO USUÁRIO LOGADO
// =====================================================

app.get(
    "/transactions",
    autenticarUsuario,
    async (req, res) => {
        try {
            // Cria as entradas automáticas dos dias que já chegaram
            await gerarEntradasComSeguranca(req.usuarioId);

            const resultado =
                await pool.query(
                    `
                    SELECT
                        t.id,
                        t.tipo,
                        t.valor,
                        t.categoria,
                        t.carteira,
                        t.data,
                        t.user_id,
                        t.parcelamento_id,
                        t.numero_parcela,
                        t.entrada_automatica_id,
                        e.descricao AS entrada_automatica_descricao,
                        p.descricao AS parcelamento_descricao,
                        p.quantidade_parcelas

                    FROM Transac t

                    LEFT JOIN parcelamentos p
                    ON p.id = t.parcelamento_id

                    LEFT JOIN entradas_automaticas e
                    ON e.id = t.entrada_automatica_id

                    WHERE t.user_id = $1

                    ORDER BY t.data ASC
                    `,
                    [
                        req.usuarioId
                    ]
                );

            return res.status(200).json(
                resultado.rows
            );

        } catch (error) {
            console.error(
                "Erro ao buscar transações:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar transações"
            });
        }
    }
);


// =====================================================
// CADASTRAR TRANSAÇÃO
// =====================================================

app.post(
    "/transactions",
    autenticarUsuario,
    async (req, res) => {
        try {
            const {
                tipo,
                valor,
                categoria,
                carteira,
                data
            } = req.body;

            const erroValidacao =
                validarDadosTransacao(
                    tipo,
                    valor,
                    categoria,
                    carteira
                );

            if (data !== undefined && (typeof data !== "string" ||
                !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(data) ||
                !Number.isFinite(Date.parse(data)) || new Date(data).toISOString() !== data)) {
                return res.status(400).json({ erro: "Data da transação inválida" });
            }

            if (erroValidacao) {
                return res.status(400).json({
                    erro: erroValidacao
                });
            }

            const resultado =
                await pool.query(
                    `
                    INSERT INTO Transac
                    (
                        tipo,
                        valor,
                        categoria,
                        carteira,
                        data,
                        user_id
                    )

                    VALUES
                    ($1, $2, $3, $6, COALESCE($5, CURRENT_TIMESTAMP), $4)

                    RETURNING
                        id,
                        tipo,
                        valor,
                        categoria,
                        carteira,
                        data,
                        user_id
                    `,
                    [
                        tipo,
                        valor,
                        categoria,
                        req.usuarioId,
                        data ?? null,
                        carteira ?? "DINHEIRO"
                    ]
                );

            return res.status(201).json({
                mensagem:
                    "Transação cadastrada com sucesso",

                transacao:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao cadastrar transação:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao cadastrar transação"
            });
        }
    }
);


// =====================================================
// ATUALIZAR TRANSAÇÃO
// =====================================================

app.put(
    "/transactions/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const {
                id
            } = req.params;

            const {
                tipo,
                valor,
                categoria,
                carteira
            } = req.body;

            const erroValidacao =
                validarDadosTransacao(
                    tipo,
                    valor,
                    categoria,
                    carteira
                );

            if (erroValidacao) {
                return res.status(400).json({
                    erro: erroValidacao
                });
            }

            const resultado =
                await pool.query(
                    `
                    UPDATE Transac

                    SET
                        tipo = $1,
                        valor = $2,
                        categoria = $3,
                        carteira = COALESCE($6, carteira)

                    WHERE id = $4
                    AND user_id = $5

                    RETURNING
                        id,
                        tipo,
                        valor,
                        categoria,
                        carteira,
                        data,
                        user_id
                    `,
                    [
                        tipo,
                        valor,
                        categoria,
                        id,
                        req.usuarioId,
                        carteira ?? null
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Transação não encontrada"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Transação atualizada com sucesso",

                transacao:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao atualizar transação:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao atualizar transação"
            });
        }
    }
);


// =====================================================
// EXCLUIR TRANSAÇÃO
// =====================================================

app.delete(
    "/transactions/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const {
                id
            } = req.params;

            const resultado =
                await pool.query(
                    `
                    DELETE FROM Transac

                    WHERE id = $1
                    AND user_id = $2

                    RETURNING
                        id,
                        tipo,
                        valor,
                        categoria,
                        carteira,
                        user_id
                    `,
                    [
                        id,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Transação não encontrada"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Transação excluída com sucesso",

                transacao:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao excluir transação:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao excluir transação"
            });
        }
    }
);


// =====================================================
// SAÍDAS PARCELADAS
// =====================================================
//
// Uma compra parcelada é gravada em "parcelamentos" e gera
// uma saída em Transac para cada parcela, uma por mês. Assim
// as parcelas entram no saldo, nos gráficos e no histórico
// do mês em que vencem.


// =====================================================
// LIMITES E VALIDAÇÕES
// =====================================================

const LIMITE_DESCRICAO_PARCELAMENTO = 120;
const LIMITE_CATEGORIA = 50;
const MINIMO_PARCELAS = 2;
const MAXIMO_PARCELAS = 120;

// Maior valor que cabe em NUMERIC(12, 2)
const VALOR_MAXIMO = 9999999999.99;


function dataIsoValida(data) {
    return (
        typeof data === "string" &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(data) &&
        Number.isFinite(Date.parse(data)) &&
        new Date(data).toISOString() === data
    );
}


function validarParcelamento(dados) {
    const descricao =
        textoObrigatorio(
            dados.descricao,
            LIMITE_DESCRICAO_PARCELAMENTO
        );

    if (!descricao) {
        return { erro: "Descrição inválida" };
    }

    const categoria =
        textoObrigatorio(
            dados.categoria,
            LIMITE_CATEGORIA
        );

    if (!categoria) {
        return { erro: "Categoria inválida" };
    }

    const quantidade =
        Number(dados.quantidade_parcelas);

    if (
        !Number.isInteger(quantidade) ||
        quantidade < MINIMO_PARCELAS ||
        quantidade > MAXIMO_PARCELAS
    ) {
        return {
            erro:
                `O número de parcelas deve ficar entre ${MINIMO_PARCELAS} e ${MAXIMO_PARCELAS}`
        };
    }

    const valorTotal =
        Number(dados.valor_total);

    if (
        !Number.isFinite(valorTotal) ||
        valorTotal <= 0 ||
        valorTotal > VALOR_MAXIMO
    ) {
        return { erro: "Valor total inválido" };
    }

    // Cada parcela precisa ter pelo menos R$ 0,01
    if (Math.round(valorTotal * 100) < quantidade) {
        return {
            erro:
                "O valor total é pequeno demais para esse número de parcelas"
        };
    }

    if (!dataIsoValida(dados.data_primeira_parcela)) {
        return { erro: "Data da primeira parcela inválida" };
    }

    return {
        dados: {
            descricao,
            categoria,
            valorTotal:
                Math.round(valorTotal * 100) / 100,
            quantidade,
            dataPrimeira:
                dados.data_primeira_parcela
        }
    };
}


// Divide o total em centavos. As primeiras parcelas ficam com
// o centavo que sobrar: R$ 100,00 em 3x = 33,34 + 33,33 + 33,33.
function dividirEmParcelas(valorTotal, quantidade) {
    const centavos =
        Math.round(valorTotal * 100);

    const base =
        Math.floor(centavos / quantidade);

    const resto =
        centavos - base * quantidade;

    return Array.from(
        { length: quantidade },
        (_, indice) =>
            (base + (indice < resto ? 1 : 0)) / 100
    );
}


// Mesmo dia e hora da primeira parcela, avançando um mês a cada
// parcela. Em meses mais curtos usa o último dia (31/01 -> 28/02).
function dataDaParcela(dataPrimeira, indice) {
    const inicio =
        new Date(dataPrimeira);

    const ano =
        inicio.getUTCFullYear();

    const mes =
        inicio.getUTCMonth() + indice;

    const ultimoDia =
        new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();

    return new Date(
        Date.UTC(
            ano,
            mes,
            Math.min(inicio.getUTCDate(), ultimoDia),
            inicio.getUTCHours(),
            inicio.getUTCMinutes(),
            inicio.getUTCSeconds(),
            inicio.getUTCMilliseconds()
        )
    ).toISOString();
}


// =====================================================
// BUSCAR PARCELAMENTOS DO USUÁRIO LOGADO
// =====================================================

app.get(
    "/installments",
    autenticarUsuario,
    async (req, res) => {
        try {
            const resultado =
                await pool.query(
                    `
                    SELECT
                        id,
                        descricao,
                        categoria,
                        valor_total,
                        quantidade_parcelas,
                        data_primeira_parcela,
                        created_at

                    FROM parcelamentos

                    WHERE user_id = $1

                    ORDER BY data_primeira_parcela DESC, id DESC
                    `,
                    [
                        req.usuarioId
                    ]
                );

            return res.status(200).json(
                resultado.rows
            );

        } catch (error) {
            console.error(
                "Erro ao buscar parcelamentos:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar parcelamentos"
            });
        }
    }
);


// =====================================================
// CADASTRAR SAÍDA PARCELADA
//
// O parcelamento e todas as parcelas são gravados na mesma
// transação do banco: ou entra tudo, ou nada.
// =====================================================

app.post(
    "/installments",
    autenticarUsuario,
    async (req, res) => {
        const validacao =
            validarParcelamento(req.body || {});

        if (validacao.erro) {
            return res.status(400).json({
                erro: validacao.erro
            });
        }

        const {
            descricao,
            categoria,
            valorTotal,
            quantidade,
            dataPrimeira
        } = validacao.dados;

        const valores =
            dividirEmParcelas(valorTotal, quantidade);

        const datas =
            valores.map(
                (_, indice) =>
                    dataDaParcela(dataPrimeira, indice)
            );

        const numeros =
            valores.map(
                (_, indice) => indice + 1
            );

        let cliente;

        try {
            cliente =
                await pool.connect();

            await cliente.query("BEGIN");

            const resultado =
                await cliente.query(
                    `
                    INSERT INTO parcelamentos
                    (
                        user_id,
                        descricao,
                        categoria,
                        valor_total,
                        quantidade_parcelas,
                        data_primeira_parcela
                    )

                    VALUES
                    ($1, $2, $3, $4, $5, $6)

                    RETURNING
                        id,
                        descricao,
                        categoria,
                        valor_total,
                        quantidade_parcelas,
                        data_primeira_parcela,
                        created_at
                    `,
                    [
                        req.usuarioId,
                        descricao,
                        categoria,
                        valorTotal,
                        quantidade,
                        dataPrimeira
                    ]
                );

            const parcelamento =
                resultado.rows[0];

            await cliente.query(
                `
                INSERT INTO Transac
                (
                    tipo,
                    valor,
                    categoria,
                    data,
                    user_id,
                    parcelamento_id,
                    numero_parcela
                )

                SELECT
                    'SAIDA',
                    parcela.valor,
                    $1,
                    parcela.data,
                    $2,
                    $3,
                    parcela.numero

                FROM unnest(
                    $4::numeric[],
                    $5::timestamptz[],
                    $6::integer[]
                ) AS parcela (valor, data, numero)
                `,
                [
                    categoria,
                    req.usuarioId,
                    parcelamento.id,
                    valores,
                    datas,
                    numeros
                ]
            );

            await cliente.query("COMMIT");

            return res.status(201).json({
                mensagem:
                    "Saída parcelada cadastrada com sucesso",

                parcelamento
            });

        } catch (error) {
            if (cliente) {
                await cliente
                    .query("ROLLBACK")
                    .catch(() => {});
            }

            console.error(
                "Erro ao cadastrar saída parcelada:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao cadastrar saída parcelada"
            });

        } finally {
            if (cliente) {
                cliente.release();
            }
        }
    }
);


// =====================================================
// EXCLUIR SAÍDA PARCELADA
//
// As parcelas em Transac são excluídas junto pelo
// ON DELETE CASCADE.
// =====================================================

app.delete(
    "/installments/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const id =
                idValido(req.params.id);

            if (!id) {
                return res.status(404).json({
                    erro:
                        "Parcelamento não encontrado"
                });
            }

            const resultado =
                await pool.query(
                    `
                    DELETE FROM parcelamentos

                    WHERE id = $1
                    AND user_id = $2

                    RETURNING
                        id,
                        descricao,
                        quantidade_parcelas
                    `,
                    [
                        id,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Parcelamento não encontrado"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Saída parcelada excluída com sucesso",

                parcelamento:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao excluir saída parcelada:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao excluir saída parcelada"
            });
        }
    }
);


// =====================================================
// LISTAS E ANOTAÇÕES
// =====================================================


// =====================================================
// LIMITES E VALIDAÇÕES
// =====================================================

const LIMITE_NOME_LISTA = 120;
const LIMITE_TEXTO_ITEM = 255;
const LIMITE_TITULO_NOTA = 120;
const LIMITE_CONTEUDO_NOTA = 20000;


function textoObrigatorio(valor, limite) {
    if (typeof valor !== "string") {
        return null;
    }

    const limpo = valor.trim();

    if (!limpo || limpo.length > limite) {
        return null;
    }

    return limpo;
}


function idValido(valor) {
    const numero = Number(valor);

    if (
        !Number.isInteger(numero) ||
        numero <= 0
    ) {
        return null;
    }

    return numero;
}


// =====================================================
// CONFERE SE A LISTA PERTENCE AO USUÁRIO LOGADO
//
// Toda operação com itens usa esta função antes de tocar
// no banco, então um usuário nunca alcança a lista de
// outro trocando o id da URL.
// =====================================================

async function buscarListaDoUsuario(listaId, usuarioId) {
    const resultado =
        await pool.query(
            `
            SELECT
                id,
                name,
                created_at,
                updated_at

            FROM lists

            WHERE id = $1
            AND user_id = $2
            `,
            [
                listaId,
                usuarioId
            ]
        );

    return resultado.rows[0] || null;
}


async function buscarItensDaLista(listaId) {
    const resultado =
        await pool.query(
            `
            SELECT
                id,
                list_id,
                text,
                completed,
                created_at,
                updated_at

            FROM list_items

            WHERE list_id = $1

            ORDER BY id ASC
            `,
            [
                listaId
            ]
        );

    return resultado.rows;
}


// =====================================================
// BUSCAR LISTAS DO USUÁRIO LOGADO
// =====================================================

app.get(
    "/lists",
    autenticarUsuario,
    async (req, res) => {
        try {
            const resultado =
                await pool.query(
                    `
                    SELECT
                        id,
                        name,
                        created_at,
                        updated_at

                    FROM lists

                    WHERE user_id = $1

                    ORDER BY created_at ASC, id ASC
                    `,
                    [
                        req.usuarioId
                    ]
                );

            return res.status(200).json(
                resultado.rows
            );

        } catch (error) {
            console.error(
                "Erro ao buscar listas:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar listas"
            });
        }
    }
);


// =====================================================
// BUSCAR UMA LISTA (COM OS ITENS)
// =====================================================

app.get(
    "/lists/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const listaId =
                idValido(req.params.id);

            if (!listaId) {
                return res.status(404).json({
                    erro:
                        "Lista não encontrada"
                });
            }

            const lista =
                await buscarListaDoUsuario(
                    listaId,
                    req.usuarioId
                );

            if (!lista) {
                return res.status(404).json({
                    erro:
                        "Lista não encontrada"
                });
            }

            const itens =
                await buscarItensDaLista(
                    lista.id
                );

            return res.status(200).json({
                lista,
                itens
            });

        } catch (error) {
            console.error(
                "Erro ao buscar lista:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar lista"
            });
        }
    }
);


// =====================================================
// CRIAR LISTA
// =====================================================

app.post(
    "/lists",
    autenticarUsuario,
    async (req, res) => {
        try {
            const nome =
                textoObrigatorio(
                    (req.body || {}).name,
                    LIMITE_NOME_LISTA
                );

            if (!nome) {
                return res.status(400).json({
                    erro:
                        "Digite um nome válido para a lista."
                });
            }

            const resultado =
                await pool.query(
                    `
                    INSERT INTO lists
                    (
                        user_id,
                        name
                    )

                    VALUES
                    ($1, $2)

                    RETURNING
                        id,
                        name,
                        created_at,
                        updated_at
                    `,
                    [
                        req.usuarioId,
                        nome
                    ]
                );

            return res.status(201).json({
                mensagem:
                    "Lista criada com sucesso",

                lista:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao criar lista:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao criar lista"
            });
        }
    }
);


// =====================================================
// RENOMEAR LISTA
// =====================================================

app.put(
    "/lists/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const listaId =
                idValido(req.params.id);

            const nome =
                textoObrigatorio(
                    (req.body || {}).name,
                    LIMITE_NOME_LISTA
                );

            if (!nome) {
                return res.status(400).json({
                    erro:
                        "Digite um nome válido para a lista."
                });
            }

            if (!listaId) {
                return res.status(404).json({
                    erro:
                        "Lista não encontrada"
                });
            }

            const resultado =
                await pool.query(
                    `
                    UPDATE lists

                    SET
                        name = $1,
                        updated_at = NOW()

                    WHERE id = $2
                    AND user_id = $3

                    RETURNING
                        id,
                        name,
                        created_at,
                        updated_at
                    `,
                    [
                        nome,
                        listaId,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Lista não encontrada"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Lista atualizada com sucesso",

                lista:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao atualizar lista:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao atualizar lista"
            });
        }
    }
);


// =====================================================
// EXCLUIR LISTA
//
// Os itens saem junto por causa do ON DELETE CASCADE
// declarado em list_items.list_id.
// =====================================================

app.delete(
    "/lists/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const listaId =
                idValido(req.params.id);

            if (!listaId) {
                return res.status(404).json({
                    erro:
                        "Lista não encontrada"
                });
            }

            const resultado =
                await pool.query(
                    `
                    DELETE FROM lists

                    WHERE id = $1
                    AND user_id = $2

                    RETURNING
                        id,
                        name
                    `,
                    [
                        listaId,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Lista não encontrada"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Lista excluída com sucesso",

                lista:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao excluir lista:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao excluir lista"
            });
        }
    }
);


// =====================================================
// BUSCAR ITENS DE UMA LISTA
// =====================================================

app.get(
    "/lists/:listId/items",
    autenticarUsuario,
    async (req, res) => {
        try {
            const listaId =
                idValido(req.params.listId);

            const lista =
                listaId
                    ? await buscarListaDoUsuario(
                        listaId,
                        req.usuarioId
                    )
                    : null;

            if (!lista) {
                return res.status(404).json({
                    erro:
                        "Lista não encontrada"
                });
            }

            const itens =
                await buscarItensDaLista(
                    lista.id
                );

            return res.status(200).json(itens);

        } catch (error) {
            console.error(
                "Erro ao buscar itens da lista:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar itens da lista"
            });
        }
    }
);


// =====================================================
// CRIAR ITEM DENTRO DE UMA LISTA
// =====================================================

app.post(
    "/lists/:listId/items",
    autenticarUsuario,
    async (req, res) => {
        try {
            const listaId =
                idValido(req.params.listId);

            const texto =
                textoObrigatorio(
                    (req.body || {}).text,
                    LIMITE_TEXTO_ITEM
                );

            if (!texto) {
                return res.status(400).json({
                    erro:
                        "Digite um nome válido para o item."
                });
            }

            const lista =
                listaId
                    ? await buscarListaDoUsuario(
                        listaId,
                        req.usuarioId
                    )
                    : null;

            if (!lista) {
                return res.status(404).json({
                    erro:
                        "Lista não encontrada"
                });
            }

            const resultado =
                await pool.query(
                    `
                    INSERT INTO list_items
                    (
                        list_id,
                        text
                    )

                    VALUES
                    ($1, $2)

                    RETURNING
                        id,
                        list_id,
                        text,
                        completed,
                        created_at,
                        updated_at
                    `,
                    [
                        lista.id,
                        texto
                    ]
                );

            return res.status(201).json({
                mensagem:
                    "Item adicionado com sucesso",

                item:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao adicionar item:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao adicionar item"
            });
        }
    }
);


// =====================================================
// ATUALIZAR ITEM (TEXTO E/OU CONCLUÍDO)
//
// O item só é alcançado através da lista do usuário
// logado (EXISTS abaixo), então trocar o id na URL não
// dá acesso ao item de outra pessoa.
// =====================================================

app.put(
    "/list-items/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const itemId =
                idValido(req.params.id);

            const {
                text,
                completed
            } = req.body || {};

            const textoEnviado =
                text !== undefined;

            const concluidoEnviado =
                completed !== undefined;

            if (
                !textoEnviado &&
                !concluidoEnviado
            ) {
                return res.status(400).json({
                    erro:
                        "Nenhum dado enviado para atualizar."
                });
            }

            const texto =
                textoEnviado
                    ? textoObrigatorio(
                        text,
                        LIMITE_TEXTO_ITEM
                    )
                    : null;

            if (
                textoEnviado &&
                !texto
            ) {
                return res.status(400).json({
                    erro:
                        "Digite um nome válido para o item."
                });
            }

            if (
                concluidoEnviado &&
                typeof completed !== "boolean"
            ) {
                return res.status(400).json({
                    erro:
                        "Estado do item inválido."
                });
            }

            if (!itemId) {
                return res.status(404).json({
                    erro:
                        "Item não encontrado"
                });
            }

            const resultado =
                await pool.query(
                    `
                    UPDATE list_items

                    SET
                        text =
                            COALESCE($1, text),

                        completed =
                            COALESCE($2, completed),

                        updated_at = NOW()

                    WHERE id = $3

                    AND EXISTS (
                        SELECT 1

                        FROM lists

                        WHERE lists.id = list_items.list_id
                        AND lists.user_id = $4
                    )

                    RETURNING
                        id,
                        list_id,
                        text,
                        completed,
                        created_at,
                        updated_at
                    `,
                    [
                        textoEnviado ? texto : null,
                        concluidoEnviado ? completed : null,
                        itemId,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Item não encontrado"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Item atualizado com sucesso",

                item:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao atualizar item:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao atualizar item"
            });
        }
    }
);


// =====================================================
// EXCLUIR ITEM
// =====================================================

app.delete(
    "/list-items/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const itemId =
                idValido(req.params.id);

            if (!itemId) {
                return res.status(404).json({
                    erro:
                        "Item não encontrado"
                });
            }

            const resultado =
                await pool.query(
                    `
                    DELETE FROM list_items

                    WHERE id = $1

                    AND EXISTS (
                        SELECT 1

                        FROM lists

                        WHERE lists.id = list_items.list_id
                        AND lists.user_id = $2
                    )

                    RETURNING
                        id,
                        list_id,
                        text,
                        completed
                    `,
                    [
                        itemId,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Item não encontrado"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Item excluído com sucesso",

                item:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao excluir item:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao excluir item"
            });
        }
    }
);


// =====================================================
// BUSCAR ANOTAÇÕES DO USUÁRIO LOGADO
//
// A listagem não traz o conteúdo (pode ser grande);
// ele vem em GET /notes/:id, ao abrir a anotação.
// =====================================================

app.get(
    "/notes",
    autenticarUsuario,
    async (req, res) => {
        try {
            const resultado =
                await pool.query(
                    `
                    SELECT
                        id,
                        title,
                        created_at,
                        updated_at

                    FROM notes

                    WHERE user_id = $1

                    ORDER BY created_at ASC, id ASC
                    `,
                    [
                        req.usuarioId
                    ]
                );

            return res.status(200).json(
                resultado.rows
            );

        } catch (error) {
            console.error(
                "Erro ao buscar anotações:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar anotações"
            });
        }
    }
);


// =====================================================
// BUSCAR UMA ANOTAÇÃO
// =====================================================

app.get(
    "/notes/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const notaId =
                idValido(req.params.id);

            if (!notaId) {
                return res.status(404).json({
                    erro:
                        "Anotação não encontrada"
                });
            }

            const resultado =
                await pool.query(
                    `
                    SELECT
                        id,
                        title,
                        content,
                        created_at,
                        updated_at

                    FROM notes

                    WHERE id = $1
                    AND user_id = $2
                    `,
                    [
                        notaId,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Anotação não encontrada"
                });
            }

            return res.status(200).json({
                anotacao:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao buscar anotação:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar anotação"
            });
        }
    }
);


// =====================================================
// CRIAR ANOTAÇÃO
// =====================================================

app.post(
    "/notes",
    autenticarUsuario,
    async (req, res) => {
        try {
            const titulo =
                textoObrigatorio(
                    (req.body || {}).title,
                    LIMITE_TITULO_NOTA
                );

            if (!titulo) {
                return res.status(400).json({
                    erro:
                        "Digite um título válido para a anotação."
                });
            }

            const conteudo =
                typeof (req.body || {}).content === "string"
                    ? (req.body || {}).content
                    : "";

            if (
                conteudo.length > LIMITE_CONTEUDO_NOTA
            ) {
                return res.status(400).json({
                    erro:
                        "A anotação é muito longa."
                });
            }

            const resultado =
                await pool.query(
                    `
                    INSERT INTO notes
                    (
                        user_id,
                        title,
                        content
                    )

                    VALUES
                    ($1, $2, $3)

                    RETURNING
                        id,
                        title,
                        content,
                        created_at,
                        updated_at
                    `,
                    [
                        req.usuarioId,
                        titulo,
                        conteudo
                    ]
                );

            return res.status(201).json({
                mensagem:
                    "Anotação criada com sucesso",

                anotacao:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao criar anotação:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao criar anotação"
            });
        }
    }
);


// =====================================================
// ATUALIZAR ANOTAÇÃO (TÍTULO E/OU CONTEÚDO)
// =====================================================

app.put(
    "/notes/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const notaId =
                idValido(req.params.id);

            const {
                title,
                content
            } = req.body || {};

            const tituloEnviado =
                title !== undefined;

            const conteudoEnviado =
                content !== undefined;

            if (
                !tituloEnviado &&
                !conteudoEnviado
            ) {
                return res.status(400).json({
                    erro:
                        "Nenhum dado enviado para atualizar."
                });
            }

            const titulo =
                tituloEnviado
                    ? textoObrigatorio(
                        title,
                        LIMITE_TITULO_NOTA
                    )
                    : null;

            if (
                tituloEnviado &&
                !titulo
            ) {
                return res.status(400).json({
                    erro:
                        "Digite um título válido para a anotação."
                });
            }

            if (
                conteudoEnviado &&
                typeof content !== "string"
            ) {
                return res.status(400).json({
                    erro:
                        "Conteúdo inválido."
                });
            }

            if (
                conteudoEnviado &&
                content.length > LIMITE_CONTEUDO_NOTA
            ) {
                return res.status(400).json({
                    erro:
                        "A anotação é muito longa."
                });
            }

            if (!notaId) {
                return res.status(404).json({
                    erro:
                        "Anotação não encontrada"
                });
            }

            const resultado =
                await pool.query(
                    `
                    UPDATE notes

                    SET
                        title =
                            COALESCE($1, title),

                        content =
                            COALESCE($2, content),

                        updated_at = NOW()

                    WHERE id = $3
                    AND user_id = $4

                    RETURNING
                        id,
                        title,
                        content,
                        created_at,
                        updated_at
                    `,
                    [
                        tituloEnviado ? titulo : null,
                        conteudoEnviado ? content : null,
                        notaId,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Anotação não encontrada"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Anotação salva com sucesso",

                anotacao:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao atualizar anotação:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao atualizar anotação"
            });
        }
    }
);


// =====================================================
// EXCLUIR ANOTAÇÃO
// =====================================================

app.delete(
    "/notes/:id",
    autenticarUsuario,
    async (req, res) => {
        try {
            const notaId =
                idValido(req.params.id);

            if (!notaId) {
                return res.status(404).json({
                    erro:
                        "Anotação não encontrada"
                });
            }

            const resultado =
                await pool.query(
                    `
                    DELETE FROM notes

                    WHERE id = $1
                    AND user_id = $2

                    RETURNING
                        id,
                        title
                    `,
                    [
                        notaId,
                        req.usuarioId
                    ]
                );

            if (
                resultado.rowCount === 0
            ) {
                return res.status(404).json({
                    erro:
                        "Anotação não encontrada"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Anotação excluída com sucesso",

                anotacao:
                    resultado.rows[0]
            });

        } catch (error) {
            console.error(
                "Erro ao excluir anotação:",
                error
            );

            return res.status(500).json({
                erro:
                    "Erro ao excluir anotação"
            });
        }
    }
);


// =====================================================
// RECUPERAÇÃO DE SENHA
// =====================================================


// =====================================================
// CONFIGURAÇÃO DO EMAIL
// =====================================================

const transporter =
    nodemailer.createTransport({
        service: "gmail",

        auth: {
            user:
                process.env.EMAIL_USER,

            pass:
                process.env.EMAIL_PASSWORD
        }
    });


// =====================================================
// ENVIAR CÓDIGO DE RECUPERAÇÃO
// =====================================================

app.post(
    "/forgot-password/send-code",
    async (req, res) => {
        try {
            const {
                email
            } = req.body;

            if (!email) {
                return res.status(400).json({
                    erro:
                        "Digite seu e-mail."
                });
            }

            const emailNormalizado =
                normalizarEmail(email);

            const resultadoUsuario =
                await pool.query(
                    `
                    SELECT
                        id,
                        nome,
                        email

                    FROM Users

                    WHERE LOWER(email) = $1
                    `,
                    [
                        emailNormalizado
                    ]
                );

            if (
                resultadoUsuario.rows.length === 0
            ) {
                return res.json({
                    sucesso: true,

                    mensagem:
                        "Se este e-mail estiver cadastrado, você receberá um código."
                });
            }

            const usuario =
                resultadoUsuario.rows[0];

            const codigo =
                crypto
                    .randomInt(
                        100000,
                        1000000
                    )
                    .toString();

            const codigoHash =
                crypto
                    .createHash("sha256")
                    .update(codigo)
                    .digest("hex");

            await pool.query(
                `
                DELETE FROM password_reset_codes

                WHERE user_id = $1
                `,
                [
                    usuario.id
                ]
            );

            await pool.query(
                `
                INSERT INTO password_reset_codes
                (
                    user_id,
                    codigo_hash,
                    expires_at
                )

                VALUES
                (
                    $1,
                    $2,
                    NOW() + INTERVAL '10 minutes'
                )
                `,
                [
                    usuario.id,
                    codigoHash
                ]
            );

            await transporter.sendMail({
                from:
                    `"DinControl" <${process.env.EMAIL_USER}>`,

                to:
                    usuario.email,

                subject:
                    "Código para redefinir sua senha - DinControl",

                html: `
                    <div style="background:#040b1f;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;">
                        <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;">

                            <div style="background-color:#1f6bff;background:linear-gradient(135deg,#00c2ff,#1f6bff);padding:22px 28px;">
                                <span style="font-size:22px;font-weight:bold;color:#ffffff;letter-spacing:-0.5px;">
                                    DinControl
                                </span>
                                <div style="font-size:11px;color:#e6f3ff;letter-spacing:2px;margin-top:2px;">
                                    SEU DINHEIRO, SEU CONTROLE.
                                </div>
                            </div>

                            <div style="padding:28px;color:#0b1530;font-size:15px;line-height:1.5;">
                                <p style="margin:0 0 12px;">
                                    Olá, ${escaparHtml(usuario.nome)}.
                                </p>

                                <p style="margin:0 0 20px;color:#5b6785;">
                                    Recebemos uma solicitação para redefinir sua senha.
                                    Use o código abaixo para continuar:
                                </p>

                                <div style="text-align:center;font-size:32px;font-weight:bold;letter-spacing:10px;color:#1f6bff;background:#edf2ff;border-radius:12px;padding:18px 0;">
                                    ${codigo}
                                </div>

                                <p style="margin:20px 0 0;color:#5b6785;">
                                    Este código é válido por <strong style="color:#0b1530;">10 minutos</strong>.
                                </p>
                            </div>

                            <div style="padding:16px 28px;border-top:1px solid #e6ebf5;color:#8792ab;font-size:12px;">
                                Se você não solicitou a redefinição de senha, ignore este e-mail.
                            </div>

                        </div>
                    </div>
                `
            });

            return res.status(200).json({
                sucesso: true,

                mensagem:
                    "Código enviado para o seu e-mail."
            });

        } catch (erro) {
            console.error(
                "Erro ao enviar código:",
                erro
            );

            return res.status(500).json({
                erro:
                    "Erro ao enviar código."
            });
        }
    }
);


// =====================================================
// VERIFICAR CÓDIGO
// =====================================================

app.post(
    "/forgot-password/verify-code",
    async (req, res) => {
        try {
            const {
                email,
                codigo
            } = req.body;

            if (!email || !codigo) {
                return res.status(400).json({
                    erro:
                        "Informe o e-mail e o código."
                });
            }

            const emailNormalizado =
                normalizarEmail(email);

            const resultadoUsuario =
                await pool.query(
                    `
                    SELECT id

                    FROM Users

                    WHERE LOWER(email) = $1
                    `,
                    [
                        emailNormalizado
                    ]
                );

            if (
                resultadoUsuario.rowCount === 0
            ) {
                return res.status(400).json({
                    erro:
                        "Código inválido ou expirado."
                });
            }

            const usuarioId =
                resultadoUsuario.rows[0].id;

            const codigoDigitado =
                String(codigo).trim();

            if (
                !/^\d{6}$/.test(
                    codigoDigitado
                )
            ) {
                return res.status(400).json({
                    erro:
                        "O código deve possuir 6 números."
                });
            }

            const codigoHash =
                crypto
                    .createHash("sha256")
                    .update(codigoDigitado)
                    .digest("hex");

            const resultadoCodigo =
                await pool.query(
                    `
                    SELECT id

                    FROM password_reset_codes

                    WHERE user_id = $1
                    AND codigo_hash = $2
                    AND expires_at > NOW()
                    AND verificado = FALSE

                    ORDER BY created_at DESC

                    LIMIT 1
                    `,
                    [
                        usuarioId,
                        codigoHash
                    ]
                );

            if (
                resultadoCodigo.rowCount === 0
            ) {
                return res.status(400).json({
                    erro:
                        "Código inválido ou expirado."
                });
            }

            const codigoId =
                resultadoCodigo.rows[0].id;

            const resetToken =
                crypto
                    .randomBytes(32)
                    .toString("hex");

            const resetTokenHash =
                crypto
                    .createHash("sha256")
                    .update(resetToken)
                    .digest("hex");

            await pool.query(
                `
                UPDATE password_reset_codes

                SET
                    verificado = TRUE,
                    reset_token_hash = $1,
                    reset_expires_at =
                        NOW() + INTERVAL '10 minutes'

                WHERE id = $2
                `,
                [
                    resetTokenHash,
                    codigoId
                ]
            );

            return res.status(200).json({
                sucesso: true,

                mensagem:
                    "Código verificado com sucesso.",

                resetToken:
                    resetToken
            });

        } catch (erro) {
            console.error(
                "Erro ao verificar código:",
                erro
            );

            return res.status(500).json({
                erro:
                    "Erro ao verificar código."
            });
        }
    }
);


// =====================================================
// REDEFINIR SENHA
// =====================================================

app.post(
    "/forgot-password/reset-password",
    async (req, res) => {
        try {
            const {
                email,
                resetToken,
                novaSenha
            } = req.body;

            if (
                !email ||
                !resetToken ||
                !novaSenha
            ) {
                return res.status(400).json({
                    erro:
                        "Dados incompletos."
                });
            }

            if (!/^\d+$/.test(novaSenha)) {
                return res.status(400).json({
                    erro:
                        "A senha deve conter somente números."
                });
            }

            if (novaSenha.length < 5) {
                return res.status(400).json({
                    erro:
                        "A senha deve conter no mínimo 5 números."
                });
            }

            if (possuiSequenciaNumerica(novaSenha)) {
                return res.status(400).json({
                    erro:
                        "A senha não pode conter sequências numéricas óbvias (ex: 1234, 4321)."
                });
            }

            const emailNormalizado =
                normalizarEmail(email);

            const resultadoUsuario =
                await pool.query(
                    `
                    SELECT id

                    FROM Users

                    WHERE LOWER(email) = $1
                    `,
                    [
                        emailNormalizado
                    ]
                );

            if (
                resultadoUsuario.rowCount === 0
            ) {
                return res.status(400).json({
                    erro:
                        "Solicitação inválida."
                });
            }

            const usuarioId =
                resultadoUsuario.rows[0].id;

            const tokenHash =
                crypto
                    .createHash("sha256")
                    .update(resetToken)
                    .digest("hex");

            const resultadoToken =
                await pool.query(
                    `
                    SELECT id

                    FROM password_reset_codes

                    WHERE user_id = $1
                    AND reset_token_hash = $2
                    AND reset_expires_at > NOW()
                    AND verificado = TRUE

                    ORDER BY created_at DESC

                    LIMIT 1
                    `,
                    [
                        usuarioId,
                        tokenHash
                    ]
                );

            if (
                resultadoToken.rowCount === 0
            ) {
                return res.status(400).json({
                    erro:
                        "Sua autorização expirou. Solicite um novo código."
                });
            }

            const novaSenhaHash =
                await bcrypt.hash(
                    novaSenha,
                    12
                );

            await pool.query(
                `
                UPDATE Users

                SET senha = $1

                WHERE id = $2
                `,
                [
                    novaSenhaHash,
                    usuarioId
                ]
            );

            await pool.query(
                `
                DELETE FROM password_reset_codes

                WHERE user_id = $1
                `,
                [
                    usuarioId
                ]
            );

            return res.status(200).json({
                sucesso: true,

                mensagem:
                    "Senha redefinida com sucesso."
            });

        } catch (erro) {
            console.error(
                "Erro ao redefinir senha:",
                erro
            );

            return res.status(500).json({
                erro:
                    "Erro ao redefinir senha."
            });
        }
    }
);


// =====================================================
// ENTRADAS AUTOMÁTICAS
// =====================================================
//
// Uma regra (ex.: salário todo dia 5) fica em
// "entradas_automaticas". Sempre que o usuário abre o app
// (GET /transactions ou /recurring-incomes), o servidor cria
// em Transac as entradas dos dias programados que já
// chegaram e ainda não foram criadas. Os dias seguem o
// horário de Brasília.

const FUSO_ENTRADAS = "America/Sao_Paulo";
const FREQUENCIAS = ["MENSAL", "SEMANAL"];
const LIMITE_DESCRICAO_ENTRADA = 120;
// Segurança contra laços longos: no máximo ~10 anos de dias
const MAXIMO_DIAS_GERACAO = 3700;

function hojeNoFuso() {
    // en-CA formata como AAAA-MM-DD
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: FUSO_ENTRADAS
    }).format(new Date());
}

function somarDias(dia, quantidade) {
    const data =
        new Date(`${dia}T00:00:00Z`);

    data.setUTCDate(
        data.getUTCDate() + quantidade
    );

    return data.toISOString().slice(0, 10);
}

function diaValido(dia) {
    return (
        typeof dia === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(dia) &&
        Number.isFinite(Date.parse(`${dia}T00:00:00Z`)) &&
        new Date(`${dia}T00:00:00Z`).toISOString().slice(0, 10) === dia
    );
}

// O dia programado cai nesta data? No mensal, meses mais
// curtos usam o último dia (dia 31 -> 30/04, 28/02...).
function caiNoDia(regra, dia) {
    const data =
        new Date(`${dia}T00:00:00Z`);

    if (regra.frequencia === "SEMANAL") {
        return data.getUTCDay() === Number(regra.dia);
    }

    const ultimoDoMes =
        new Date(Date.UTC(
            data.getUTCFullYear(),
            data.getUTCMonth() + 1,
            0
        )).getUTCDate();

    return data.getUTCDate() ===
        Math.min(Number(regra.dia), ultimoDoMes);
}

function proximoDiaProgramado(regra, aPartirDe) {
    let dia = aPartirDe;

    for (let i = 0; i < 62; i++) {
        if (caiNoDia(regra, dia)) {
            return dia;
        }

        dia = somarDias(dia, 1);
    }

    return null;
}

// Primeiro dia que ainda falta verificar para a regra
function inicioPendente(regra) {
    if (!regra.gerado_ate) {
        return regra.data_inicio;
    }

    const seguinte =
        somarDias(regra.gerado_ate, 1);

    return seguinte > regra.data_inicio
        ? seguinte
        : regra.data_inicio;
}

const CAMPOS_ENTRADA_AUTOMATICA = `
    id,
    descricao,
    categoria,
    carteira,
    valor,
    frequencia,
    dia,
    to_char(data_inicio, 'YYYY-MM-DD') AS data_inicio,
    to_char(gerado_ate, 'YYYY-MM-DD') AS gerado_ate,
    ativa,
    created_at
`;

function formatarEntradaAutomatica(regra) {

    return {
        id: regra.id,
        descricao: regra.descricao,
        categoria: regra.categoria,
        carteira: regra.carteira,
        valor: regra.valor,
        frequencia: regra.frequencia,
        dia: Number(regra.dia),
        data_inicio: regra.data_inicio,
        ativa: regra.ativa,
        created_at: regra.created_at,
        // Próximo dia ainda não criado (as rotas geram antes de responder)
        proxima: regra.ativa
            ? proximoDiaProgramado(regra, inicioPendente(regra))
            : null
    };
}

/**
 * Cria em Transac as entradas dos dias programados que já
 * chegaram. Seguro para chamadas simultâneas: as regras
 * ficam travadas na transação e o índice único impede
 * duas entradas da mesma regra no mesmo dia.
 */
async function gerarEntradasAutomaticas(usuarioId) {
    const hoje = hojeNoFuso();
    const cliente = await pool.connect();

    try {
        await cliente.query("BEGIN");

        const regras =
            await cliente.query(
                `
                SELECT ${CAMPOS_ENTRADA_AUTOMATICA}

                FROM entradas_automaticas

                WHERE user_id = $1
                AND ativa = TRUE
                AND data_inicio <= $2::date
                AND (gerado_ate IS NULL OR gerado_ate < $2::date)

                ORDER BY id

                FOR UPDATE
                `,
                [
                    usuarioId,
                    hoje
                ]
            );

        let criadas = 0;

        for (const regra of regras.rows) {
            let dia = inicioPendente(regra);

            for (
                let i = 0;
                i < MAXIMO_DIAS_GERACAO && dia <= hoje;
                i++
            ) {
                if (caiNoDia(regra, dia)) {
                    const resultado =
                        await cliente.query(
                            `
                            INSERT INTO Transac
                            (
                                tipo,
                                valor,
                                categoria,
                                carteira,
                                data,
                                user_id,
                                entrada_automatica_id,
                                ocorrencia
                            )

                            VALUES
                            ('ENTRADA', $1, $2, $3, $4, $5, $6, $7)

                            ON CONFLICT (entrada_automatica_id, ocorrencia)
                                WHERE entrada_automatica_id IS NOT NULL
                                DO NOTHING
                            `,
                            [
                                regra.valor,
                                regra.categoria,
                                regra.carteira,
                                // Meio-dia em Brasília, como as entradas manuais
                                `${dia}T15:00:00.000Z`,
                                usuarioId,
                                regra.id,
                                dia
                            ]
                        );

                    criadas += resultado.rowCount;
                }

                dia = somarDias(dia, 1);
            }

            await cliente.query(
                `
                UPDATE entradas_automaticas

                SET gerado_ate = $1::date

                WHERE id = $2
                `,
                [
                    hoje,
                    regra.id
                ]
            );
        }

        await cliente.query("COMMIT");

        return criadas;

    } catch (erro) {
        await cliente.query("ROLLBACK").catch(() => {});
        throw erro;

    } finally {
        cliente.release();
    }
}

// Gera as entradas sem impedir a resposta se algo falhar
async function gerarEntradasComSeguranca(usuarioId) {
    try {
        await gerarEntradasAutomaticas(usuarioId);
    } catch (erro) {
        console.error(
            "Erro ao gerar entradas automáticas:",
            erro
        );
    }
}

function validarEntradaAutomatica(dados) {
    const descricao =
        textoObrigatorio(
            dados.descricao,
            LIMITE_DESCRICAO_ENTRADA
        );

    if (!descricao) {
        return { erro: "Descrição inválida" };
    }

    const categoria =
        textoObrigatorio(
            dados.categoria,
            LIMITE_CATEGORIA
        );

    if (!categoria) {
        return { erro: "Categoria inválida" };
    }

    const carteira =
        dados.carteira ?? "DINHEIRO";

    if (!CARTEIRAS.includes(carteira)) {
        return { erro: "Saldo inválido" };
    }

    const valor = Number(dados.valor);

    if (
        !Number.isFinite(valor) ||
        valor <= 0 ||
        valor > VALOR_MAXIMO
    ) {
        return { erro: "Valor inválido" };
    }

    if (!FREQUENCIAS.includes(dados.frequencia)) {
        return { erro: "Frequência inválida" };
    }

    const dia = Number(dados.dia);
    const mensal = dados.frequencia === "MENSAL";

    if (
        !Number.isInteger(dia) ||
        dia < (mensal ? 1 : 0) ||
        dia > (mensal ? 31 : 6)
    ) {
        return {
            erro: mensal
                ? "Escolha um dia do mês entre 1 e 31"
                : "Escolha um dia da semana"
        };
    }

    const dataInicio = dados.data_inicio;

    if (
        !diaValido(dataInicio) ||
        dataInicio < "2000-01-01" ||
        dataInicio > somarDias(hojeNoFuso(), 3660)
    ) {
        return { erro: "Data de início inválida" };
    }

    return {
        dados: {
            descricao,
            categoria,
            carteira,
            valor: Math.round(valor * 100) / 100,
            frequencia: dados.frequencia,
            dia,
            dataInicio
        }
    };
}


// =====================================================
// LISTAR ENTRADAS AUTOMÁTICAS
// =====================================================

app.get(
    "/recurring-incomes",
    autenticarUsuario,
    async (req, res) => {
        try {
            await gerarEntradasComSeguranca(req.usuarioId);

            const resultado =
                await pool.query(
                    `
                    SELECT ${CAMPOS_ENTRADA_AUTOMATICA}

                    FROM entradas_automaticas

                    WHERE user_id = $1

                    ORDER BY created_at DESC, id DESC
                    `,
                    [
                        req.usuarioId
                    ]
                );

            return res.status(200).json(
                resultado.rows.map(formatarEntradaAutomatica)
            );

        } catch (erro) {
            console.error(
                "Erro ao buscar entradas automáticas:",
                erro
            );

            return res.status(500).json({
                erro:
                    "Erro ao buscar entradas automáticas"
            });
        }
    }
);


// =====================================================
// CADASTRAR ENTRADA AUTOMÁTICA
// =====================================================

app.post(
    "/recurring-incomes",
    autenticarUsuario,
    async (req, res) => {
        const validacao =
            validarEntradaAutomatica(req.body || {});

        if (validacao.erro) {
            return res.status(400).json({
                erro: validacao.erro
            });
        }

        const {
            descricao,
            categoria,
            carteira,
            valor,
            frequencia,
            dia,
            dataInicio
        } = validacao.dados;

        try {
            const resultado =
                await pool.query(
                    `
                    INSERT INTO entradas_automaticas
                    (
                        user_id,
                        descricao,
                        categoria,
                        carteira,
                        valor,
                        frequencia,
                        dia,
                        data_inicio
                    )

                    VALUES
                    ($1, $2, $3, $4, $5, $6, $7, $8)

                    RETURNING ${CAMPOS_ENTRADA_AUTOMATICA}
                    `,
                    [
                        req.usuarioId,
                        descricao,
                        categoria,
                        carteira,
                        valor,
                        frequencia,
                        dia,
                        dataInicio
                    ]
                );

            // Se o primeiro dia já chegou, a entrada aparece na hora
            await gerarEntradasComSeguranca(req.usuarioId);

            const regra =
                await pool.query(
                    `
                    SELECT ${CAMPOS_ENTRADA_AUTOMATICA}

                    FROM entradas_automaticas

                    WHERE id = $1
                    `,
                    [
                        resultado.rows[0].id
                    ]
                );

            return res.status(201).json({
                mensagem:
                    "Entrada automática cadastrada com sucesso",

                entradaAutomatica:
                    formatarEntradaAutomatica(regra.rows[0])
            });

        } catch (erro) {
            console.error(
                "Erro ao cadastrar entrada automática:",
                erro
            );

            return res.status(500).json({
                erro:
                    "Erro ao cadastrar entrada automática"
            });
        }
    }
);


// =====================================================
// EDITAR ENTRADA AUTOMÁTICA
//
// Vale para as próximas entradas. As que já caíram ficam
// como estão no histórico.
// =====================================================

app.put(
    "/recurring-incomes/:id",
    autenticarUsuario,
    async (req, res) => {
        const id = idValido(req.params.id);

        if (!id) {
            return res.status(400).json({
                erro: "Entrada automática inválida"
            });
        }

        const validacao =
            validarEntradaAutomatica(req.body || {});

        if (validacao.erro) {
            return res.status(400).json({
                erro: validacao.erro
            });
        }

        const {
            descricao,
            categoria,
            carteira,
            valor,
            frequencia,
            dia,
            dataInicio
        } = validacao.dados;

        try {
            const resultado =
                await pool.query(
                    `
                    UPDATE entradas_automaticas

                    SET
                        descricao = $1,
                        categoria = $2,
                        carteira = $3,
                        valor = $4,
                        frequencia = $5,
                        dia = $6,
                        data_inicio = $7

                    WHERE id = $8
                    AND user_id = $9

                    RETURNING id
                    `,
                    [
                        descricao,
                        categoria,
                        carteira,
                        valor,
                        frequencia,
                        dia,
                        dataInicio,
                        id,
                        req.usuarioId
                    ]
                );

            if (resultado.rowCount === 0) {
                return res.status(404).json({
                    erro: "Entrada automática não encontrada"
                });
            }

            // Se a regra nova já vale para hoje, a entrada aparece na hora
            await gerarEntradasComSeguranca(req.usuarioId);

            const regra =
                await pool.query(
                    `
                    SELECT ${CAMPOS_ENTRADA_AUTOMATICA}

                    FROM entradas_automaticas

                    WHERE id = $1
                    `,
                    [
                        id
                    ]
                );

            return res.status(200).json({
                mensagem:
                    "Entrada automática atualizada",

                entradaAutomatica:
                    formatarEntradaAutomatica(regra.rows[0])
            });

        } catch (erro) {
            console.error(
                "Erro ao editar entrada automática:",
                erro
            );

            return res.status(500).json({
                erro:
                    "Erro ao editar entrada automática"
            });
        }
    }
);


// =====================================================
// PAUSAR / RETOMAR ENTRADA AUTOMÁTICA
//
// Ao retomar, os dias em que ela ficou pausada não são
// criados: ela volta a valer a partir de hoje.
// =====================================================

app.patch(
    "/recurring-incomes/:id",
    autenticarUsuario,
    async (req, res) => {
        const id = idValido(req.params.id);
        const ativa = (req.body || {}).ativa;

        if (!id || typeof ativa !== "boolean") {
            return res.status(400).json({
                erro: "Dados inválidos"
            });
        }

        try {
            const ontem =
                somarDias(hojeNoFuso(), -1);

            const resultado =
                await pool.query(
                    `
                    UPDATE entradas_automaticas

                    SET
                        ativa = $1,
                        gerado_ate = CASE
                            WHEN $1 AND NOT ativa
                            THEN GREATEST(COALESCE(gerado_ate, $4::date), $4::date)
                            ELSE gerado_ate
                        END

                    WHERE id = $2
                    AND user_id = $3

                    RETURNING ${CAMPOS_ENTRADA_AUTOMATICA}
                    `,
                    [
                        ativa,
                        id,
                        req.usuarioId,
                        ontem
                    ]
                );

            if (resultado.rowCount === 0) {
                return res.status(404).json({
                    erro: "Entrada automática não encontrada"
                });
            }

            await gerarEntradasComSeguranca(req.usuarioId);

            const regra =
                await pool.query(
                    `
                    SELECT ${CAMPOS_ENTRADA_AUTOMATICA}

                    FROM entradas_automaticas

                    WHERE id = $1
                    `,
                    [
                        id
                    ]
                );

            return res.status(200).json({
                mensagem: ativa
                    ? "Entrada automática retomada"
                    : "Entrada automática pausada",

                entradaAutomatica:
                    formatarEntradaAutomatica(regra.rows[0])
            });

        } catch (erro) {
            console.error(
                "Erro ao atualizar entrada automática:",
                erro
            );

            return res.status(500).json({
                erro:
                    "Erro ao atualizar entrada automática"
            });
        }
    }
);


// =====================================================
// EXCLUIR ENTRADA AUTOMÁTICA
//
// As entradas que já caíram continuam no histórico.
// =====================================================

app.delete(
    "/recurring-incomes/:id",
    autenticarUsuario,
    async (req, res) => {
        const id = idValido(req.params.id);

        if (!id) {
            return res.status(400).json({
                erro: "Entrada automática inválida"
            });
        }

        try {
            const resultado =
                await pool.query(
                    `
                    DELETE FROM entradas_automaticas

                    WHERE id = $1
                    AND user_id = $2

                    RETURNING id
                    `,
                    [
                        id,
                        req.usuarioId
                    ]
                );

            if (resultado.rowCount === 0) {
                return res.status(404).json({
                    erro: "Entrada automática não encontrada"
                });
            }

            return res.status(200).json({
                mensagem:
                    "Entrada automática excluída"
            });

        } catch (erro) {
            console.error(
                "Erro ao excluir entrada automática:",
                erro
            );

            return res.status(500).json({
                erro:
                    "Erro ao excluir entrada automática"
            });
        }
    }
);


// =====================================================
// HEALTH CHECK
// =====================================================
//
// Faz uma consulta leve ao banco e responde só o status, sem
// nenhum dado. É chamada periodicamente pelo workflow
// .github/workflows/manter-banco-ativo.yml para que o projeto
// do Supabase (plano gratuito) não seja pausado por inatividade.

app.get("/health", async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
        await pool.query(
            `
            SELECT 1

            FROM Users

            LIMIT 1
            `
        );

        return res.json({
            status: "ok"
        });

    } catch (erro) {
        console.error(
            "Erro no health check:",
            erro
        );

        return res.status(503).json({
            status: "erro"
        });
    }
});


// =====================================================
// SPA FALLBACK (React Router)
// =====================================================
//
// Qualquer rota GET que não seja um arquivo estático nem uma
// das rotas de API acima serve o index.html do build do React,
// que assume o roteamento no cliente (inclusive "/").
//
// Só "/me", "/transactions", "/installments", "/lists", "/list-items",
// "/notes" e "/health" precisam ficar de fora: são as únicas rotas de API que
// respondem a GET. As demais (/users, /login, /logout, /forgot-password/*) só
// existem como POST, então um GET nesses mesmos caminhos é sempre
// navegação de página.
//
// As telas do front usam caminhos em português (/listas, /anotacoes,
// /saidas), então não colidem com as rotas de API acima.

app.get(
    /^(?!\/(me|transactions|installments|recurring-incomes|lists|list-items|notes|health)(\/|$)).*/,
    servirFrontend
);


// =====================================================
// PORTA
// =====================================================

const PORT =
    process.env.PORT || 3000;


// =====================================================
// INICIA LOCALMENTE
// =====================================================

if (require.main === module) {
    app.listen(
        PORT,
        "0.0.0.0",
        () => {
            console.log(
                `Servidor rodando na porta ${PORT}`
            );
        }
    );
}


// =====================================================
// EXPORTA PARA VERCEL
// =====================================================

module.exports = app;
