/** The words and icons for a card's width and height (issue #7): the card bar and the tile menu share them. */
import type { Component } from 'svelte';
import ArrowsInLineHorizontal from 'phosphor-svelte/lib/ArrowsInLineHorizontal';
import ArrowsInLineVertical from 'phosphor-svelte/lib/ArrowsInLineVertical';
import ArrowsOutLineHorizontal from 'phosphor-svelte/lib/ArrowsOutLineHorizontal';
import ArrowsOutLineVertical from 'phosphor-svelte/lib/ArrowsOutLineVertical';
import type { CardWidth, TileView } from '#lib/gallery/schema.js';
import LandscapeIcon from './LandscapeIcon.svelte';
import PortraitIcon from './PortraitIcon.svelte';

type Icon = Component<{ size?: number | string; 'aria-hidden'?: 'true' }>;

export interface Choice {
	label: string;
	icon: Icon;
	/** What is announced once it's chosen, for the tile named. */
	said: (name: string) => string;
}

export const WIDTHS: Record<CardWidth, Choice> = {
	full: { label: 'Full width', icon: ArrowsOutLineHorizontal, said: (n) => `${n} now takes the stage’s width` },
	snap: { label: 'Snap to tile', icon: ArrowsInLineHorizontal, said: (n) => `${n}’s card now snaps to its width` },
	landscape: { label: 'Landscape', icon: LandscapeIcon, said: (n) => `${n} now has a landscape card` },
	portrait: { label: 'Portrait', icon: PortraitIcon, said: (n) => `${n} now has a portrait card` }
};

export const HEIGHTS: Record<TileView, Choice> = {
	fill: { label: 'Fill height', icon: ArrowsInLineVertical, said: (n) => `${n} now fills the card’s height` },
	actual: { label: 'Actual size', icon: ArrowsOutLineVertical, said: (n) => `${n} now shows at its actual size` }
};

/** A card narrower than this keeps its switches in ⋯ (as every card does on a phone). */
export const SWITCHES_MIN_WIDTH = 340;
