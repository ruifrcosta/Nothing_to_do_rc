import { registerSaude } from './saude';
import { registerAgenda } from './agenda';
import { registerRelogios } from './relogios';
import { registerCeu } from './ceu';
import { registerMedia } from './media';
import { registerTelefone } from './telefone';
import { registerFdaie } from './fdaie';

/** Regista todos os widgets novos do ecrã inicial (uma vez). */
let done = false;
export function registerHomeWidgets() {
  if (done) return;
  done = true;
  registerSaude();
  registerAgenda();
  registerRelogios();
  registerCeu();
  registerMedia();
  registerTelefone();
  registerFdaie();
}
