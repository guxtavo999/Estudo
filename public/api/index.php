<?php
// Roteador HTTP da API. Regras de sessão e cabeçalho ficam em app/Roteador.php (testadas);
// a lógica de login/token fica em app/Auth.php. Aqui só fica a cola HTTP.
declare(strict_types=1);

// Pasta app/: ao lado de public/ por padrão. Se ficar em outro lugar (ex.: fora de public_html),
// public/api/caminho.php devolve o caminho absoluto (ver README).
$pastaApp = is_file(__DIR__ . '/caminho.php') ? (string) require __DIR__ . '/caminho.php' : dirname(__DIR__, 2) . '/app';

require_once $pastaApp . '/bootstrap.php';
require_once $pastaApp . '/Db.php';
require_once $pastaApp . '/Auth.php';
require_once $pastaApp . '/Roteador.php';
require_once $pastaApp . '/Sync.php';
require_once $pastaApp . '/Prints.php';
require_once $pastaApp . '/Anexos.php';
require_once $pastaApp . '/BauArquivos.php';
require_once $pastaApp . '/Links.php';
require_once $pastaApp . '/ConfiguracaoBanco.php';
require_once $pastaApp . '/Ids.php';
require_once $pastaApp . '/Ia/Fabrica.php';
require_once $pastaApp . '/Ia/Revisao.php';
require_once $pastaApp . '/Instalador.php';

const COOKIE_SESSAO = 'estudos_sessao';
const VALIDADE_COOKIE_S = 365 * 24 * 60 * 60;

