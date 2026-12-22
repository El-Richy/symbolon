export interface PressedKey {
  key: string;
  shiftKey: boolean;
  /** El teclado está componiendo una letra (un acento, o un idioma como el japonés). */
  isComposing: boolean;
}

/**
 * Qué hacer con una tecla en el cuadro de texto:
 * - `send`: enviar el mensaje.
 * - `ignore`: no hacer nada, ni siquiera escribirla.
 * - `type`: dejar que se escriba, como en cualquier cuadro de texto.
 */
export type KeyAction = 'send' | 'ignore' | 'type';

export function composerKeyAction(pressed: PressedKey, busy: boolean): KeyAction {
  if (pressed.key !== 'Enter' || pressed.shiftKey) return 'type';
  return busy || pressed.isComposing ? 'ignore' : 'send';
}
