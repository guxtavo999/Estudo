-- Esquema do banco. Deve rodar igual no MySQL 8 e no SQLite.
-- Regras: ids VARCHAR(36); datas em BIGINT (ms epoch); sem ENUM; sem AUTO_INCREMENT (exceto contador não usa).
-- Cada comando termina em ";" no fim da linha (aplicarSchema divide por ";").
-- Sem ENGINE/CHARSET aqui: o charset utf8mb4 é definido na conexão (Db::conectar).

-- Tabelas de conteúdo (sincronizadas): id, rev, criado_em, atualizado_em, apagado_em.

CREATE TABLE materias (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL,
    nome VARCHAR(120) NOT NULL,
    cor VARCHAR(9) NOT NULL,
    ordem INT NOT NULL DEFAULT 0,
    icone VARCHAR(40) NULL
);

CREATE TABLE assuntos (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL,
    materia_id VARCHAR(36) NOT NULL,
    titulo VARCHAR(200) NOT NULL,
    etiquetas TEXT NOT NULL,
    ordem INT NOT NULL DEFAULT 0
);

CREATE TABLE notas (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL,
    assunto_id VARCHAR(36) NOT NULL,
    texto TEXT NOT NULL,
    ordem INT NOT NULL DEFAULT 0
);

CREATE TABLE prints (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL,
    assunto_id VARCHAR(36) NOT NULL,
    arquivo VARCHAR(255) NOT NULL,
    largura INT,
    altura INT,
    ordem INT NOT NULL DEFAULT 0,
    texto_extraido TEXT NULL,
    transcricao VARCHAR(12) NOT NULL DEFAULT 'pendente',
    tentativas INT NOT NULL DEFAULT 0
);

-- PDFs anexados a um assunto (envio direto pela rota de anexos; a sincronização só lista e apaga).
CREATE TABLE anexos (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL,
    assunto_id VARCHAR(36) NOT NULL,
    arquivo VARCHAR(255) NOT NULL,
    arquivo_nome VARCHAR(255) NOT NULL,
    arquivo_bytes INT NOT NULL
);

CREATE TABLE bau_itens (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL,
    tipo VARCHAR(8) NOT NULL,
    url TEXT,
    titulo VARCHAR(300),
    autor VARCHAR(200),
    imagem TEXT,
    duracao_s INT NULL,
    estado VARCHAR(12) NULL,
    pagina INT NULL,
    materia_id VARCHAR(36) NULL,
    nota TEXT,
    categoria_id VARCHAR(36) NULL,
    arquivo VARCHAR(255) NULL,
    arquivo_nome VARCHAR(255) NULL,
    arquivo_mime VARCHAR(100) NULL,
    arquivo_bytes INT NULL
);

-- Categorias próprias do Baú (pastas do usuário). Apagar uma categoria não apaga itens.
CREATE TABLE bau_categorias (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL,
    nome VARCHAR(60) NOT NULL,
    ordem INT NOT NULL DEFAULT 0
);

CREATE TABLE cards (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL,
    assunto_id VARCHAR(36) NULL,
    materia_id VARCHAR(36) NULL,
    tipo VARCHAR(10) NOT NULL,
    conteudo TEXT NOT NULL,
    origem TEXT,
    proxima_em BIGINT,
    intervalo_dias INT NOT NULL DEFAULT 0,
    repeticoes INT NOT NULL DEFAULT 0
);

-- id = dia no formato AAAA-MM-DD
CREATE TABLE atividade (
    id VARCHAR(36) PRIMARY KEY,
    rev BIGINT NOT NULL,
    criado_em BIGINT,
    atualizado_em BIGINT,
    apagado_em BIGINT NULL
);

-- Tabelas não sincronizadas (servidor apenas).

CREATE TABLE contador (
    id INT PRIMARY KEY,
    valor BIGINT NOT NULL
);

CREATE TABLE usuario (
    id INT PRIMARY KEY,
    senha_hash VARCHAR(255) NOT NULL,
    criado_em BIGINT
);

CREATE TABLE sessoes (
    token_hash VARCHAR(64) PRIMARY KEY,
    criado_em BIGINT,
    visto_em BIGINT
);

CREATE TABLE tentativas_login (
    id VARCHAR(36) PRIMARY KEY,
    ip VARCHAR(45) NOT NULL,
    em BIGINT NOT NULL
);

-- esgotado = 1: o limite diário da IA foi atingido neste dia (não chamar a IA até o dia seguinte).
CREATE TABLE uso_ia (
    dia VARCHAR(10) PRIMARY KEY,
    pedidos INT NOT NULL DEFAULT 0,
    esgotado INT NOT NULL DEFAULT 0
);

-- Tokens gastos por minuto (minuto = epoch em minutos inteiros), para o orçamento IA_TOKENS_MIN.
CREATE TABLE uso_ia_minuto (
    minuto BIGINT PRIMARY KEY,
    tokens INT NOT NULL DEFAULT 0
);

-- Seed: matérias padrão (rev 1..3). Ao semear o contador, o instalador (Instalador::semearContador)
-- usa o maior rev já gravado, com mínimo 3. O valor 3 abaixo só vale para o SQLite novo (Db::conectar).

INSERT INTO contador (id, valor) VALUES (1, 3);

INSERT INTO materias (id, rev, criado_em, atualizado_em, apagado_em, nome, cor, ordem)
VALUES ('5f1c0000-0000-4000-8000-000000000001', 1, 0, 0, NULL, 'Programação', '#4fd1c5', 0);

INSERT INTO materias (id, rev, criado_em, atualizado_em, apagado_em, nome, cor, ordem)
VALUES ('5f1c0000-0000-4000-8000-000000000002', 2, 0, 0, NULL, 'Prospecção', '#f5a524', 1);

INSERT INTO materias (id, rev, criado_em, atualizado_em, apagado_em, nome, cor, ordem)
VALUES ('5f1c0000-0000-4000-8000-000000000003', 3, 0, 0, NULL, 'Inglês', '#ff6b8b', 2);
