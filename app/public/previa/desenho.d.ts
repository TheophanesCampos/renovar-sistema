// Tipos do desenho.js para o servidor (resumo-pdf.ts) importar a MESMA
// fonte única da prévia do site. O navegador ignora este arquivo.
export declare const VAO_MAXIMO: number;
export declare const LARGURA_BALDRAME: number;
export declare function alturaBaldrame(vao: number): number;
export declare function espessuraPiso(trafego: string | null | undefined, temPiso?: boolean): number;
export declare function normalizarNaves(galpao?: Record<string, unknown>): {
  quantidade: number; larguras: number[]; eixos: number[]; soma: number;
};
export declare function apoiosBaldrameNave(larguraNave: number, pilaresOitao?: number): {
  k: number; vao: number; altura: number; largura: number;
  apoios: { x: number; tipo: string }[];
};
export declare function baldrameFrenteFundo(largurasNaves: number[], pilaresOitao?: number): {
  naves: {
    nave: number; x0: number; larguraNave: number; k: number; vao: number; altura: number;
    apoios: { x: number; xGlobal: number; tipo: string }[];
  }[];
  tocos: { rotulo: string; lado: string; nave: number; x: number }[];
};
export declare function resumoDaFicha(s: Record<string, unknown>): Record<string, unknown>;
export declare function svgPlanta(r: Record<string, unknown>): string;
export declare function svgPortico(r: Record<string, unknown>, c?: Record<string, unknown>): string;
