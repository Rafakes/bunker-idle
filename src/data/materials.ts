import type { MaterialDef, MaterialFamily, Tier } from './types';

const NAMES: Record<MaterialFamily, [string, string, string, string]> = {
  metal: ['Sucata', 'Peças', 'Liga Leve', 'Titânio'],
  tecido: ['Trapos', 'Couro', 'Kevlar', 'Nanofibra'],
  quimicos: ['Álcool', 'Ervas Mutantes', 'Soro', 'Antídoto Raro'],
  eletronica: ['Fios', 'Circuitos', 'Baterias', 'Núcleo de Energia'],
  essencia: ['Resíduo Mágico', 'Essência Fraca', 'Essência Pura', 'Cristal Mutante'],
};

export const FAMILIES = Object.keys(NAMES) as MaterialFamily[];

export const MATERIALS: MaterialDef[] = FAMILIES.flatMap((family) =>
  NAMES[family].map((name, i) => ({ id: `${family}_t${i + 1}`, name, family, tier: (i + 1) as Tier })),
);

export const materialId = (family: MaterialFamily, tier: Tier) => `${family}_t${tier}`;
export const materialById = (id: string) => MATERIALS.find((m) => m.id === id);
