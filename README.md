# Duelo Tático — FPS de até 5x5 no navegador

FPS tático no estilo clássico para jogar com os amigos direto no navegador, de **1x1 até 5x5**, escolhendo **TR** ou **CT**:
rodadas, economia, menu de compra, bomba (plantar/desarmar), granadas, recuo/spray e passos com som 3D.
Mapa original **Vila Ocre** com dois pontos de bomba (A e B), meio com pátio, "long" e túneis.

- Servidor Node.js autoritativo (dano, dinheiro, rodadas e bomba são decididos no servidor)
- Compensação de lag nos tiros (o servidor "volta no tempo" para o que você viu na tela)
- Cliente em Three.js, sem nenhum arquivo de imagem/som externo (texturas e sons são gerados por código)
- Quem chega no meio da partida entra na rodada seguinte; dá para trocar de time (M) ou só assistir (até 6 a mais)

## Como jogar

1. Abra o site, digite seu nome e clique em **Criar sala**.
2. Mande o **código de 4 letras** (ou o link do botão *Copiar link* no menu Esc) para os seus amigos.
3. Eles abrem o site, colam o código e clicam em **Entrar**.
4. Cada um escolhe **TR** (planta a bomba) ou **CT** (defende). Com gente nos dois times, a partida começa em 12 segundos.

Primeiro a vencer **8 rodadas**; os lados trocam depois da 7ª rodada.
Enquanto não tem ninguém no outro time você fica no **aquecimento** (dinheiro infinito, compra em qualquer lugar).

### Controles

| Tecla | Ação |
|---|---|
| W A S D | mover |
| Espaço | pular |
| C ou Ctrl | agachar; correndo para a frente, desliza (pular corta o deslize) |
| Shift | andar em silêncio (sem barulho de passos) |
| Botão esquerdo | atirar / plantar (segurar) / lançar granada |
| Botão direito | luneta (snipers) / segurar: olho na mira (outras armas) / facada forte / granada curta |
| R | recarregar |
| 1 / 2 / 3 / 4 / 5 | primária / pistola / faca / granadas / bomba |
| Q, roda do mouse | trocar de arma |
| B | menu de compra (no seu spawn, início da rodada) |
| E | desarmar bomba (segurar) / trocar por arma do chão |
| G | largar arma ou bomba |
| M | trocar de time |
| Tab | placar |
| Y ou Enter | chat (`/reiniciar` reinicia a partida) |
| Esc | menu |

Dicas: atirar correndo ou pulando é bem impreciso — pare ou agache. No spray, puxe o mouse para baixo.
O botão **Tela cheia** no menu Esc também trava o teclado no Chrome/Edge, evitando fechar a aba com Ctrl+W
(fora da tela cheia o navegador pede confirmação antes de sair).

## Publicar no Render (gratuito)

O Render lê direto deste repositório do GitHub e republica sozinho a cada `git push`.

**Opção A — Web Service manual (mais simples)**
1. Em <https://dashboard.render.com> clique em **New → Web Service** e conecte este repositório.
2. Preencha:
   - **Language/Runtime:** Node
   - **Region:** *Virginia (US East)* — a mais próxima do Brasil (menor ping)
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
   - (opcional) **Health Check Path:** `/healthz`
3. Clique em **Deploy**. O jogo fica em `https://<nome-do-serviço>.onrender.com`.

**Opção B — Blueprint:** **New → Blueprint**, escolha este repositório; o arquivo `render.yaml` já tem tudo configurado.

Observações do plano gratuito:
- O serviço "dorme" depois de ~15 min sem acesso; o primeiro acesso depois disso demora ~1 minuto para acordar.
  Durante a partida o próprio jogo mantém o servidor acordado.
- As salas ficam na memória do servidor: um novo deploy/reinício encerra as partidas em andamento.

## Rodar no seu PC

Precisa do [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
npm install
npm start
```

Abra <http://localhost:3000>. Para jogar com alguém na mesma rede, use `http://<IP-do-seu-PC>:3000`.

## Personalizar

| O quê | Onde |
|---|---|
| Tempo de rodada, rodadas para vencer, tempo da bomba, dinheiro inicial | `shared/constants.js` (`RULES`, `ECON`) |
| Armas: dano, preço, cadência, recuo, precisão | `shared/weapons.js` |
| Jogadores por time (precisa de um `SPAWNS` para cada um em `shared/map.js`) | `shared/constants.js` (`MAX_PER_TEAM`) |
| Mapa (grade de caracteres, legenda no topo do arquivo) | `shared/map.js` |
| Movimento: velocidade, pulo, gravidade | `shared/physics.js` (`P`) |

## Estrutura

```
server/index.js    servidor HTTP (arquivos estáticos + API de salas) e WebSocket
server/room.js     lógica da sala: times, rodadas, economia, tiros com compensação de lag, bomba, granadas
shared/            código usado pelo servidor e pelo navegador (mapa, armas, física, regras)
public/            cliente: lobby (main.js), jogo (game.js), HUD, áudio, efeitos, modelos, texturas
```
