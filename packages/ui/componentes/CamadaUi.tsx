import React from 'react';
import { DialogoHost } from './Dialogo';
import { AvisoHost } from './Aviso';

/** Camadas globais do sistema de desenho (diálogos e avisos), montadas uma vez na moldura (App.tsx). */
export function CamadaUi() {
  return (
    <>
      <AvisoHost />
      <DialogoHost />
    </>
  );
}
