<?php
declare(strict_types=1);

require_once __DIR__ . '/Auth.php';

// Erro HTTP com status e código; a mensagem é para o usuário.
final class HttpErro extends RuntimeException
{
    public function __construct(string $mensagem, public string $codigo, public int $status)
    {
        parent::__construct($mensagem);
    }
}

// Métodos que não são GET precisam do cabeçalho X-Estudos: 1 (proteção contra CSRF sem token).
function exigirCabecalho(string $metodo, ?string $xEstudos): void
{
    if ($metodo !== 'GET' && $xEstudos !== '1') {
        throw new HttpErro('Requisição recusada.', 'cabecalho_ausente', 403);
    }
}

// Criar a senha é aberto a quem chegar primeiro. Com SETUP_TOKEN no config.php, só quem sabe o código cria.
// Sem SETUP_TOKEN, nada muda (instalações antigas continuam funcionando).
function exigirTokenDeInstalacao(string $esperado, mixed $recebido): void
{
    if ($esperado === '') {
        return;
    }
    if (!is_string($recebido) || !hash_equals($esperado, $recebido)) {
        throw new HttpErro('Informe o código de instalação (SETUP_TOKEN do config.php).', 'token_instalacao', 403);
    }
}

// HTTPS direto ou atrás de proxy (a hospedagem pode terminar o TLS e não preencher HTTPS).
// Só decide a flag Secure do cookie: um X-Forwarded-Proto falso não dá acesso a nada.
function requisicaoHttps(array $server): bool
{
    if (!empty($server['HTTPS']) && $server['HTTPS'] !== 'off') {
        return true;
    }
    return strtolower((string) ($server['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
}

function exigirSessao(Auth $auth, ?string $token): void
{
    if (!$auth->validar($token)) {
        throw new HttpErro('Faça login para continuar.', 'sem_sessao', 401);
    }
}

// Separa "/<base>/api/<rota>" em base da pasta do app (sem barra final, '' na raiz) e rota.
// Devolve null se o caminho não tem "/api/".
function separarCaminhoApi(string $caminho): ?array
{
    $posicao = strpos($caminho, '/api/');
    if ($posicao === false) {
        return null;
    }
    return [
        'base' => substr($caminho, 0, $posicao),
        'rota' => substr($caminho, $posicao + strlen('/api/')),
    ];
}

// Tabela de rotas: [método, padrão regex (sem barras nas pontas), handler, exigeSessao].
final class Roteador
{
    private array $rotas = [];

    public function rota(string $metodo, string $padrao, callable $handler, bool $sessao): void
    {
        $this->rotas[] = [$metodo, '#^' . $padrao . '$#', $handler, $sessao];
    }

    // Devolve ['handler', 'sessao', 'params'] ou null se nenhuma rota casa com método e caminho.
    public function resolver(string $metodo, string $caminho): ?array
    {
        foreach ($this->rotas as [$m, $regex, $handler, $sessao]) {
            if ($m !== $metodo || !preg_match($regex, $caminho, $casou)) {
                continue;
            }
            $params = array_filter($casou, 'is_string', ARRAY_FILTER_USE_KEY);
            return ['handler' => $handler, 'sessao' => $sessao, 'params' => $params];
        }
        return null;
    }
}
