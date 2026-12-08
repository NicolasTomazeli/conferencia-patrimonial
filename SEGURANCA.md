# Segurança: Conferência Patrimonial e OWASP Top 10:2025

Versão 2.1.1. Este documento explica como o app trata cada categoria do [OWASP Top 10:2025](https://top10.owasp.org/2025/).

## Mudança desta versão

A pedido do STI, o app deixou de usar qualquer serviço na internet:

- **Removido o banco Firebase:** saíram o acompanhamento ao vivo, o envio do cadastro aos celulares e os pedidos de aceite por e-mail.
- **Removida a base publicada no GitHub:** saíram a pasta `dados/` e a publicação pela API do GitHub, que exigia token.
- **Novo fluxo, só por arquivo:** o painel gera um **pacote .json**, que o Patrimônio envia às filiais por canal corporativo (e-mail ou Teams). O celular importa o pacote, lê as plaquetas e devolve um **Excel** pelo mesmo canal, e o painel importa esse Excel.

A partir da 2.1.0, o painel pode ler uma pasta de entrada: a pasta do OneDrive corporativo sincronizada no PC, para onde as filiais enviam o Excel pela tela de compartilhar do celular. O app continua sem conexão: o painel só lê e grava na pasta que a pessoa autorizou. O transporte fica por conta do OneDrive corporativo, com o login e as permissões que a LBV já administra.

As páginas são estáticas: HTML, CSS e JavaScript servidos pelo GitHub Pages. Elas não conversam com nenhum servidor, e a política de segurança do navegador (CSP) bloqueia qualquer conexão fora do próprio site.

## Categoria por categoria

| Categoria | Como o app trata |
|---|---|
| **A01 Broken Access Control** | Não há banco nem API para controlar acesso. O endereço público só entrega código, sem nenhum dado de patrimônio. Os dados ficam no aparelho de quem usa, no armazenamento do navegador. |
| **A02 Security Misconfiguration** | A CSP é restrita: `default-src 'self'`, `connect-src 'self'`, sem `unsafe-inline` e sem `unsafe-eval`. A única exceção é `wasm-unsafe-eval`, exigida pelos leitores de código de barras e de números em WebAssembly. O app se recusa a abrir dentro de iframe de outro site. Não há chaves, tokens ou endereços de serviços no código. |
| **A03 Software Supply Chain Failures** | As três bibliotecas ficam hospedadas no próprio repositório, sem CDN: SheetJS 0.20.3, zxing-wasm e Tesseract.js. Não há instalação de pacotes no uso. A SheetJS 0.20.3 já tem as correções dos alertas CVE-2023-30533 e CVE-2024-22363. |
| **A04 Cryptographic Failures** | Nenhum dado trafega pela internet pelo app. O pacote e os Excel circulam pelos canais corporativos, com a proteção que eles já têm, e ficam no armazenamento do navegador, protegido pela criptografia do Android nos aparelhos corporativos. |
| **A05 Injection** | Todo texto vindo de arquivo é limpo de caracteres de controle, cortado em tamanho máximo e escapado antes de ir para a tela. O CSV de transferências neutraliza células que começam com `=`, `+`, `-` ou `@`, para o Excel não executá-las como fórmula. Nos .xlsx gerados, textos são gravados como texto, nunca como fórmula. |
| **A06 Insecure Design** | O pacote leva só o mínimo: patrimônio, descrição e filial, o nome e a regional de cada filial e o nome dos operadores. Não leva valores, e-mails nem dados do sistema de origem. |
| **A07 Authentication Failures** | O app não tem login nem guarda credenciais. As versões anteriores guardavam uma senha da base e, opcionalmente, um token do GitHub. A 2.0.0 apaga os dois ao abrir. |
| **A08 Software or Data Integrity Failures** | O pacote traz um código SHA-256 do conteúdo, e o celular recusa o arquivo se ele não conferir, o que barra arquivo corrompido ou editado à mão. Cada campo é validado antes do uso: formato do número, da filial e do código da conferência. Pacote mais antigo que o atual só entra com confirmação. |
| **A09 Security Logging and Alerting Failures** | O painel mantém um registro de atividades na aba Acessos: bases carregadas, pacotes gerados (com o SHA-256), importações aceitas e recusadas com o motivo, arquivamentos, exclusões e mudanças de usuários. |
| **A10 Mishandling of Exceptional Conditions** | Arquivos acima do limite são recusados: 60 MB para o pacote e 40 MB para planilhas. Arquivo fora do formato é recusado inteiro, com mensagem clara e sem importação parcial. Erros nunca deixam o app em estado inconsistente. |

## Limitações conhecidas

- **Cabeçalhos HTTP:** o GitHub Pages não permite configurar cabeçalhos como `Content-Security-Policy`, `frame-ancestors` e `X-Content-Type-Options`. Por isso, a CSP vai em `<meta>` e a proteção contra iframe é feita em JavaScript. Hospedado em servidor interno (IIS, por exemplo), o app pode receber esses cabeçalhos.
- **Integridade do pacote:** o SHA-256 detecta alteração acidental ou edição manual simples, mas não substitui assinatura digital. Quem altera o pacote de propósito consegue recalcular o código. A assinatura digital do pacote é a evolução indicada.
- **Histórico do repositório:** foi zerado em 08/12/2026. A base criptografada publicada em 24/11/2026 e o endereço do banco não constam mais em nenhum commit.

## Ações fora do código

1. **Excluir o projeto Firebase "Patrimono":** no console do Firebase, abrir as configurações do projeto e excluir. Isso apaga o banco e tudo o que ficou nele.
2. **Revogar o token do GitHub** usado para publicar a base: GitHub, Settings, Developer settings, Personal access tokens.
