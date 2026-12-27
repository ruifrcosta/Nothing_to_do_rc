/// <reference types="jest" />
import {
  VISION_MODELS, assessVision, needVisionRam, needVisionStorage, parseJsonLoose, recommendVision, visionBytes, visionErrorText, visionOf,
} from '@nothing/core/vision';
import type { DeviceSpecs } from '@nothing/core/device';

const GB = 1e9;
const phone = (ramGb: number, p: Partial<DeviceSpecs> = {}): DeviceSpecs => ({
  native: true, totalRam: ramGb * GB, availRam: ramGb * GB * 0.5, lowMemory: false, lowRamDevice: false,
  cores: 8, bigCores: 4, topFreqKhz: 2800000, abis: ['arm64-v8a'], arm64: true, dotprod: true, i8mm: false, soc: null,
  freeStorage: 20 * GB, thermalStatus: 0, battery: 80, charging: false, powerSave: false, ...p,
});
const light = visionOf('smolvlm2-500m');
const precise = visionOf('qwen2.5-vl-3b');

describe('catálogo de modelos de visão', () => {
  test('dois modelos ggml-org com os tamanhos confirmados', () => {
    expect(VISION_MODELS.map((m) => m.id)).toEqual(['smolvlm2-500m', 'qwen2.5-vl-3b']);
    expect(light.bytes).toBe(436808704);
    expect(light.mmprojBytes).toBe(108785184);
    expect(precise.bytes).toBe(1929901056);
    expect(precise.mmprojBytes).toBe(844757728);
    expect(visionBytes(light)).toBe(436808704 + 108785184);
  });
  test('endereços de descarga do Hugging Face', () => {
    expect(light.url).toBe('https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/main/SmolVLM2-500M-Video-Instruct-Q8_0.gguf');
    expect(light.mmprojUrl).toBe('https://huggingface.co/ggml-org/SmolVLM2-500M-Video-Instruct-GGUF/resolve/main/mmproj-SmolVLM2-500M-Video-Instruct-Q8_0.gguf');
    expect(precise.mmprojUrl).toContain('mmproj-Qwen2.5-VL-3B-Instruct-Q8_0.gguf');
  });
  test('licenças: Apache 2.0 sem termos; Qwen só para uso não comercial', () => {
    expect(light.licence).toBe('Apache 2.0');
    expect(light.terms).toBeNull();
    expect(precise.licence).toMatch(/Qwen Research/);
    expect(precise.terms).toMatch(/não comercial/);
  });
  test('modelo desconhecido volta ao leve', () => {
    expect(visionOf('x' as any).id).toBe('smolvlm2-500m');
  });
});

describe('compatibilidade', () => {
  test('fora do Android nada funciona', () => {
    expect(assessVision(light, phone(8), false, null, 'ios').verdict).toBe('pesado');
    expect(recommendVision(phone(8), 'web')).toBeNull();
  });
  test('memória pedida', () => {
    expect(needVisionRam(light)).toBeCloseTo(visionBytes(light) * 1.6 + 1.3 * GB);
    expect(needVisionStorage(precise)).toBeCloseTo(visionBytes(precise) * 1.2 + 300e6);
  });
  test('telefone de 3 GB: só o leve', () => {
    expect(assessVision(light, phone(3), false, null, 'android').verdict).toBe('compativel');
    const a = assessVision(precise, phone(3), false, null, 'android');
    expect(a.verdict).toBe('pesado');
    expect(a.reason).toMatch(/memória/);
  });
  test('processador de 32 bits', () => {
    expect(assessVision(light, phone(6, { arm64: false }), false, null, 'android').verdict).toBe('pesado');
  });
  test('sem espaço livre para descarregar, mas instalado conta como compatível', () => {
    const d = phone(8, { freeStorage: 0.2 * GB });
    expect(assessVision(light, d, false, null, 'android').verdict).toBe('sem-espaco');
    expect(assessVision(light, d, true, null, 'android').verdict).toBe('compativel');
  });
  test('sem leitura de memória: só modelos até 3 GB', () => {
    expect(assessVision(light, null, false, null, 'android').verdict).toBe('compativel');
    expect(assessVision(precise, null, false, null, 'android').verdict).toBe('pesado');
  });
  test('marca o recomendado', () => {
    expect(assessVision(light, phone(4), false, 'smolvlm2-500m', 'android').verdict).toBe('recomendado');
  });
});

describe('recomendação', () => {
  test('o leve na maioria dos telefones', () => {
    expect(recommendVision(phone(4), 'android')).toBe('smolvlm2-500m');
    expect(recommendVision(phone(6), 'android')).toBe('smolvlm2-500m');
    expect(recommendVision(null, 'android')).toBe('smolvlm2-500m');
  });
  test('o preciso só com muita memória e produto escalar', () => {
    expect(recommendVision(phone(12), 'android')).toBe('qwen2.5-vl-3b');
    expect(recommendVision(phone(12, { dotprod: false }), 'android')).toBe('smolvlm2-500m');
  });
  test('nenhum quando nem o leve cabe', () => {
    expect(recommendVision(phone(1.5), 'android')).toBeNull();
  });
});

describe('texto da resposta e erros', () => {
  test('lê JSON com texto à volta', () => {
    expect(parseJsonLoose<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonLoose<{ a: number }>('resposta: {"a":2} fim')).toEqual({ a: 2 });
    expect(parseJsonLoose('nada')).toBeNull();
  });
  test('mensagens claras para cada falha', () => {
    expect(visionErrorText(new Error('no_model'))).toMatch(/modelo de visão/);
    expect(visionErrorText(new Error('low_memory'))).toMatch(/memória livre/);
    expect(visionErrorText(new Error('unsupported'))).toMatch(/Android/);
    expect(visionErrorText(new Error('solo'))).toMatch(/launcher/);
    expect(visionErrorText(new Error('qualquer'))).toMatch(/à mão/);
  });
});
