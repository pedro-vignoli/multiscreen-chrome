# Testes de desenvolvimento

Não fazem parte da extensão (nada aqui é carregado pelo `manifest.json`); se for publicar, deixe esta pasta de fora.
Precisam do Node (24+) e do Google Chrome instalado. Rode tudo a partir da pasta do projeto.

## Sem abrir o Chrome

```powershell
node tests\geo-test.js "$PWD\multiscreen.js"      # layouts: cada um tem o número certo de telas e cobre a área toda
node tests\bg-test.js "$PWD\background.js"        # janelas por monitor (posições, anônima, posição recusada)
node tests\bg-menu-test.js "$PWD\background.js"   # menu do botão direito e "abas desta janela"
```

## Com a extensão de verdade (Chrome headless isolado)

Carrega a extensão num Chrome separado, com perfil temporário na pasta Temp (não mexe no seu Chrome), pelo protocolo de
depuração (`Extensions.loadUnpacked`, porque o Chrome atual bloqueia `--load-extension`).

```powershell
# 1) servidor de páginas de teste (deixe rodando): /__cookie?p=, /__slow?ms=&p=, /__heavy e /harness.html
Start-Process node -ArgumentList "tests\server.js", "`"$PWD`"", "8765" -WindowStyle Hidden

node tests\ext-open.js "$PWD" foto.png   # abre o painel: conta telas, erros e avisos, e tira uma foto
node tests\ext-test2.js "$PWD"           # bateria: script só nas telas, fila, ← →, pesquisa, 🔥, trazer abas, "Abrir no MultiScreen"
node tests\ext-test4.js "$PWD"           # recarregar a extensão: abas voltam; abrir pelo ícone continua de onde parou
```

`harness.html` (servido pelo `server.js`) abre o painel fora da extensão, com uma imitação da API `chrome.*`
(`chrome-stub.js`). Na URL, `?seed=<json>` preenche o storage local, `?sync=<json>` preenche o sync e `?run=<js>` roda um
trecho depois de abrir. `shot.ps1` fotografa uma URL com o Chrome headless (`-Url`, `-Out`, `-Width`, `-Height`, `-Scale`).

## Cuidados

- A janela de ler os monitores (`chrome.system.display.getInfo`, usada pelo painel "Janelas") derruba o Chrome headless.
  Nos testes, não abra esse painel; teste a distribuição de janelas com o `bg-test.js`.
- Para simular "atualizar a extensão" no headless, carregue a mesma pasta de novo (`Extensions.loadUnpacked`):
  `chrome.runtime.reload()` remove de vez uma extensão carregada pelo protocolo de depuração.
