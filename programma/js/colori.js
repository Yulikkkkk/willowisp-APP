/* I colori dei tipi di Pokémon: tre sfumature per tipo, così due Pokémon dello stesso tipo si distinguono.
   Qui stanno i colori dei TESTI; le pietre delle mosse (grafiche/mosse/<tipo>-<1|2|3>.webp) hanno la stessa tinta. */
'use strict';
const FAMIGLIE = {
  fire: ['#f0a070', '#e88a5e', '#f6bd94'], water: ['#8fbdea', '#74a8e0', '#b3d5f3'], grass: ['#97cf95', '#7bbb7f', '#bde0b6'],
  electric: ['#e8cd72', '#d9b955', '#f2dfa0'], ice: ['#9fd9df', '#83c6d0', '#c3e9ea'], fighting: ['#e09a86', '#cf8270', '#edb9a9'],
  poison: ['#cf9fd6', '#bb86c6', '#e2c0e6'], ground: ['#d9bb84', '#c6a469', '#e8d3a9'], flying: ['#aebbe8', '#96a5da', '#cbd4f3'],
  psychic: ['#ec9dbb', '#dd82a6', '#f5bfd3'], bug: ['#bccb74', '#a5b659', '#d5df9f'], rock: ['#cbb58c', '#b69e72', '#dfcdab'],
  ghost: ['#b1a3e2', '#9a8ad3', '#cdc3ef'], dragon: ['#9aa6ee', '#828fe0', '#bcc5f6'], dark: ['#c2ab9f', '#ab9287', '#d8c6bc'],
  steel: ['#b7c2cd', '#9dabb9', '#d1d9e0'], normal: ['#cac8d0', '#b0adb8', '#dfdde4']
};
const NOMI_TIPO = { fire: 'Fuoco', water: 'Acqua', grass: 'Erba', electric: 'Elettro', ice: 'Ghiaccio', fighting: 'Lotta', poison: 'Veleno', ground: 'Terra', flying: 'Volante', psychic: 'Psico', bug: 'Coleottero', rock: 'Roccia', ghost: 'Spettro', dragon: 'Drago', dark: 'Buio', steel: 'Acciaio', normal: 'Normale' };
