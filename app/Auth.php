<?php
declare(strict_types=1);

require_once __DIR__ . '/Db.php';

// Erro cuja mensagem pode ser mostrada ao usuário.
final class AuthErro extends RuntimeException
{
    public function __construct(string $mensagem, public string $codigo = 'erro_auth', public int $status = 400)
    {
        parent::__construct($mensagem);
    }
}

// Senha única do app, sessões por token e limite de tentativas por IP.
// Token: 32 bytes aleatórios em hex; no banco só o sha256 do token.
final class Auth
{
    public const SENHA_MINIMA = 8;
    public const MAX_TENTATIVAS = 5;
    // Teto somado de todos os IPs na janela: quem troca de IP a cada tentativa (muitos IPv6, botnet)
    // não ganha tentativas ilimitadas. Custo: num ataque assim, logins novos esperam a janela;
    // aparelhos já logados continuam (sessão de 1 ano).
    public const MAX_TENTATIVAS_GLOBAL = 30;
    public const JANELA_TENTATIVAS_MS = 15 * 60 * 1000;
    public const VALIDADE_SESSAO_MS = 365 * 24 * 60 * 60 * 1000;

    private PDO $pdo;

    // $relogio é injetável só para teste (janela de tempo determinística); em produção usa Db::agoraMs().
    public function __construct(private Db $db, private ?Closure $relogio = null)
    {
        $this->pdo = $db->pdo();
    }

    private function agora(): int
    {
        return $this->relogio !== null ? ($this->relogio)() : $this->db->agoraMs();
    }

    public function temSenha(): bool
    {
        return (bool) $this->pdo->query('SELECT COUNT(*) FROM usuario')->fetchColumn();
    }

    // Só funciona enquanto não há senha. Devolve o token da sessão aberta.
    public function definirSenha(string $senha): string
    {
        if ($this->temSenha()) {
            throw new AuthErro('A senha já foi definida.', 'senha_definida', 409);
        }
        if (strlen($senha) < self::SENHA_MINIMA) {
            throw new AuthErro('A senha precisa ter pelo menos ' . self::SENHA_MINIMA . ' caracteres.', 'senha_curta', 400);
        }
        $agora = $this->agora();
        $hash = password_hash($senha, PASSWORD_DEFAULT);
        $st = $this->pdo->prepare('INSERT INTO usuario (id, senha_hash, criado_em) VALUES (1, ?, ?)');
        $st->execute([$hash, $agora]);
        return $this->abrirSessao();
    }

    // Ordem importa: a tentativa é registrada ANTES de contar e de verificar a senha, então
    // tentativas concorrentes em voo já contam no limite. Sucesso remove a tentativa registrada.
    public function entrar(string $senha, string $ip): string
    {
        $st = $this->pdo->query('SELECT senha_hash FROM usuario WHERE id = 1');
        $hash = $st->fetchColumn();
        if ($hash === false) {
            throw new AuthErro('Ainda não há senha definida.', 'sem_senha', 409);
        }

        $agora = $this->agora();
        $ip = self::chaveIp($ip);
        $idTentativa = bin2hex(random_bytes(16));
        $ins = $this->pdo->prepare('INSERT INTO tentativas_login (id, ip, em) VALUES (?, ?, ?)');
        $ins->execute([$idTentativa, $ip, $agora]);
        // Tentativas fora da janela não servem mais: apagar mantém a tabela pequena.
        $velhas = $this->pdo->prepare('DELETE FROM tentativas_login WHERE em <= ?');
        $velhas->execute([$agora - self::JANELA_TENTATIVAS_MS]);
        // Conta a própria tentativa: a 6a (com 5 já registradas na janela) é recusada sem verificar a senha.
        if ($this->tentativasRecentes($ip, $agora) > self::MAX_TENTATIVAS
            || $this->tentativasRecentes(null, $agora) > self::MAX_TENTATIVAS_GLOBAL) {
            // Recusada sem testar a senha: não conta. Assim insistir não estende o bloqueio,
            // que termina 15 min depois da última falha real.
            $del = $this->pdo->prepare('DELETE FROM tentativas_login WHERE id = ?');
            $del->execute([$idTentativa]);
            throw new AuthErro('Muitas tentativas. Espere 15 minutos.', 'limite_tentativas', 429);
        }
        if (!password_verify($senha, (string) $hash)) {
            throw new AuthErro('Senha incorreta.', 'senha_incorreta', 401);
        }
        // Apaga só a própria tentativa, pelo id; tentativas concorrentes do mesmo IP continuam contando.
        $del = $this->pdo->prepare('DELETE FROM tentativas_login WHERE id = ?');
        $del->execute([$idTentativa]);
        return $this->abrirSessao();
    }

    public function validar(?string $token): bool
    {
        if ($token === null || $token === '') {
            return false;
        }
        $agora = $this->agora();
        $st = $this->pdo->prepare('SELECT criado_em FROM sessoes WHERE token_hash = ?');
        $st->execute([hash('sha256', $token)]);
        $criadoEm = $st->fetchColumn();
        if ($criadoEm === false || (int) $criadoEm + self::VALIDADE_SESSAO_MS < $agora) {
            return false;
        }
        $up = $this->pdo->prepare('UPDATE sessoes SET visto_em = ? WHERE token_hash = ?');
        $up->execute([$agora, hash('sha256', $token)]);
        return true;
    }

    public function sair(string $token): void
    {
        $st = $this->pdo->prepare('DELETE FROM sessoes WHERE token_hash = ?');
        $st->execute([hash('sha256', $token)]);
    }

    public function sairDeTodos(): void
    {
        $this->pdo->exec('DELETE FROM sessoes');
    }

    private function abrirSessao(): string
    {
        $token = bin2hex(random_bytes(32));
        $agora = $this->agora();
        $st = $this->pdo->prepare('INSERT INTO sessoes (token_hash, criado_em, visto_em) VALUES (?, ?, ?)');
        $st->execute([hash('sha256', $token), $agora, $agora]);
        return $token;
    }

    // Chave do limite por IP: IPv4 como está; IPv6 pelo prefixo /64 (um único cliente costuma ter o /64 inteiro).
    public static function chaveIp(string $ip): string
    {
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) === false) {
            return $ip;
        }
        $bin = (string) inet_pton($ip);
        // IPv4 mapeado (::ffff:a.b.c.d), comum em servidores dual-stack: é o próprio IPv4.
        if (substr($bin, 0, 12) === str_repeat("\0", 10) . "\xff\xff") {
            return (string) inet_ntop(substr($bin, 12));
        }
        $prefixo = substr($bin, 0, 8) . str_repeat("\0", 8);
        return inet_ntop($prefixo) . '/64';
    }

    // Tentativas na janela de um IP (chave de chaveIp) ou, com null, de todos os IPs.
    private function tentativasRecentes(?string $ip, int $agora): int
    {
        $desde = $agora - self::JANELA_TENTATIVAS_MS;
        if ($ip === null) {
            $st = $this->pdo->prepare('SELECT COUNT(*) FROM tentativas_login WHERE em > ?');
            $st->execute([$desde]);
        } else {
            $st = $this->pdo->prepare('SELECT COUNT(*) FROM tentativas_login WHERE ip = ? AND em > ?');
            $st->execute([$ip, $desde]);
        }
        return (int) $st->fetchColumn();
    }
}
