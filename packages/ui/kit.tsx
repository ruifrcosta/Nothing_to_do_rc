/*
 * Compatibilidade: o sistema de desenho passou para packages/ui/componentes (um ficheiro por componente).
 * Os ecrãs novos importam de '@nothing/ui/componentes'; este ficheiro só reexporta, para não partir importações
 * antigas. Não acrescentar nada aqui.
 */
export * from './componentes';
