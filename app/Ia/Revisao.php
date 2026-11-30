<?php
declare(strict_types=1);

namespace Ia;

require_once __DIR__ . '/Cliente.php';
require_once __DIR__ . '/../Db.php';
require_once __DIR__ . '/../Ids.php';
require_once __DIR__ . '/../Roteador.php'; // HttpErro
require_once __DIR__ . '/../Texto.php';
require_once __DIR__ . '/Orcamento.php';

// Geração de cards de revisão com IA. Usa só texto já transcrito (nunca imagens).
// Erros de negócio e da IA saem como HttpErro (status e mensagem para o usuário).
final class Revisao
{
    // Instruções fixas do pedido. Entram inteiras no prompt, fora do orçamento de conteúdo.
    public const INSTRUCOES = "Você cria cards de revisão para um estudante a partir das anotações dele.\n"
        . "Responda só com JSON neste formato: {\"cards\":[{\"tipo\":\"flashcard\",\"frente\":\"\",\"verso\":\"\"},"
        . "{\"tipo\":\"questao\",\"enunciado\":\"\",\"alternativas\":[\"\",\"\",\"\",\"\"],\"correta\":0,\"explicacao\":\"\"}]}\n"
        . "Use português. Faça cerca de 70% flashcards e 30% questões de múltipla escolha com exatamente 4 alternativas; "
        . "correta é o índice (0 a 3) da alternativa certa. Se o assunto for da matéria Inglês e o conteúdo for vocabulário, "
        . "escreva a frente em inglês e o verso em português. Não repita os itens listados em \"Não repita\". "
        . "Use só o conteúdo fornecido.\n\n";

    private const ORCAMENTO_BYTES = 18000;
    private const MAX_TOKENS = 1500;
    private const TIMEOUT_S = 25;
    private const NAO_REPETIR = 40;
    private const MINIMO_TRECHO = 200;

    private Orcamento $orcamento;

    public function __construct(private \Db $db, private IaCliente $ia, int $limiteTokensMin = 6000, ?callable $relogio = null)
    {
        $this->orcamento = new Orcamento($db, $limiteTokensMin, $relogio);
    }

    // Gera até $quantidade cards do assunto. Devolve as linhas gravadas e as prints ainda sendo lidas.
    public function gerar(string $assuntoId, int $quantidade = 8): array
    {
        $material = $this->material($assuntoId);
        if ($material['notas'] === [] && $material['prints'] === []) {
            throw new \HttpErro(
                'Este assunto ainda não tem notas nem prints lidas. Escreva uma nota ou espere a leitura das prints.',
                'sem_conteudo',
                400,
            );
        }
        $montado = $this->montar($material, $quantidade);
        // Estimativa: ~4 caracteres por token do prompt, mais a saída máxima. Mesmo orçamento do minuto da transcrição.
        $estimativa = (int) ceil(strlen($montado['prompt']) / 4) + self::MAX_TOKENS;
        try {
            if (!$this->orcamento->podeGastar($estimativa)) {
                throw new IaLimite(false);
            }
            $texto = $this->ia->conversar([['role' => 'user', 'content' => $montado['prompt']]], [], true, self::MAX_TOKENS, self::TIMEOUT_S);
            $this->orcamento->registrar($estimativa);
        } catch (IaLimite $e) {
            if ($e->diario) {
                throw new \HttpErro('A IA atingiu o limite de hoje. Tente amanhã ou gere menos cards.', 'ia_limite_dia', 429);
            }
            throw new \HttpErro('A IA está ocupada. Tente de novo em um minuto.', 'ia_ocupada', 429);
        } catch (IaErro) {
            $this->orcamento->registrar($estimativa);
            throw new \HttpErro('A IA não respondeu. Tente de novo.', 'ia_indisponivel', 502);
        }

        $validos = self::validar($texto, $material['frentesTodas']);
        if ($validos === []) {
            throw new \HttpErro('A IA não devolveu cards válidos. Tente de novo.', 'ia_invalida', 502);
        }
        $validos = array_slice($validos, 0, $quantidade);
        $cards = $this->gravar($material['assunto'], $validos, $montado['usadasNotas'], $montado['usadasPrints']);
        return ['cards' => $cards, 'printsPendentes' => $material['pendentes']];
    }

