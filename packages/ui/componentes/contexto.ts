import React from 'react';
import type { View } from 'react-native';
import { load } from '@nothing/core/storage';

/** Dentro de um cartão: linhas sem margem própria e filas de chips sem sangrar até à beira. */
export const InCard = React.createContext(false);
/**
 * Margem lateral do contentor (20 no corpo do Screen, 24 nas folhas). As filas de Chips usam-na para rolar até à
 * beira do ecrã em vez de serem cortadas na margem.
 */
export const Gutter = React.createContext(0);
/** Posição de uma Row dentro de um cartão: a última não desenha o separador de baixo. */
export const RowPos = React.createContext<'mid' | 'last' | null>(null);

/** Filhos de um cartão, com fragmentos desfeitos, para saber qual é a última linha. */
export function flatChildren(children: React.ReactNode): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  React.Children.toArray(children).forEach((c) => {
    if (React.isValidElement(c) && c.type === React.Fragment) out.push(...flatChildren((c.props as { children?: React.ReactNode }).children));
    else out.push(c);
  });
  return out;
}

/*
 * Interface ocupada: folhas abertas e superfícies que se registam (gaveta). Perguntas que aparecem sozinhas
 * (relatórios de erros, novidades) esperam que a pessoa não esteja a meio de outra coisa.
 */
const busy = new Set<string>();
/** Marca ou desmarca uma superfície como aberta (por exemplo, a gaveta). */
export function setUiBusy(key: string, on: boolean) { if (on) busy.add(key); else busy.delete(key); }
/** Há uma folha ou outra superfície aberta por cima do ecrã. */
export function uiBusy() { return busy.size > 0; }

/** Alvo da desfocagem no Android: o conteúdo das apps fica dentro dele (ver App.tsx). */
export const blurTarget = React.createRef<View>();
let blurOn = true;
load<boolean>('blur', true).then((v) => { blurOn = v; });
export function setBlur(v: boolean) { blurOn = v; }
export const blurLigado = () => blurOn;
/**
 * No Android, uma desfocagem só pode ficar fora do alvo que desfoca (BlurTargetView do App.tsx): uma
 * desfocagem dentro do próprio alvo faz o Android desenhar o alvo dentro de si mesmo, sem fim, e a app fecha
 * com um erro nativo no desenho (SIGSEGV em RenderNode::prepareTreeImpl). Por isso o vidro só desfoca quando
 * se sabe que está fora do alvo: prop outside ou este contexto.
 */
export const BlurOutside = React.createContext(false);
