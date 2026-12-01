<p align="center">
  <img src="assets/banner.svg" alt="MultiScreen" width="100%">
</p>

[English](README.md) | **Português**

Extensão do Chrome (Manifest V3) para ver até 5 sites lado a lado numa aba só, ou espalhar janelas pelos monitores.

## Por que existe

Foi criada para jogos idle de navegador. Muitos deixam ter mais de uma conta aberta ao mesmo tempo, e manter vários jogos e contas abertos costuma virar um monte de abas. O MultiScreen junta tudo numa tela só, e uma tela anônima pode usar um login diferente das outras. Foi pensada para rodar bem em PC médio: as telas carregam uma de cada vez, e as que você não está usando param de ser desenhadas.

## Destaques

- **Layouts**: 7 layouts de 2 a 5 telas. Arraste as divisórias para redimensionar e a barra de uma tela para trocar de lugar. Trocar para um layout com o mesmo número de telas, ou mais, não recarrega os sites.
- **Cada tela independente**: voltar e avançar com histórico próprio, recarregar, pesquisar pela barra, silenciar, descansar, abrir fora, priorizar, zoom e "ver como" celular, tablet ou desktop.
- **Modo anônimo por tela**: uma tela pode abrir sem os seus logins (iframe `credentialless`).
- **Leve para o computador**: as telas abrem uma de cada vez, as telas sem uso descansam sozinhas (nunca, 5, 10, 15, 30 min ou 1 hora) e uma página pesada ganha um aviso.
- **Presets**: salvar, marcar como padrão, exportar e importar em `.json`. Sincronizam com a sua conta Google.
- **Modo janelas**: abre as telas como janelas de verdade, distribuídas pelos monitores, sempre em dois passos.
- **Botão direito**: "Abrir no MultiScreen" em links e páginas, e no ícone da extensão para trazer as abas da janela atual.
- **Arrastar um link** para uma tela abre o link nela.

## Como instalar

1. Baixe o código:
   ```
   git clone https://github.com/pedro-vignoli/multiscreen-chrome.git
   ```
2. Abra `chrome://extensions` e ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta `multiscreen-chrome`.
4. Clique no ícone da extensão para abrir o painel.

Depois de mudar `manifest.json`, `background.js` ou `content.js`, clique no botão de recarregar no cartão da extensão.

## Atalhos

| Teclas | O que faz |
|--------|-----------|
| `Alt+1` a `Alt+5` | Prioriza a tela N (de novo para voltar) |
| `Alt+0` ou `Esc` | Volta ao layout normal |
| `Alt+.` / `Alt+,` | Destaca a próxima / a anterior |
| `Alt+Shift+1` a `9` | Aplica o preset N |
| `Alt+M` | Silencia a tela em destaque (ou todas) |
| `Alt+R` | Recarrega todas as telas, uma de cada vez |
| `Alt+D` | Descansa / acorda todas as telas |
| `Alt+B` | Oculta / mostra a barra superior |
| `Alt+P` | Vai para o seletor de presets |

## Aviso de segurança

Muitos sites bloqueiam ser mostrados dentro de outra página. Para contornar isso, o `rules.json` remove os cabeçalhos `X-Frame-Options` e `Content-Security-Policy` de todos os frames enquanto a extensão está ligada, não só dentro do painel. Isso enfraquece uma proteção contra clickjacking em outros sites, então deixe a extensão desligada quando não estiver usando.

A extensão não envia dados para lugar nenhum. Configurações e presets ficam no `chrome.storage`.

## Estrutura

```
|-- manifest.json      permissões e pontos de entrada
|-- multiscreen.html   o painel (barra superior e telas)
|-- multiscreen.css
|-- multiscreen.js     lógica do painel: layouts, telas, presets, configurações
|-- background.js      ícone, menu do botão direito, janelas por monitor
|-- content.js         roda dentro das telas: som, título, atalhos, uso
|-- rules.json         remove os cabeçalhos que bloqueiam iframe
`-- tests/             testes de desenvolvimento (não fazem parte da extensão)
```

Os testes precisam do Node 24+ e do Google Chrome. Veja `tests/README.md`.

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE). Livre para usar, modificar e compartilhar para fins pessoais e não comerciais. Vender ou usar comercialmente não é permitido.