    // Ponto de entrada da rota POST revisao/gerar: confere a configuração da IA e o id, depois gera.
    public static function pelaRota(array $config, \Db $db, mixed $assuntoId): array
    {
        $ia = Fabrica::roteador($config, $db);
        if ($ia === null) {
            throw new \HttpErro('A IA ainda não foi configurada.', 'ia_sem_config', 503);
        }
        if (!is_string($assuntoId) || !\Ids::valido($assuntoId)) {
            throw new \HttpErro('Assunto inválido.', 'assunto_invalido', 400);
        }
        return (new self($db, $ia, (int) ($config['IA_TOKENS_MIN'] ?? 6000)))->gerar($assuntoId);
    }

    // Prompt completo (instruções + conteúdo) de um assunto, com a quantidade padrão.
    public function montarPrompt(string $assuntoId): string
    {
        return $this->montar($this->material($assuntoId), 8)['prompt'];
    }

    // Itens válidos de uma resposta da IA. Descarta o que não tem os campos, questões fora do formato
    // e frentes repetidas (entre si ou com $frentesExistentes), comparando por \Texto::normalizar.
    public static function validar(string $json, array $frentesExistentes = []): array
    {
        $json = (string) preg_replace('#<think>.*?</think>#s', '', $json);
        $inicio = strpos($json, '{');
        $fim = strrpos($json, '}');
        if ($inicio === false || $fim === false || $fim < $inicio) {
            return [];
        }
        $dados = json_decode(substr($json, $inicio, $fim - $inicio + 1), true);
        if (!is_array($dados) || !is_array($dados['cards'] ?? null)) {
            return [];
        }

        $vistos = array_flip(array_map(fn($f) => \Texto::normalizar((string) $f), $frentesExistentes));
        $validos = [];
        foreach ($dados['cards'] as $bruto) {
            $item = is_array($bruto) ? self::validarItem($bruto) : null;
            if ($item === null) {
                continue;
            }
            $chave = \Texto::normalizar($item['tipo'] === 'flashcard' ? $item['frente'] : $item['enunciado']);
            if (isset($vistos[$chave])) {
                continue;
            }
            $vistos[$chave] = true;
            $validos[] = $item;
        }
        return $validos;
    }

    private static function validarItem(array $bruto): ?array
    {
        $texto = fn($valor): ?string => is_string($valor) && trim($valor) !== '' ? trim($valor) : null;
        if (($bruto['tipo'] ?? null) === 'flashcard') {
            $frente = $texto($bruto['frente'] ?? null);
            $verso = $texto($bruto['verso'] ?? null);
            return $frente === null || $verso === null ? null : ['tipo' => 'flashcard', 'frente' => $frente, 'verso' => $verso];
        }
        if (($bruto['tipo'] ?? null) !== 'questao') {
            return null;
        }
        $enunciado = $texto($bruto['enunciado'] ?? null);
        $alternativas = $bruto['alternativas'] ?? null;
        $correta = $bruto['correta'] ?? null;
        if ($enunciado === null || !is_array($alternativas) || count($alternativas) !== 4) {
            return null;
        }
        $limpas = array_map($texto, $alternativas);
        if (in_array(null, $limpas, true)) {
            return null;
        }
        if (is_string($correta) && ctype_digit($correta)) {
            $correta = (int) $correta;
        }
        if (!is_int($correta) || $correta < 0 || $correta > 3 || !is_string($bruto['explicacao'] ?? null)) {
            return null;
        }
        return [
            'tipo' => 'questao',
            'enunciado' => $enunciado,
            'alternativas' => array_values($limpas),
            'correta' => $correta,
            'explicacao' => trim($bruto['explicacao']),
        ];
    }

