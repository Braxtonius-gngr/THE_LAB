// The bar on the river's props, as the Wish Room's one-tap list. Same ids, sizes and prompts as
// tools/props/bar-brief.md (keep the two in step). size is [w, h, d] in cm; the wish function adds the
// shared style tail, and tools/props/fetch-wishes.mjs scales the finished model to this size when baking.
export const BAR_PROPS = [
  // must have
  { id: 'b-barcounter', emoji: '🪵', label: 'bar counter', size: [240, 107, 70], prompt: 'a straight section of a cocktail bar counter, dark stained cypress wood top with rounded front edge, front panel in reclaimed wood planks, a brass foot rail along the bottom on brass brackets' },
  { id: 'b-barend', emoji: '🪵', label: 'bar end cap', size: [70, 107, 70], prompt: 'the rounded end cap of a cocktail bar counter, dark stained cypress wood top, reclaimed wood plank front panel curving around, brass foot rail following the curve' },
  { id: 'b-barstool', emoji: '🪑', label: 'bar stool', size: [45, 76, 45], prompt: 'a bar stool with a round dark leather seat, black steel frame with four legs, a brass footrest ring, slightly worn' },
  { id: 'b-backbar', emoji: '🍾', label: 'back bar', size: [240, 220, 45], prompt: 'a back bar shelving unit for a cocktail bar, three dark wood shelves on black steel brackets lined with assorted liquor bottles, a long mirror behind the shelves, a closed cabinet base with wood doors' },
  { id: 'b-station', emoji: '🧊', label: "Marco's station", size: [120, 90, 60], prompt: 'a stainless steel bartender workstation, an ice well filled with ice, a speed rail of liquor bottles along the front, a small sink and a drain board' },
  { id: 'b-icemachine', emoji: '🧊', label: 'ice machine', size: [76, 100, 70], prompt: 'a commercial undercounter ice machine, brushed stainless steel, front grille vent, slightly scuffed' },
  { id: 'b-taps', emoji: '🍺', label: 'beer taps', size: [45, 55, 25], prompt: 'a beer tap tower with three wooden tap handles, chrome tower on a drip tray' },
  { id: 'b-pass', emoji: '🔥', label: 'kitchen pass', size: [150, 120, 30], prompt: 'a restaurant kitchen pass-through window, stainless steel shelf with a heat lamp above, a ticket rail with paper order tickets clipped on it, set in a wall opening' },
  { id: 'b-kitchendoor', emoji: '🚪', label: 'kitchen door', size: [90, 210, 10], prompt: 'a single swinging restaurant kitchen door, dark wood with a round porthole window and a brushed steel kick plate' },
  { id: 'b-twotop', emoji: '🍽️', label: 'two-top table', size: [70, 76, 70], prompt: 'a small square bistro table for two, dark wood top, black cast iron pedestal base' },
  { id: 'b-bistrochair', emoji: '🪑', label: 'bistro chair', size: [45, 85, 50], prompt: 'a bistro chair, bentwood dark wood frame, woven rattan seat' },
  { id: 'b-booth', emoji: '🛋️', label: 'booth', size: [180, 110, 70], prompt: 'a restaurant booth bench seat, tufted oxblood leather upholstery, dark wood frame and high back' },
  // nice to have
  { id: 'b-pendant', emoji: '💡', label: 'pendant light', size: [25, 40, 25], prompt: 'a hanging pendant light, amber glass dome shade on a black cord, brass fitting' },
  { id: 'b-register', emoji: '🧾', label: 'register', size: [35, 35, 30], prompt: 'a point of sale tablet on a swivel stand with a small cash drawer and a receipt printer' },
  { id: 'b-garnish', emoji: '🍋', label: 'garnish tray', size: [30, 10, 15], prompt: 'a bar garnish tray with compartments of lime wedges, lemon twists, orange peels and cherries' },
  { id: 'b-coupe', emoji: '🍸', label: 'coupe', size: [10, 15, 10], prompt: 'a coupe cocktail glass with a pink drink and a lime wheel garnish' },
  { id: 'b-rocks', emoji: '🥃', label: 'rocks glass', size: [8, 9, 8], prompt: 'a heavy rocks glass with an old fashioned cocktail, one large clear ice cube, an orange peel' },
  { id: 'b-menuboard', emoji: '📋', label: 'menu board', size: [90, 120, 4], prompt: 'a wall chalkboard menu in a dark wood frame, hand chalked cocktail list (illegible scribbles, no real words)' },
  { id: 'b-busbin', emoji: '🧺', label: 'bus tub', size: [50, 18, 38], prompt: 'a grey plastic bus tub holding a few used glasses and crumpled napkins' },
  { id: 'b-ceilingfan', emoji: '🌀', label: 'ceiling fan', size: [130, 40, 130], prompt: 'a ceiling fan with five dark wood blades and an oil-rubbed bronze motor housing' },
];
export const MUST_HAVE = 12;   // the first twelve are the ones the room can't read as a bar without
export const barPropFor = text => BAR_PROPS.find(p => p.prompt === String(text || '').trim());
