# App de estudos

PWA para estudo. Frontend em JavaScript puro (`public/`), backend em PHP 8 puro (`app/`), MySQL na Hostinger em produção e SQLite em memória nos testes. Sem Composer.

## Desenvolvimento

**Pré-requisitos (Windows):**
- PHP 8.3 instalado com `winget install PHP.PHP.8.3`. Caminho usado neste projeto:
  `%LOCALAPPDATA%\Microsoft\WinGet\Packages\PHP.PHP.8.3_Microsoft.Winget.Source_8wekyb3d8bbwe\php.exe`
  (o `php.ini` foi criado a partir de `php.ini-development`, com `pdo_sqlite`, `pdo_mysql`, `gd`, `curl`, `fileinfo` e `mbstring` habilitados).
- Node 18 ou mais recente (para os testes JS).
- Se `php` não estiver no PATH, defina `PHP_EXE` com o caminho completo do `php.exe` antes de rodar os testes.

**Configuração local:** copie `app/config.example.php` para `app/config.php` e preencha os valores. O `config.php` é ignorado pelo git e contém segredos. Para usar outro arquivo, defina `ESTUDOS_CONFIG`.

**Servidor local:**
```
php -S localhost:8080 -t public tools/serve.php
```
Requisições para `/api/*` vão para `public/api/index.php`; o restante é servido como estático.

**Banco local sem MySQL (só desenvolvimento):** no `app/config.php`, defina `'DB_DRIVER' => 'sqlite'` e `'DB_ARQUIVO' => <caminho do arquivo>`. O arquivo é criado e recebe o schema na primeira conexão. O MySQL continua sendo o padrão.

**Metadados de links (Baú):** a checagem de endereços IPv6 (AAAA) usa `dns_get_record`, confiável no Linux (produção) mas que pode não devolver nada no Windows (desenvolvimento). Ali só os endereços IPv4 são verificados.

**Testes:**
- PowerShell: `tools/testar.ps1` (roda `node --test tests/js/` e `php tests/php/rodar.php`).
- Só PHP: `php tests/php/rodar.php`. Os arquivos `tests/php/*Teste.php` registram casos com `teste`, `igual`, `verdadeiro` e `lanca`, e o processo sai com código 1 se algo falhar.
