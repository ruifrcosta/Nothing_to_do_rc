import { Animated } from 'react-native';
import { animateValue, SPRING } from '@nothing/ui/motion';

// Erro enviado pelo Rui: "inicio:home: Cannot read property 'x' of undefined at WidgetBox".
// Com Animated.ValueXY, uma chave undefined na configuração da mola rebentava o ecrã inicial.
describe('animateValue com ValueXY (widgets do ecrã inicial)', () => {
  it('anima a posição de um widget sem velocidade definida', () => {
    const pos = new Animated.ValueXY({ x: 0, y: 0 });
    expect(() => animateValue(pos, { x: 40, y: 80 }, { spring: SPRING.ui })).not.toThrow();
  });
  it('aceita velocidade numérica', () => {
    const pos = new Animated.ValueXY({ x: 0, y: 0 });
    expect(() => animateValue(pos, { x: 10, y: 10 }, { spring: SPRING.ui, velocity: 2 })).not.toThrow();
  });
  it('continua a animar um valor simples', () => {
    const v = new Animated.Value(0);
    expect(() => animateValue(v, 1, { spring: SPRING.ui })).not.toThrow();
  });
});