// Grava (token) ou apaga (null) o cookie de sessão.
// Secure só é enviado em HTTPS: em http://localhost o navegador descartaria o cookie com Secure.
function definirCookie(?string $token, string $base, bool $https): void
{
    setcookie(COOKIE_SESSAO, $token ?? '', [
        'expires' => $token === null ? time() - 3600 : time() + VALIDADE_COOKIE_S,
        'path' => $base,
        'secure' => $https,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function senhaDo(array $corpo): string
{
    if (!isset($corpo['senha']) || !is_string($corpo['senha'])) {
        throw new HttpErro('Informe a senha.', 'senha_ausente', 400);
    }
    return $corpo['senha'];
}

// Arquivo enviado no campo 'arquivo' do multipart. Erros do PHP viram mensagens para o usuário.
// $oQue e $limite ajustam o texto: prints falam de "imagem" e 8 MB; o Baú, de "arquivo" e 10 MB.
function arquivoEnviado(array $arquivos, string $oQue = 'a imagem', string $limite = '8 MB', string $codigoGrande = 'imagem_grande'): string
{
    $envio = $arquivos['arquivo'] ?? null;
    if (!is_array($envio) || is_array($envio['error'] ?? null)) {
        throw new HttpErro('Envie ' . ($oQue === 'a imagem' ? 'uma imagem' : 'um arquivo') . '.', 'arquivo_ausente', 400);
    }
    $codigo = (int) ($envio['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($codigo === UPLOAD_ERR_FORM_SIZE) {
        throw new HttpErro(ucfirst($oQue) . " passou de $limite.", $codigoGrande, 413);
    }
    // Limite do PHP (upload_max_filesize) pode ser menor que o do app: a mensagem mostra o do servidor.
    if ($codigo === UPLOAD_ERR_INI_SIZE) {
        $doServidor = (string) ini_get('upload_max_filesize');
        throw new HttpErro(ucfirst($oQue) . ' passou do limite de envio do servidor' . ($doServidor !== '' ? " ($doServidor)" : '') . '.', $codigoGrande, 413);
    }
    if ($codigo !== UPLOAD_ERR_OK) {
        throw new HttpErro("Não foi possível receber $oQue. Tente de novo.", 'upload_invalido', 400);
    }
    return (string) $envio['tmp_name'];
}

// Tipo HTTP pela extensão gravada (o upload já validou o conteúdo como JPG, PNG ou WebP).
function tipoDaImagem(string $arquivo): string
{
    return match (strtolower(pathinfo($arquivo, PATHINFO_EXTENSION))) {
        'png' => 'image/png',
        'webp' => 'image/webp',
        default => 'image/jpeg',
    };
}

try {
    if (!ConfiguracaoBanco::bancoConfigurado($config)) {
        erro('Configuração do servidor ausente.', 'config_ausente', 500);
    }

    $metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $caminho = separarCaminhoApi(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
    if ($caminho === null) {
        erro('Rota não encontrada.', 'nao_encontrado', 404);
    }
    $base = $caminho['base'] === '' ? '/' : $caminho['base'];
    $https = requisicaoHttps($_SERVER);

    // Pastas dos arquivos: apagar um print, anexo ou item do Baú pela sincronização também apaga o arquivo.
    $pastasSync = [
        'prints' => $config['PASTA_PRINTS'] ?? $pastaApp . '/dados/prints',
        'anexos' => $config['PASTA_ANEXOS'] ?? $pastaApp . '/dados/anexos',
        'bau_itens' => $config['PASTA_BAU'] ?? $pastaApp . '/dados/bau',
    ];

    $r = new Roteador();
    $r->rota('GET', 'estado', fn(array $c) => [
        'temSenha' => $c['auth']->temSenha(),
        'logado' => $c['auth']->validar($c['token']),
    ], false);
    $r->rota('POST', 'senha', function (array $c) use ($config) {
        exigirTokenDeInstalacao((string) ($config['SETUP_TOKEN'] ?? ''), $c['corpo']['token'] ?? null);
        $c['cookie']($c['auth']->definirSenha(senhaDo($c['corpo'])));
        return ['logado' => true];
    }, false);
    $r->rota('POST', 'entrar', function (array $c) {
        $c['cookie']($c['auth']->entrar(senhaDo($c['corpo']), $c['ip']));
        return ['logado' => true];
    }, false);
    $r->rota('POST', 'sair', function (array $c) {
        $c['auth']->sair($c['token']);
        $c['cookie'](null);
        return [];
    }, true);
    $r->rota('POST', 'sair-todos', function (array $c) {
        $c['auth']->sairDeTodos();
        $c['cookie'](null);
        return [];
    }, true);

    $r->rota('POST', 'sync', function (array $c) use ($pastasSync) {
        if (!isset($c['corpo']['mudancas']) || !is_array($c['corpo']['mudancas'])) {
            throw new SyncErro('Envie a lista de mudanças.');
        }
        return (new Sync($c['db'], $pastasSync))->enviar($c['corpo']['mudancas']);
    }, true);
    $r->rota('GET', 'sync', function (array $c) {
        $desde = $c['get']['desde'] ?? '0';
        if (!is_string($desde) || !ctype_digit($desde)) {
            throw new SyncErro('Parâmetro desde inválido.');
        }
        return (new Sync($c['db']))->puxar((int) $desde);
    }, true);

    $r->rota('GET', 'links/meta', function (array $c) {
        $url = $c['get']['url'] ?? '';
        if (!is_string($url) || trim($url) === '') {
            throw new HttpErro('Informe o link.', 'url_ausente', 400);
        }
        return (new Links())->metadados(trim($url));
    }, true);

    $pastaPrints = $config['PASTA_PRINTS'] ?? $pastaApp . '/dados/prints';
    $r->rota('POST', 'prints', function (array $c) use ($pastaPrints) {
        Prints::conferirEnvio($c['arquivos'], $c['post'], $c['tamanho_corpo'], $c['tipo_conteudo']);
        $id = $c['post']['id'] ?? '';
        $assuntoId = $c['post']['assunto_id'] ?? '';
        $ordem = $c['post']['ordem'] ?? '0';
        Prints::conferirCampos($id, $assuntoId, $ordem);
        $print = (new Prints($c['db'], $pastaPrints))->receber(
            $id,
            $assuntoId,
            arquivoEnviado($c['arquivos']),
            (int) $ordem,
        );
        return ['print' => $print];
    }, true);
    $r->rota('GET', 'prints/(?<id>[^/]+)/arquivo', function (array $c) use ($pastaPrints) {
        $caminho = (new Prints($c['db'], $pastaPrints))->caminhoArquivo($c['params']['id']);
        if (!is_file($caminho)) {
            throw new HttpErro('Print não encontrado.', 'print_nao_encontrado', 404);
        }
        // Resposta binária: cabeçalhos e corpo saem aqui, sem passar por responder().
        header('Content-Type: ' . tipoDaImagem($caminho));
        header('Content-Length: ' . filesize($caminho));
        header('Cache-Control: private, max-age=31536000, immutable');
        header('X-Content-Type-Options: nosniff');
        readfile($caminho);
        exit;
    }, true);

    // PDFs anexados a um assunto.
    $pastaAnexos = $config['PASTA_ANEXOS'] ?? $pastaApp . '/dados/anexos';
    $r->rota('POST', 'anexos', function (array $c) use ($pastaAnexos) {
        Anexos::conferirEnvio($c['arquivos'], $c['post'], $c['tamanho_corpo'], $c['tipo_conteudo']);
        $id = $c['post']['id'] ?? '';
        $assuntoId = $c['post']['assunto_id'] ?? '';
        $nome = $c['post']['nome'] ?? '';
        Anexos::conferirCampos($id, $assuntoId, $nome);
        $anexo = (new Anexos($c['db'], $pastaAnexos))->receber(
            $id,
            $assuntoId,
            arquivoEnviado($c['arquivos'], 'o arquivo', '10 MB', 'arquivo_grande'),
            $nome,
        );
        return ['anexo' => $anexo];
    }, true);
    $r->rota('GET', 'anexos/(?<id>[^/]+)/arquivo', function (array $c) use ($pastaAnexos) {
        $info = (new Anexos($c['db'], $pastaAnexos))->arquivo($c['params']['id']);
        if (!is_file($info['caminho'])) {
            throw new HttpErro('Anexo não encontrado.', 'anexo_nao_encontrado', 404);
        }
        // Resposta binária. Sempre PDF (validado no upload); nosniff impede o navegador de adivinhar outro tipo.
        header('Content-Type: application/pdf');
        header('Content-Length: ' . filesize($info['caminho']));
        header("Content-Disposition: inline; filename*=UTF-8''" . rawurlencode($info['nome']));
        header('Cache-Control: private, max-age=31536000, immutable');
        header('X-Content-Type-Options: nosniff');
        readfile($info['caminho']);
        exit;
    }, true);

    // Arquivos do Baú (fotos e PDFs).
    $pastaBau = $config['PASTA_BAU'] ?? $pastaApp . '/dados/bau';
    $r->rota('POST', 'bau/arquivos', function (array $c) use ($pastaBau) {
        BauArquivos::conferirEnvio($c['arquivos'], $c['post'], $c['tamanho_corpo'], $c['tipo_conteudo']);
        $id = $c['post']['id'] ?? '';
        $nome = $c['post']['nome'] ?? '';
        $categoriaId = $c['post']['categoria_id'] ?? null;
        BauArquivos::conferirCampos($id, $nome, $categoriaId);
        $item = (new BauArquivos($c['db'], $pastaBau))->receber(
            $id,
            arquivoEnviado($c['arquivos'], 'o arquivo', '10 MB', 'arquivo_grande'),
            $nome,
            $categoriaId,
        );
        return ['item' => $item];
    }, true);
    $r->rota('GET', 'bau/arquivos/(?<id>[^/]+)', function (array $c) use ($pastaBau) {
        $info = (new BauArquivos($c['db'], $pastaBau))->arquivo($c['params']['id']);
        if (!is_file($info['caminho'])) {
            throw new HttpErro('Arquivo não encontrado.', 'arquivo_nao_encontrado', 404);
        }
        // Resposta binária. O tipo é o validado no upload; nosniff impede o navegador de adivinhar outro.
        header('Content-Type: ' . $info['mime']);
        header('Content-Length: ' . filesize($info['caminho']));
        header("Content-Disposition: inline; filename*=UTF-8''" . rawurlencode($info['nome']));
        header('Cache-Control: private, max-age=31536000, immutable');
        header('X-Content-Type-Options: nosniff');
        readfile($info['caminho']);
        exit;
    }, true);

    // Cards de revisão pela IA. Erros de limite e da IA saem de Revisao como HttpErro (com mensagem para o usuário).
    $r->rota('POST', 'revisao/gerar', function (array $c) use ($config) {
        return \Ia\Revisao::pelaRota($config, $c['db'], $c['corpo']['assunto_id'] ?? null);
    }, true);

    // Instalação pela web: só na 1ª visita, em banco sem nenhuma tabela do app e sem a trava
    // app/dados/instalado.lock. Banco completo responde 403; banco parcial responde 409 e não é alterado.
    // Reparo e migrações ficam só em php app/instalar.php.
    $pastaDados = $pastaApp . '/dados';
    $r->rota('GET', 'instalar', function (array $c) use ($pastaDados, $pastaApp) {
        if (Instalador::travado($pastaDados)) {
            throw new HttpErro('O app já está instalado.', 'ja_instalado', 403);
        }
        try {
            $resultado = Instalador::instalar(
                $c['db']->pdo(),
                file_get_contents($pastaApp . '/schema.sql'),
                $pastaDados,
                true,
            );
        } catch (PDOException $e) {
            // Sem usuário/host do banco na resposta: só o log do servidor recebe o detalhe.
            error_log('Instalação pela web falhou: ' . Instalador::diagnostico($e));
            throw new HttpErro('Não foi possível instalar o banco. Confira os dados do banco em config.php e tente de novo.', 'instalacao_falhou', 500);
        }
        if ($resultado['resultado'] === Instalador::INCOMPLETA) {
            throw new HttpErro('Instalação incompleta. Rode php app/instalar.php no servidor (veja o README).', 'instalacao_incompleta', 409);
        }
        if ($resultado['resultado'] === Instalador::JA_INSTALADO) {
            Instalador::travar($pastaDados);
            throw new HttpErro('O app já está instalado.', 'ja_instalado', 403);
        }
        return ['instalado' => true];
    }, false);

    $achado = $r->resolver($metodo, $caminho['rota']);
    if ($achado === null) {
        erro('Rota não encontrada.', 'nao_encontrado', 404);
    }
    exigirCabecalho($metodo, $_SERVER['HTTP_X_ESTUDOS'] ?? null);

    $token = $_COOKIE[COOKIE_SESSAO] ?? null;
    $db = Db::conectar($config);
    // Versão nova publicada com mudança no banco: aplica as migrações na primeira chamada (sem terminal).
    if ($caminho['rota'] !== 'instalar') {
        Instalador::atualizarSeNecessario($db->pdo(), $pastaApp . '/schema.sql', $pastaDados);
    }
    $auth = new Auth($db);
    if ($achado['sessao']) {
        exigirSessao($auth, $token);
    }

    $corpo = json_decode(file_get_contents('php://input') ?: '', true);
    $ctx = [
        'auth' => $auth,
        'db' => $db,
        'get' => $_GET,
        'post' => $_POST,
        'arquivos' => $_FILES,
        'tamanho_corpo' => (int) ($_SERVER['CONTENT_LENGTH'] ?? 0),
        'tipo_conteudo' => $_SERVER['CONTENT_TYPE'] ?? '',
        'params' => $achado['params'],
        'token' => $token,
        'corpo' => is_array($corpo) ? $corpo : [],
        'ip' => $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0', // só REMOTE_ADDR: X-Forwarded-For é ignorado
        'cookie' => fn(?string $t) => definirCookie($t, $base, $https),
    ];
    responder(['ok' => true] + ($achado['handler'])($ctx));
} catch (HttpErro | AuthErro | SyncErro $e) {
    erro($e->getMessage(), $e->codigo, $e->status);
} catch (Throwable $e) {
    error_log((string) $e);
    erro('Erro interno. Tente de novo.', 'erro_interno', 500);
}
