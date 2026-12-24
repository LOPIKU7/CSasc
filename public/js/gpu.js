// Verifica o WebGL e explica o que fazer quando ele não está disponível.

// Depois de algumas quedas do processo de vídeo (3 no Chrome), o navegador desliga o WebGL até ser reiniciado.
export const GPU_OFF = 'O navegador desligou a parte de vídeo (WebGL). Isso costuma acontecer depois que ela trava algumas vezes. '
  + 'Reinicie o navegador inteiro: no Chrome, digite chrome://restart na barra de endereço (no Edge, edge://restart). '
  + 'Se continuar, ligue a aceleração gráfica em Configurações → Sistema.';
const NO_WEBGL = 'Este navegador não tem WebGL, que o jogo precisa. Use uma versão atual do Chrome, Edge ou Firefox.';

function tryContext() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const ok = !gl.isContextLost();
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext(); // devolve na hora: o navegador limita quantos podem existir
    return ok;
  } catch {
    return false;
  }
}

// Devolve '' se está tudo certo, ou a mensagem para o jogador
export async function checkWebGL() {
  if (!window.WebGL2RenderingContext) return NO_WEBGL;
  for (let i = 0; i < 3; i++) {
    if (tryContext()) return '';
    await new Promise((r) => setTimeout(r, 700)); // o vídeo pode estar só reiniciando
  }
  return GPU_OFF;
}