    // Dados do assunto e do que entra no prompt. Lança 404 se o assunto não existe ou foi apagado.
    private function material(string $assuntoId): array
    {
        $pdo = $this->db->pdo();
        $st = $pdo->prepare('SELECT a.*, m.nome AS materia_nome FROM assuntos a
            LEFT JOIN materias m ON m.id = a.materia_id AND m.apagado_em IS NULL
            WHERE a.id = ? AND a.apagado_em IS NULL');
        $st->execute([$assuntoId]);
        $assunto = $st->fetch();
        if ($assunto === false) {
            throw new \HttpErro('Assunto não encontrado.', 'assunto_nao_encontrado', 404);
        }

        $st = $pdo->prepare('SELECT texto FROM notas WHERE assunto_id = ? AND apagado_em IS NULL ORDER BY criado_em DESC, id DESC');
        $st->execute([$assuntoId]);
        $notas = array_values(array_filter(
            array_map(fn($n) => trim((string) $n['texto']), $st->fetchAll()),
            fn($t) => $t !== '',
        ));

        $st = $pdo->prepare("SELECT texto_extraido FROM prints WHERE assunto_id = ? AND apagado_em IS NULL AND transcricao = 'feita' ORDER BY criado_em DESC, id DESC");
        $st->execute([$assuntoId]);
        $prints = array_values(array_filter(
            array_map(fn($p) => trim((string) $p['texto_extraido']), $st->fetchAll()),
            fn($t) => $t !== '',
        ));

        $st = $pdo->prepare("SELECT COUNT(*) FROM prints WHERE assunto_id = ? AND apagado_em IS NULL AND transcricao = 'pendente'");
        $st->execute([$assuntoId]);
        $pendentes = (int) $st->fetchColumn();

        $st = $pdo->prepare('SELECT tipo, conteudo FROM cards WHERE assunto_id = ? AND apagado_em IS NULL ORDER BY criado_em DESC, id DESC');
        $st->execute([$assuntoId]);
        $cards = $st->fetchAll();
        $frentes = array_map(fn($c) => self::frenteDe($c['tipo'], $c['conteudo']), $cards);

        return [
            'assunto' => $assunto,
            'notas' => $notas,
            'prints' => $prints,
            'pendentes' => $pendentes,
            'frentes' => array_slice($frentes, 0, self::NAO_REPETIR),
            'frentesTodas' => $frentes,
        ];
    }

    // Monta o prompt dentro do orçamento: título, notas mais recentes, prints lidas e, por último, "não repita".
    // Quando um trecho não cabe, entra cortado (se sobrar espaço suficiente) e a seção para.
    private function montar(array $material, int $quantidade): array
    {
        $assunto = $material['assunto'];
        $restante = self::ORCAMENTO_BYTES;
        $partes = [];
        $adicionar = function (string $trecho) use (&$partes, &$restante): bool {
            $n = strlen($trecho);
            if ($n <= $restante) {
                $partes[] = $trecho;
                $restante -= $n;
                return true;
            }
            if ($restante >= self::MINIMO_TRECHO) {
                $partes[] = mb_strcut($trecho, 0, $restante, 'UTF-8');
                $restante = 0;
            }
            return false;
        };

        $materia = $assunto['materia_nome'] ?? '';
        $adicionar("Assunto: {$assunto['titulo']} (matéria: $materia). Gere até $quantidade cards.\n\n");

        $usadasNotas = 0;
        foreach ($material['notas'] as $texto) {
            if (!$adicionar("Anotação:\n$texto\n\n")) {
                break;
            }
            $usadasNotas++;
        }

        $usadasPrints = 0;
        foreach ($material['prints'] as $texto) {
            if (!$adicionar("Texto de print:\n$texto\n\n")) {
                break;
            }
            $usadasPrints++;
        }

        if ($material['frentes'] !== []) {
            $adicionar("Não repita estes itens:\n- " . implode("\n- ", $material['frentes']) . "\n");
        }

        return [
            'prompt' => self::INSTRUCOES . implode('', $partes),
            'usadasNotas' => $usadasNotas,
            'usadasPrints' => $usadasPrints,
        ];
    }

    private static function frenteDe(string $tipo, string $conteudo): string
    {
        $dados = json_decode($conteudo, true);
        if (!is_array($dados)) {
            return '';
        }
        return (string) ($tipo === 'flashcard' ? ($dados['frente'] ?? '') : ($dados['enunciado'] ?? ''));
    }

    // Grava os cards em uma transação. Cada um recebe a próxima rev e agendamento inicial (agora, intervalo 0).
    private function gravar(array $assunto, array $itens, int $notas, int $prints): array
    {
        $agora = $this->db->agoraMs();
        $pdo = $this->db->pdo();
        $saida = [];
        $this->db->transacao(function () use ($assunto, $itens, $notas, $prints, $agora, $pdo, &$saida) {
            $origem = json_encode(['notas' => $notas, 'prints' => $prints], JSON_UNESCAPED_UNICODE);
            // Relê as frentes do assunto dentro da transação: um pedido paralelo pode ter gravado cards depois da leitura inicial.
            $st = $pdo->prepare('SELECT tipo, conteudo FROM cards WHERE assunto_id = ? AND apagado_em IS NULL');
            $st->execute([$assunto['id']]);
            $vistos = [];
            foreach ($st->fetchAll() as $c) {
                $vistos[\Texto::normalizar(self::frenteDe($c['tipo'], $c['conteudo']))] = true;
            }
            foreach ($itens as $item) {
                $chave = \Texto::normalizar($item['tipo'] === 'flashcard' ? $item['frente'] : $item['enunciado']);
                if (isset($vistos[$chave])) {
                    continue;
                }
                $vistos[$chave] = true;
                $id = self::uuid();
                $conteudo = $item['tipo'] === 'flashcard'
                    ? ['frente' => $item['frente'], 'verso' => $item['verso']]
                    : ['enunciado' => $item['enunciado'], 'alternativas' => $item['alternativas'], 'correta' => $item['correta'], 'explicacao' => $item['explicacao']];
                $conteudoJson = json_encode($conteudo, JSON_UNESCAPED_UNICODE);
                $rev = $this->db->proximoRev();
                $pdo->prepare('INSERT INTO cards (id, rev, criado_em, atualizado_em, assunto_id, materia_id, tipo, conteudo, origem, proxima_em, intervalo_dias, repeticoes)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)')
                    ->execute([$id, $rev, $agora, $agora, $assunto['id'], $assunto['materia_id'], $item['tipo'], $conteudoJson, $origem, $agora]);
                $saida[] = [
                    'id' => $id, 'rev' => $rev, 'criado_em' => $agora, 'atualizado_em' => $agora, 'apagado_em' => null,
                    'assunto_id' => $assunto['id'], 'materia_id' => $assunto['materia_id'], 'tipo' => $item['tipo'],
                    'conteudo' => $conteudoJson, 'origem' => $origem, 'proxima_em' => $agora, 'intervalo_dias' => 0, 'repeticoes' => 0,
                ];
            }
        });
        return $saida;
    }

    // UUID v4 para ids do servidor.
    private static function uuid(): string
    {
        $h = bin2hex(random_bytes(16));
        return sprintf('%s-%s-4%s-%s%s-%s', substr($h, 0, 8), substr($h, 8, 4), substr($h, 13, 3), dechex(8 + hexdec($h[16]) % 4), substr($h, 17, 3), substr($h, 20, 12));
    }
}
