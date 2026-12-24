// Constantes compartilhadas entre servidor e cliente.

export const GAME_NAME = 'Duelo Tático';

export const SERVER_TICK_HZ = 60;      // snapshots por segundo
export const CLIENT_SEND_HZ = 60;      // estado do jogador enviado por segundo
export const INTERP_DELAY_MS = 100;    // atraso de interpolação inicial; o cliente ajusta à conexão
export const INTERP_MIN_MS = 45;
export const INTERP_MAX_MS = 260;
export const MAX_REWIND_MS = 420;      // compensação de lag máxima
export const MAX_PER_TEAM = 5;         // até 5x5
export const MAX_ACTIVE_PLAYERS = MAX_PER_TEAM * 2;
export const MAX_SPECTATORS = 6;

export const PHASE = {
  WARMUP: 'warmup',       // esperando ter gente nos dois times
  COUNTDOWN: 'countdown', // partida vai começar
  FREEZE: 'freeze',       // início da rodada, congelado, pode comprar
  LIVE: 'live',
  PLANTED: 'planted',
  END: 'end',             // rodada acabou, aguardando a próxima
  GAMEOVER: 'gameover',
};

export const RULES = {
  freezeTime: 6,
  buyTime: 25,            // segundos (a partir do fim do congelamento) para comprar
  roundTime: 105,
  bombTime: 40,
  roundEndDelay: 5,
  plantTime: 3.2,
  defuseTime: 10,
  defuseKitTime: 5,
  roundsToWin: 8,
  halftimeAfter: 7,       // troca de lado após 7 rodadas
  startMoney: 800,
  maxMoney: 16000,
  matchStartCountdown: 12, // tempo para o resto da turma entrar
  gameOverDelay: 12,
  warmupRespawn: 2,
};

export const ECON = {
  winElimination: 3250,
  winBomb: 3500,
  winDefuse: 3500,
  winTime: 3250,
  lossBase: 1400,
  lossStep: 500,
  lossMax: 3400,
  plantedLossBonus: 800,
  plantReward: 300,
  defuseReward: 300,
};

export const TEAM_INFO = {
  atk: { name: 'Terroristas', short: 'TR', css: '#ef8f3c', hex: 0xef8f3c },
  def: { name: 'Contraterroristas', short: 'CT', css: '#4a90f0', hex: 0x4a90f0 },
};

export const otherTeam = (t) => (t === 'atk' ? 'def' : 'atk');

// Flags do snapshot de jogador
export const PF = {
  ALIVE: 1,
  GROUND: 2,
  STEP: 4,      // correndo (faz barulho de passos)
  PLANT: 8,
  DEFUSE: 16,
  SCOPED: 32,
  RELOAD: 64,
  BOMB: 128,    // está com a bomba
  SLIDE: 256,   // deslizando
};
