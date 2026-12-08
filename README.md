# Conferência Patrimonial

Coletor de conferência patrimonial por leitura de código de barras (Code 128) e painel de apuração.

Este repositório contém **somente o código**. Nenhum dado de patrimônio fica aqui, e o app não se conecta a nenhum servidor: os dados passam de um lado para o outro só por arquivo. Veja [SEGURANCA.md](SEGURANCA.md).

## Partes

| Arquivo | Uso |
|---|---|
| `index.html` + `app.js` | Coletor, para o celular (Chrome no Android). Instalar com "Adicionar à tela inicial". |
| `painel.html` + `painel.js` | Painel, para o PC. Gera o pacote dos celulares, importa as conferências e cruza com a base. |
| `comum.js` | Funções compartilhadas: banco local, leitura e validação de arquivos, Excel. |
| `sw.js` + `manifest.json` | Instalação como app e funcionamento sem internet. |
| `lib/` | SheetJS 0.20.3 (Excel), zxing-wasm (código de barras) e Tesseract.js (número impresso), hospedados aqui mesmo. |

## Fluxo

1. **Painel:** carregar o Excel da base do sistema, com as colunas `PATRIMONIO`, `DESCRICAO` e `CODFILIAL`.
2. **Painel:** em "Pacote para os celulares", clicar em **Gerar pacote (.json)** e enviar o arquivo às filiais por e-mail ou Teams.
3. **Celular:** em "Pacote de dados", tocar em **Importar pacote de dados (.json)**. Na primeira vez, escolher a filial do aparelho.
4. **Celular:** **Nova conferência**, ler as plaquetas e **Finalizar**. O app gera `Conferencia_<código>.csv`, que o Excel abre. O Chrome não deixa compartilhar `.xlsx`; ele só é usado, por download, onde não há compartilhamento de arquivos.
5. **Envio:** o app abre a tela de compartilhar do Android; a pessoa escolhe OneDrive e a pasta `Conferencia`. O OneDrive do Android não deixa outro app gravar direto nas pastas dele.
6. **Painel:** com a **pasta de entrada** escolhida (a mesma pasta, sincronizada no PC), o painel importa sozinho o que chega e move cada arquivo para `Processados`. Também dá para importar à mão em **Importar arquivos dos celulares**.

O código da conferência segue o formato `FFF-AAAAMMDD-NN` (filial, data, sequência no aparelho).

## Formato do pacote

```json
{
  "tipo": "conferencia-patrimonial/pacote",
  "formato": 1,
  "versao": "20261208-170500",
  "geradoEm": 1796760300000,
  "conteudo": {
    "ativos": [["123456", "CADEIRA FIXA", "90"]],
    "filiais": { "90": ["Florianópolis/SC", "Sul"] },
    "operadores": { "Sul": ["Nome do operador"] }
  },
  "sha256": "código de verificação de JSON.stringify(conteudo)"
}
```

O celular confere o `sha256` e cada campo antes de usar o pacote, e recusa o arquivo inteiro se algo não bater.
