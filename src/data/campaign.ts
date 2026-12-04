/**
 * Campanha: 6 capítulos de 5 zonas (1–30). Cada um termina num chefe de capítulo com nome.
 * Vencer o Paciente Zero (zona 30) fecha a história; depois o jogo segue infinito.
 */

export interface Chapter {
  n: number;
  name: string;
  icon: string;
  first: number;
  last: number;
  boss: string;
  /** Aparece ao começar o capítulo. */
  intro: string;
  /** Aparece ao vencer o chefe do capítulo. */
  outro: string;
  /** Diário achado ao limpar as 6 salas de um Bunker durante o capítulo. */
  lore: string;
}

export const ZONES_PER_CHAPTER = 5;
export const CAMPAIGN_END = 30;

export const CHAPTERS: Chapter[] = [
  {
    n: 1, name: 'O Despertar', icon: '🏚️', first: 1, last: 5, boss: 'Açougueiro',
    intro: 'A cidade caiu numa noite. Você acorda num bunker com um rádio chiando: “Evacuação na Base Militar… sigam para o norte.”',
    outro: 'O Açougueiro tombou. No bolso dele, um mapa rasgado aponta para o pântano.',
    lore: 'Diário de um soldado: “Os zumbis não estão doentes. Eles brilham. Alguém fez isso de propósito.”',
  },
  {
    n: 2, name: 'O Pântano Tóxico', icon: '🌿', first: 6, last: 10, boss: 'Rainha do Pântano',
    intro: 'A estrada para o norte atravessa o pântano. A água brilha verde — e algo grande se mexe lá dentro.',
    outro: 'A Rainha afundou. Presos nas raízes, crachás de um laboratório: “Projeto Aurora”.',
    lore: 'Ficha do hospital: “Os pacientes com febre verde começaram a repetir a mesma frase.”',
  },
  {
    n: 3, name: 'Inverno Nuclear', icon: '❄️', first: 11, last: 15, boss: 'Colosso de Gelo',
    intro: 'Uma explosão no laboratório trouxe neve no verão. O rádio volta a falar: “Base Militar… ainda resistimos.”',
    outro: 'O Colosso se partiu. Dentro do gelo, uma ficha: “Paciente Zero — transferido para a Base Militar”.',
    lore: 'Nota do laboratório: “O Projeto Aurora queria soldados que não sentem dor. Funcionou demais.”',
  },
  {
    n: 4, name: 'A Cidade em Chamas', icon: '🔥', first: 16, last: 20, boss: 'Incinerador',
    intro: 'A capital arde há semanas. Para chegar ao norte, só atravessando o fogo.',
    outro: 'O Incinerador se apagou. O caminho para a Zona Sombria está aberto — e o rádio ficou em silêncio.',
    lore: 'Gravação na central elétrica: “Cortem a energia da Base! Ele está acordando!”',
  },
  {
    n: 5, name: 'A Zona Sombria', icon: '🌑', first: 21, last: 25, boss: 'O Sem-Rosto',
    intro: 'Aqui nem a lua aparece. Os zumbis somem no escuro — e alguém está guiando todos eles.',
    outro: 'O Sem-Rosto era só um mensageiro. Lá na frente, as luzes da Base Militar piscam.',
    lore: 'Carta de uma cientista: “Se o Paciente Zero cair, os outros param. É o único jeito.”',
  },
  {
    n: 6, name: 'A Base Militar', icon: '🪖', first: 26, last: 30, boss: 'Paciente Zero',
    intro: 'A Base caiu. No centro dela está o Paciente Zero, a origem de tudo. Derrote-o e a cidade volta a respirar.',
    outro: 'O Paciente Zero caiu e os zumbis pararam onde estavam. O helicóptero pousa. Você venceu! Mas ainda há zumbis lá fora…',
    lore: 'Última página do diário: “O helicóptero espera quem chegar ao heliponto. Não desistam.”',
  },
];

/** Capítulo de uma zona (depois da 30 fica no último, em modo infinito). */
export const chapterOf = (zone: number) => CHAPTERS[Math.min(CHAPTERS.length, Math.ceil(Math.max(1, zone) / ZONES_PER_CHAPTER)) - 1];

/** Zona que fecha um capítulo (5, 10 … 30): o chefe dela é o chefe do capítulo. */
export const isChapterBossZone = (zone: number) => zone <= CAMPAIGN_END && zone % ZONES_PER_CHAPTER === 0;

/** Capítulos já vencidos, olhando a zona mais longe alcançada. */
export const chaptersDone = (maxZone: number) => Math.min(CHAPTERS.length, Math.floor((maxZone - 1) / ZONES_PER_CHAPTER));

export const campaignWon = (maxZone: number) => maxZone > CAMPAIGN_END;
