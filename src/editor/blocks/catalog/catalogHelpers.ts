/**
 * catalogHelpers.ts — Concise Strongly-Typed Block Definition Builders
 *
 * Keeps all 24 Scratch block categories clean, uniform, and easy to maintain.
 */

import type {
  BlockArgumentToken,
  BlockDefinition,
  BlockDropdownOption,
  ScratchBlockShape,
  ScratchCategoryId,
} from '../BlockRegistry';
import { getBlockCategoryColor } from '../../theme/BlockTheme';

export const AXIS_OPTS: BlockDropdownOption[] = [
  { label: 'X', value: 'X' },
  { label: 'Y', value: 'Y' },
  { label: 'Z', value: 'Z' },
];

export const BOOL_OPTS: BlockDropdownOption[] = [
  { label: 'True', value: 'true' },
  { label: 'False', value: 'false' },
];

export const ENTITY_REF_DEFAULT_OPTS: BlockDropdownOption[] = [
  { label: 'Any Entity', value: 'any' },
  { label: 'Any Player', value: 'player' },
  { label: 'Any Enemy', value: 'enemy' },
  { label: 'Any Collectible', value: 'collectible' },
  { label: 'Any Prop', value: 'prop' },
];

export const KEY_EXTENDED_OPTS: BlockDropdownOption[] = [
  { label: 'Space', value: 'SPACE' },
  { label: 'W', value: 'W' },
  { label: 'A', value: 'A' },
  { label: 'S', value: 'S' },
  { label: 'D', value: 'D' },
  { label: 'E', value: 'E' },
  { label: 'F', value: 'F' },
  { label: 'Q', value: 'Q' },
  { label: 'R', value: 'R' },
  { label: 'Shift', value: 'SHIFT' },
  { label: 'ArrowUp', value: 'ARROWUP' },
  { label: 'ArrowDown', value: 'ARROWDOWN' },
  { label: 'ArrowLeft', value: 'ARROWLEFT' },
  { label: 'ArrowRight', value: 'ARROWRIGHT' },
];

export const MOUSE_BTN_OPTS: BlockDropdownOption[] = [
  { label: 'Left', value: 'left' },
  { label: 'Right', value: 'right' },
  { label: 'Middle', value: 'middle' },
];

export const SOUND_PRESET_OPTS: BlockDropdownOption[] = [
  { label: 'jump', value: 'jump' },
  { label: 'coin', value: 'coin' },
  { label: 'explosion', value: 'explosion' },
  { label: 'laser', value: 'laser' },
  { label: 'hit', value: 'hit' },
  { label: 'click', value: 'click' },
  { label: 'engine', value: 'engine' },
  { label: 'victory', value: 'victory' },
  { label: 'gameover', value: 'gameover' },
];

export const MUSIC_PRESET_OPTS: BlockDropdownOption[] = [
  { label: 'adventure', value: 'adventure' },
  { label: 'action', value: 'action' },
  { label: 'ambient', value: 'ambient' },
  { label: 'racing', value: 'racing' },
];

export const WEATHER_OPTS: BlockDropdownOption[] = [
  { label: 'Clear', value: 'clear' },
  { label: 'Rain', value: 'rain' },
  { label: 'Snow', value: 'snow' },
  { label: 'Storm', value: 'storm' },
  { label: 'Fog', value: 'fog' },
];

export const CAMERA_MODE_OPTS: BlockDropdownOption[] = [
  { label: 'Third Person', value: 'third_person' },
  { label: 'First Person', value: 'first_person' },
  { label: 'Top Down', value: 'top_down' },
  { label: 'Orbit', value: 'orbit' },
  { label: 'Fixed', value: 'fixed' },
];

export const MATERIAL_PRESET_OPTS: BlockDropdownOption[] = [
  { label: 'Matte Voxel', value: 'matte' },
  { label: 'Metal', value: 'metal' },
  { label: 'Glass', value: 'glass' },
  { label: 'Emissive', value: 'emissive' },
  { label: 'Wood', value: 'wood' },
  { label: 'Stone', value: 'stone' },
];

export const STRUCTURE_PRESET_OPTS: BlockDropdownOption[] = [
  { label: 'Tower', value: 'tower' },
  { label: 'Arch', value: 'arch' },
  { label: 'Wall', value: 'wall' },
  { label: 'Tree', value: 'tree' },
  { label: 'House', value: 'house' },
  { label: 'Pyramid', value: 'pyramid' },
  { label: 'Bridge', value: 'bridge' },
];

export const PARTICLE_PRESET_OPTS: BlockDropdownOption[] = [
  { label: 'sparks', value: 'sparks' },
  { label: 'smoke', value: 'smoke' },
  { label: 'dust', value: 'dust' },
  { label: 'explosion', value: 'explosion' },
  { label: 'water', value: 'water' },
  { label: 'trail', value: 'trail' },
];

export const COMPONENT_PRESET_OPTS: BlockDropdownOption[] = [
  { label: 'vehicle', value: 'vehicle' },
  { label: 'platformer', value: 'platformer' },
  { label: 'patrol', value: 'patrol' },
  { label: 'followCamera', value: 'followCamera' },
  { label: 'animationPlayer', value: 'animationPlayer' },
  { label: 'physicsBody', value: 'physicsBody' },
  { label: 'aiAgent', value: 'aiAgent' },
];

export function lbl(text: string): BlockArgumentToken {
  return { kind: 'label', text };
}

export function num(
  socketName: string,
  defaultValue = 0,
  step = 1,
  min?: number,
  max?: number
): BlockArgumentToken {
  return { kind: 'socket', socketName, socketType: 'number', defaultValue, step, min, max };
}

export function str(socketName: string, defaultValue = ''): BlockArgumentToken {
  return { kind: 'socket', socketName, socketType: 'string', defaultValue };
}

export function boolSock(socketName = 'CONDITION', defaultValue = 1): BlockArgumentToken {
  return { kind: 'socket', socketName, socketType: 'boolean', defaultValue };
}

export function drop(
  socketName: string,
  defaultValue: string,
  options: BlockDropdownOption[]
): BlockArgumentToken {
  return { kind: 'socket', socketName, socketType: 'dropdown', defaultValue, options };
}

export function entDrop(socketName = 'TARGET', defaultValue = 'any'): BlockArgumentToken {
  return {
    kind: 'socket',
    socketName,
    socketType: 'dropdown',
    defaultValue,
    options: ENTITY_REF_DEFAULT_OPTS,
  };
}

export function defBlock(
  opcode: string,
  category: ScratchCategoryId,
  shape: ScratchBlockShape,
  tokens: BlockArgumentToken[],
  tooltip: string,
  extra?: { hasSecondSubstack?: boolean; secondMouthLabel?: string }
): [string, BlockDefinition] {
  const color = getBlockCategoryColor(category);
  return [
    opcode,
    {
      opcode,
      category,
      shape,
      color,
      strokeColor: color,
      tokens,
      tooltip,
      ...extra,
    },
  ];
}
